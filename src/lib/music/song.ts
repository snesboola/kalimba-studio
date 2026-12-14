import type { NoteEvent, Song } from "./types";

export interface ChordGroup {
  startBeat: number;
  notes: NoteEvent[];
}

/** Notes that start together, in time order. Unplayable notes are left out. */
export function chordGroups(notes: NoteEvent[]): ChordGroup[] {
  const map = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    if (n.playability === "unplayable") continue;
    const key = Math.round(n.startBeat * 1000) / 1000;
    const list = map.get(key) ?? [];
    list.push(n);
    map.set(key, list);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([startBeat, notes]) => ({ startBeat, notes }));
}

export function songLengthBeats(song: Pick<Song, "notes">): number {
  return song.notes.reduce((max, n) => Math.max(max, n.startBeat + n.durationBeats), 0);
}

export function secondsPerBeat(bpm: number, speed = 1): number {
  return 60 / (bpm * speed);
}

/** A rough difficulty from note density, chords and range. */
export function estimateDifficulty(song: Pick<Song, "notes" | "bpm">): "beginner" | "intermediate" | "advanced" {
  if (song.notes.length === 0) return "beginner";
  const beats = Math.max(1, songLengthBeats(song));
  const notesPerSecond = song.notes.length / (beats * secondsPerBeat(song.bpm));
  const chordShare = song.notes.filter((n) => n.chord).length / song.notes.length;
  const midis = song.notes.map((n) => n.midi);
  const span = Math.max(...midis) - Math.min(...midis);
  const score = notesPerSecond * 1.2 + chordShare * 3 + span / 12;
  if (score < 3) return "beginner";
  if (score < 5) return "intermediate";
  return "advanced";
}

export function newId(prefix = "s"): string {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
