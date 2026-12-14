/**
 * The practice engine: a pure state machine that owns the song clock, the
 * state of every note and the running score. It never touches the browser.
 * The practice page calls tick() from requestAnimationFrame and
 * onDetection() from the audio engine; the canvas reads `notes` and `beat`.
 * See docs/ARCHITECTURE.md §5.
 */
import type { NoteEvent, Song } from "../music/types";
import { chordGroups, songLengthBeats, type ChordGroup } from "../music/song";
import { describeAttempt, type Feedback } from "./feedback";

export type PracticeMode = "guided" | "free";
export type NoteState = "upcoming" | "active" | "hit" | "missed";
export type SessionStatus = "ready" | "playing" | "waiting" | "paused" | "finished";

export interface PracticeOptions {
  mode: PracticeMode;
  /** Playback speed, 0.5–1. Changes timing only, never pitch. */
  speed?: number;
  /** Free-flow: how far from its time a note may be played and still count. */
  hitWindowSec?: number;
  /** Free-flow: extra wait for a detection to arrive before a note counts as missed. */
  detectionGraceSec?: number;
  toleranceCents?: number;
  /** Beats of count-in before the first note. */
  leadInBeats?: number;
  loop?: LoopRange | null;
}

export interface LoopRange {
  startBeat: number;
  endBeat: number;
}

export interface NoteRuntime {
  note: NoteEvent;
  state: NoteState;
  /** Clock time (seconds, session clock) until which the note flashes red. */
  wrongUntil?: number;
}

export interface DetectionInput {
  midi: number;
  cents: number;
  /** Seconds between the pluck and the detection, to back-date it. */
  delay: number;
}

export interface PerformanceSummary {
  mode: PracticeMode;
  total: number;
  correct: number;
  wrong: number;
  missed: number;
  /** correct / (correct + wrong + missed), 0–100. */
  accuracy: number;
  /** Share of the song's notes that were played correctly, 0–100. */
  completion: number;
  /** Notes most often missed or played wrong, worst first. */
  troubleNotes: { midi: number; count: number }[];
  durationSec: number;
}

export class PracticeSession {
  readonly song: Song;
  readonly notes: NoteRuntime[];
  readonly groups: ChordGroup[];
  readonly lengthBeats: number;

  mode: PracticeMode;
  speed: number;
  hitWindowSec: number;
  detectionGraceSec: number;
  toleranceCents: number;
  leadInBeats: number;
  loop: LoopRange | null;

  status: SessionStatus = "ready";
  /** Song position in beats. Negative during the count-in. */
  beat = 0;
  /** Seconds the session has been running (excludes pauses). */
  elapsed = 0;
  lastFeedback: (Feedback & { at: number }) | null = null;
  loopsCompleted = 0;

  correct = 0;
  wrong = 0;
  missed = 0;
  private trouble = new Map<number, number>();
  private groupIndex = 0;
  private byId = new Map<string, NoteRuntime>();

  constructor(song: Song, options: PracticeOptions) {
    this.song = song;
    this.notes = song.notes
      .filter((n) => n.playability !== "unplayable")
      .map((note) => ({ note, state: "upcoming" as NoteState }));
    for (const n of this.notes) this.byId.set(n.note.id, n);
    this.groups = chordGroups(song.notes);
    this.lengthBeats = songLengthBeats(song);
    this.mode = options.mode;
    this.speed = options.speed ?? 1;
    this.hitWindowSec = options.hitWindowSec ?? 0.25;
    this.detectionGraceSec = options.detectionGraceSec ?? 0.15;
    this.toleranceCents = options.toleranceCents ?? 40;
    this.leadInBeats = options.leadInBeats ?? 4;
    this.loop = options.loop ?? null;
    this.restart();
  }

  get beatsPerSecond(): number {
    return (this.song.bpm / 60) * this.speed;
  }

  /** The chord group the player has to play next (guided mode). */
  get currentGroup(): ChordGroup | undefined {
    return this.groups[this.groupIndex];
  }

  /** Notes the tracker should listen for right now. */
  expectedMidis(): number[] {
    if (this.mode === "guided") {
      return (this.currentGroup?.notes ?? []).filter((n) => this.byId.get(n.id)?.state !== "hit").map((n) => n.midi);
    }
    const window = this.hitWindowSec * this.beatsPerSecond;
    return this.notes.filter((n) => n.state !== "hit" && Math.abs(n.note.startBeat - this.beat) <= window).map((n) => n.note.midi);
  }

  play() {
    if (this.status === "finished") this.restart();
    if (this.status === "ready" || this.status === "paused") this.status = "playing";
  }

  pause() {
    if (this.status === "playing" || this.status === "waiting") this.status = "paused";
  }

  restart() {
    const start = this.loop?.startBeat ?? this.groups[0]?.startBeat ?? 0;
    for (const n of this.notes) {
      n.state = "upcoming";
      n.wrongUntil = undefined;
    }
    this.beat = start - this.leadInBeats;
    this.groupIndex = this.firstGroupAtOrAfter(start);
    this.elapsed = 0;
    this.correct = this.wrong = this.missed = 0;
    this.trouble.clear();
    this.lastFeedback = null;
    this.loopsCompleted = 0;
    this.status = "ready";
  }

  setSpeed(speed: number) {
    this.speed = Math.min(1.5, Math.max(0.25, speed));
  }

  setTolerance(cents: number) {
    this.toleranceCents = cents;
  }

  setLoop(loop: LoopRange | null) {
    this.loop = loop && loop.endBeat > loop.startBeat ? loop : null;
    if (this.loop && (this.beat < this.loop.startBeat - this.leadInBeats || this.beat >= this.loop.endBeat)) this.rewindTo(this.loop.startBeat);
  }

  /** Advance the clock by `dt` real seconds. */
  tick(dt: number) {
    if (this.status !== "playing" && this.status !== "waiting") return;
    this.elapsed += dt;
    const next = this.beat + dt * this.beatsPerSecond;

    if (this.mode === "guided") {
      const group = this.currentGroup;
      if (group && next >= group.startBeat) {
        this.beat = group.startBeat;
        this.status = "waiting";
        for (const n of group.notes) {
          const rt = this.byId.get(n.id);
          if (rt && rt.state === "upcoming") rt.state = "active";
        }
      } else {
        this.beat = next;
        this.status = "playing";
      }
    } else {
      this.beat = next;
      const window = this.hitWindowSec * this.beatsPerSecond;
      const missAfter = (this.hitWindowSec + this.detectionGraceSec) * this.beatsPerSecond;
      for (const n of this.notes) {
        if (n.state === "upcoming" && n.note.startBeat - this.beat <= window) n.state = "active";
        if (n.state === "active" && this.beat - n.note.startBeat > missAfter) {
          n.state = "missed";
          this.missed++;
          this.bump(n.note.midi);
        }
      }
    }

    if (this.loop && this.beat >= this.loop.endBeat) {
      this.finishLoopPass();
      return;
    }
    if (this.loop) return;
    if (this.mode === "guided" ? this.groupIndex >= this.groups.length && this.beat >= this.lengthBeats : this.beat >= this.lengthBeats + (this.hitWindowSec + this.detectionGraceSec) * this.beatsPerSecond) {
      this.status = "finished";
    }
  }

  /** Feed one note from the audio engine. Returns the feedback to show, if any. */
  onDetection(d: DetectionInput): Feedback | null {
    if (this.status !== "playing" && this.status !== "waiting") return null;
    const feedback = this.mode === "guided" ? this.guidedDetection(d) : this.freeDetection(d);
    if (feedback) this.lastFeedback = { ...feedback, at: this.elapsed };
    return feedback;
  }

  summary(): PerformanceSummary {
    const attempts = this.correct + this.wrong + this.missed;
    const hit = this.notes.filter((n) => n.state === "hit").length;
    return {
      mode: this.mode,
      total: this.notes.length,
      correct: this.correct,
      wrong: this.wrong,
      missed: this.missed,
      accuracy: attempts ? Math.round((1000 * this.correct) / attempts) / 10 : 0,
      completion: this.notes.length ? Math.round((1000 * hit) / this.notes.length) / 10 : 0,
      troubleNotes: [...this.trouble.entries()].map(([midi, count]) => ({ midi, count })).sort((a, b) => b.count - a.count).slice(0, 5),
      durationSec: this.elapsed,
    };
  }

  // ---------------------------------------------------------------------------

  private guidedDetection(d: DetectionInput): Feedback | null {
    const group = this.currentGroup;
    if (!group) return null;
    const pending = group.notes.filter((n) => this.byId.get(n.id)!.state !== "hit");
    const targets = pending.map((n) => n.midi);
    const feedback = describeAttempt(d.midi, d.cents, targets, this.toleranceCents);

    if (feedback.kind === "correct") {
      const note = pending.find((n) => n.midi === d.midi)!;
      this.byId.get(note.id)!.state = "hit";
      this.correct++;
      if (pending.length > 1) {
        // Snap the falling notes to the line so the chord is visibly "on".
        this.beat = Math.max(this.beat, group.startBeat);
        return { ...feedback, kind: "partial", text: "Good, now the rest of the chord." };
      }
      this.beat = Math.max(this.beat, group.startBeat);
      this.groupIndex++;
      this.status = "playing";
      return feedback;
    }

    this.wrong++;
    this.bump(feedback.targetMidi ?? targets[0]);
    for (const n of pending) this.byId.get(n.id)!.wrongUntil = this.elapsed + 0.4;
    return feedback;
  }

  private freeDetection(d: DetectionInput): Feedback | null {
    const window = this.hitWindowSec * this.beatsPerSecond;
    const at = this.beat - d.delay * this.beatsPerSecond;
    const candidates = this.notes.filter((n) => n.state !== "hit" && n.state !== "missed" && Math.abs(n.note.startBeat - at) <= window);
    const sameNote = candidates
      .filter((n) => n.note.midi === d.midi)
      .sort((a, b) => Math.abs(a.note.startBeat - at) - Math.abs(b.note.startBeat - at))[0];

    const feedback = describeAttempt(
      d.midi,
      d.cents,
      candidates.map((n) => n.note.midi),
      this.toleranceCents,
    );
    if (sameNote && feedback.kind === "correct") {
      sameNote.state = "hit";
      this.correct++;
      return feedback;
    }
    this.wrong++;
    if (feedback.targetMidi !== undefined) this.bump(feedback.targetMidi);
    for (const n of candidates) n.wrongUntil = this.elapsed + 0.4;
    return candidates.length ? feedback : { kind: "wrong", text: "That note isn't in the song here.", playedMidi: d.midi };
  }

  private finishLoopPass() {
    this.loopsCompleted++;
    this.rewindTo(this.loop!.startBeat);
    this.status = "playing";
  }

  private rewindTo(startBeat: number) {
    const end = this.loop?.endBeat ?? Infinity;
    for (const n of this.notes) {
      if (n.note.startBeat >= startBeat && n.note.startBeat < end) {
        n.state = "upcoming";
        n.wrongUntil = undefined;
      }
    }
    this.beat = startBeat - Math.min(this.leadInBeats, 2);
    this.groupIndex = this.firstGroupAtOrAfter(startBeat);
  }

  private firstGroupAtOrAfter(beat: number): number {
    const i = this.groups.findIndex((g) => g.startBeat >= beat - 1e-9);
    return i === -1 ? this.groups.length : i;
  }

  private bump(midi: number | undefined) {
    if (midi === undefined) return;
    this.trouble.set(midi, (this.trouble.get(midi) ?? 0) + 1);
  }
}
