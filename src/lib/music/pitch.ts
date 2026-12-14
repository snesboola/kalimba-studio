/** Pitch maths shared by the audio engine, the tuner and the tab parser. */

export const A4_MIDI = 69;
export const DEFAULT_A4_HZ = 440;

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const LETTER_TO_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midiToFrequency(midi: number, a4 = DEFAULT_A4_HZ): number {
  return a4 * Math.pow(2, (midi - A4_MIDI) / 12);
}

/** Fractional MIDI number for a frequency. */
export function frequencyToMidiFloat(frequency: number, a4 = DEFAULT_A4_HZ): number {
  return A4_MIDI + 12 * Math.log2(frequency / a4);
}

/** Nearest note and how far off it is, in cents (-50..50). */
export function frequencyToNote(frequency: number, a4 = DEFAULT_A4_HZ): { midi: number; cents: number } {
  const exact = frequencyToMidiFloat(frequency, a4);
  const midi = Math.round(exact);
  return { midi, cents: (exact - midi) * 100 };
}

/** Signed distance in cents from `target` to `actual`. Positive means sharp. */
export function centsBetween(actual: number, target: number): number {
  return 1200 * Math.log2(actual / target);
}

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

/** "C", "F#", etc. without octave. */
export function noteLetter(midi: number): string {
  return SHARP_NAMES[pitchClass(midi)];
}

/** "C4", "F#5", etc. */
export function noteName(midi: number): string {
  return `${noteLetter(midi)}${octaveOf(midi)}`;
}

/**
 * Parse a note name like "C4", "f#5", "Bb3" or "E" (defaults to `defaultOctave`).
 * Returns undefined for anything that isn't a note.
 */
export function parseNoteName(text: string, defaultOctave = 4): number | undefined {
  const m = /^([A-Ga-g])([#♯b♭]?)(-?\d)?$/.exec(text.trim());
  if (!m) return undefined;
  const base = LETTER_TO_SEMITONE[m[1].toUpperCase()];
  const accidental = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
  const octave = m[3] !== undefined ? Number(m[3]) : defaultOctave;
  return (octave + 1) * 12 + base + accidental;
}
