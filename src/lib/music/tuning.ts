/**
 * Tuner logic, kept apart from the screen so it can be tested.
 */
import type { KalimbaLayout } from "./types";
import { centsBetween, frequencyToMidiFloat, midiToFrequency } from "./pitch";

export type TuneVerdict = "in-tune" | "flat" | "sharp";

export interface TunerReading {
  frequency: number;
  /** Tine the reading is judged against. */
  targetMidi: number;
  targetFrequency: number;
  /** Nearest semitone to what was heard. */
  heardMidi: number;
  cents: number;
  verdict: TuneVerdict;
}

/** Within this many cents counts as in tune. */
export const IN_TUNE_CENTS = 5;

/** The layout tine closest in pitch to a frequency. */
export function nearestTine(layout: KalimbaLayout, frequency: number, a4 = 440): number {
  const m = frequencyToMidiFloat(frequency, a4);
  return layout.tines.reduce((best, t) => (Math.abs(t.midi - m) < Math.abs(best - m) ? t.midi : best), layout.tines[0].midi);
}

export function judge(frequency: number, layout: KalimbaLayout, target: number | "auto", a4 = 440): TunerReading {
  const targetMidi = target === "auto" ? nearestTine(layout, frequency, a4) : target;
  const targetFrequency = midiToFrequency(targetMidi, a4);
  const cents = centsBetween(frequency, targetFrequency);
  return {
    frequency,
    targetMidi,
    targetFrequency,
    heardMidi: Math.round(frequencyToMidiFloat(frequency, a4)),
    cents,
    verdict: Math.abs(cents) <= IN_TUNE_CENTS ? "in-tune" : cents < 0 ? "flat" : "sharp",
  };
}

/**
 * What to do with the tuning hammer. A shorter vibrating tine sounds higher,
 * so a flat tine is pushed in (shortened) and a sharp one pulled out.
 */
export function tuningAdvice(r: TunerReading): string {
  const big = Math.abs(r.cents) > 30;
  if (r.verdict === "in-tune") return "In tune. Leave this tine as it is.";
  if (r.heardMidi !== r.targetMidi && Math.abs(r.cents) > 60)
    return "That's far from this tine's note. Check you're plucking the right tine before you tune.";
  const tap = big ? "a light tap" : "a very light tap";
  if (r.verdict === "flat")
    return `Flat: the tine is too long. Give the free (playing) end ${tap} with the hammer to push it in towards the bridge, then pluck again to check.`;
  return `Sharp: the tine is too short. Give the back end of the tine ${tap} to pull it out towards you, then pluck again to check.`;
}

/** Median-smooths noisy readings so the needle doesn't jitter. */
export class ReadingSmoother {
  private values: number[] = [];
  constructor(private readonly size = 7) {}
  push(frequency: number): number {
    // Start again if the note changed (more than ~half a semitone away).
    const last = this.values.at(-1);
    if (last && Math.abs(centsBetween(frequency, last)) > 60) this.values = [];
    this.values.push(frequency);
    if (this.values.length > this.size) this.values.shift();
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
  clear() {
    this.values = [];
  }
}
