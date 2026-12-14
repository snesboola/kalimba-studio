import type { KalimbaLayout, Tine } from "./types";
import { noteName, pitchClass } from "./pitch";

const C_MAJOR_DEGREE: Record<number, number> = { 0: 1, 2: 2, 4: 3, 5: 4, 7: 5, 9: 6, 11: 7 };

/**
 * Numbered kalimba notation relative to a tonic (default C4 = "1").
 * One "°" per octave above, one "," per octave below. Accidentals get "#".
 */
export function numberNotation(midi: number, tonicMidi = 60): string {
  const rel = midi - tonicMidi;
  const octave = Math.floor(rel / 12);
  const pc = pitchClass(rel);
  let degree = C_MAJOR_DEGREE[pc];
  let sharp = "";
  if (degree === undefined) {
    degree = C_MAJOR_DEGREE[pc - 1];
    sharp = "#";
  }
  const marks = octave > 0 ? "°".repeat(octave) : ",".repeat(-octave);
  return `${sharp}${degree}${marks}`;
}

/**
 * Build a layout from notes listed left to right as the player sees them.
 * Tine length is derived from pitch: lowest note longest.
 */
export function buildLayout(id: string, name: string, leftToRight: number[], tonicMidi = 60): KalimbaLayout {
  const lo = Math.min(...leftToRight);
  const hi = Math.max(...leftToRight);
  const tines: Tine[] = leftToRight.map((midi, position) => ({
    midi,
    position,
    number: numberNotation(midi, tonicMidi),
    letter: noteName(midi),
    length: hi === lo ? 1 : 1 - 0.55 * ((midi - lo) / (hi - lo)),
  }));
  return { id, name, tines };
}

/** Standard 17-key kalimba in C major, C4..E6, centre tine lowest. */
export const KALIMBA_17_C = buildLayout(
  "17-c-major",
  "17-key, C major",
  // D6 B5 G5 E5 C5 A4 F4 D4 C4 E4 G4 B4 D5 F5 A5 C6 E6
  [86, 83, 79, 76, 72, 69, 65, 62, 60, 64, 67, 71, 74, 77, 81, 84, 88],
);

export const LAYOUTS: Record<string, KalimbaLayout> = {
  [KALIMBA_17_C.id]: KALIMBA_17_C,
};

export function getLayout(id: string | undefined): KalimbaLayout {
  return (id && LAYOUTS[id]) || KALIMBA_17_C;
}

/** Tine index for a MIDI note, or undefined if the instrument doesn't have it. */
export function tineIndexFor(layout: KalimbaLayout, midi: number): number | undefined {
  const i = layout.tines.findIndex((t) => t.midi === midi);
  return i === -1 ? undefined : i;
}

export function layoutRange(layout: KalimbaLayout): { low: number; high: number } {
  const midis = layout.tines.map((t) => t.midi);
  return { low: Math.min(...midis), high: Math.max(...midis) };
}

/**
 * Find a playable stand-in for a note the layout lacks: the same pitch class
 * shifted by whole octaves, closest to the original. Undefined if none exists
 * (e.g. a sharp on a diatonic kalimba).
 */
export function octaveShiftFor(layout: KalimbaLayout, midi: number): number | undefined {
  let best: number | undefined;
  for (const t of layout.tines) {
    if (pitchClass(t.midi) !== pitchClass(midi)) continue;
    if (best === undefined || Math.abs(t.midi - midi) < Math.abs(best - midi)) best = t.midi;
  }
  return best;
}
