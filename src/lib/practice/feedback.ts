import { numberNotation } from "../music/kalimba";
import { noteLetter, pitchClass } from "../music/pitch";

export type FeedbackKind = "correct" | "partial" | "wrong" | "octave" | "flat" | "sharp";

export interface Feedback {
  kind: FeedbackKind;
  text: string;
  /** The tine the player should go to, if any. */
  targetMidi?: number;
  playedMidi?: number;
}

const label = (midi: number) => `${noteLetter(midi)} (${numberNotation(midi)})`;

/**
 * Plain-language feedback for a played note against what the song wanted.
 * Speaks in keys and directions, never frequencies.
 */
export function describeAttempt(playedMidi: number, cents: number, targets: number[], toleranceCents: number): Feedback {
  if (targets.includes(playedMidi)) {
    if (cents < -toleranceCents) return { kind: "flat", text: "Almost! Your note is slightly flat. The tuner can fix that tine.", targetMidi: playedMidi, playedMidi };
    if (cents > toleranceCents) return { kind: "sharp", text: "Almost! Your note is slightly sharp. The tuner can fix that tine.", targetMidi: playedMidi, playedMidi };
    return { kind: "correct", text: "Correct!", targetMidi: playedMidi, playedMidi };
  }
  // Nearest target is the one the player was most likely reaching for.
  const target = [...targets].sort((a, b) => Math.abs(a - playedMidi) - Math.abs(b - playedMidi))[0];
  if (target === undefined) return { kind: "wrong", text: `You played ${label(playedMidi)}.`, playedMidi };
  if (pitchClass(target) === pitchClass(playedMidi)) {
    const dir = target > playedMidi ? "higher" : "lower";
    return { kind: "octave", text: `Right note, wrong octave. Try the ${dir} ${noteLetter(target)}.`, targetMidi: target, playedMidi };
  }
  return { kind: "wrong", text: `You played ${label(playedMidi)}, but the target is ${label(target)}.`, targetMidi: target, playedMidi };
}
