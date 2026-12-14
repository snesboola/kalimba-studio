/**
 * The common music format. Every import path (manual tabs, OMR, Pinterest)
 * produces a Song, and the practice engine only ever reads Songs.
 * See docs/ARCHITECTURE.md §3.
 */

export type Playability = "ok" | "octave-shifted" | "unplayable";

export interface NoteEvent {
  id: string;
  /** Pitch and octave in one number (C4 = 60). */
  midi: number;
  startBeat: number;
  durationBeats: number;
  /** 0..1 when the source provides it. */
  velocity?: number;
  /** True when another note starts at the same beat. */
  chord?: boolean;
  /** Index into the layout's tines. Undefined when the note can't be played. */
  tine?: number;
  playability: Playability;
  /** Set when a converter moved the note away from its written pitch. */
  originalMidi?: number;
}

export type SongSourceKind = "manual" | "seed" | "omr" | "pinterest";

export type Difficulty = "beginner" | "intermediate" | "advanced";

export interface Song {
  id: string;
  title: string;
  artist?: string;
  /** Quarter-note beats per minute. */
  bpm: number;
  beatsPerBar: number;
  key?: string;
  difficulty?: Difficulty;
  source: { kind: SongSourceKind; url?: string; fileUrl?: string };
  layoutId: string;
  notes: NoteEvent[];
  /** The editable tab text the song was built from, if any. */
  tabText?: string;
  createdAt: string;
  favourite?: boolean;
  lastPractisedAt?: string;
  bestAccuracy?: number;
}

export interface Tine {
  midi: number;
  /** Numbered notation, e.g. "1", "3°", "5°°". */
  number: string;
  /** Letter notation with octave, e.g. "C4". */
  letter: string;
  /** 0 = leftmost tine as you look at the instrument. */
  position: number;
  /** Relative length 0..1, centre tine is longest. */
  length: number;
}

export interface KalimbaLayout {
  id: string;
  name: string;
  /** Tines ordered left to right as seen by the player. */
  tines: Tine[];
}
