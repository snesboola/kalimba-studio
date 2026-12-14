import { describe, expect, it } from "vitest";
import { KALIMBA_17_C } from "@/lib/music/kalimba";
import { feed, renderSignal, type SignalSpec } from "@/test/signals";
import { NoteTracker, type TrackerOptions } from "./noteTracker";
import type { NoteDetection } from "./types";

function track(spec: SignalSpec, options: Partial<TrackerOptions> = {}): NoteDetection[] {
  const sampleRate = spec.sampleRate ?? 48000;
  const tracker = new NoteTracker({ sampleRate, ...options });
  const found: NoteDetection[] = [];
  tracker.onNote = (d) => found.push(d);
  feed((c) => tracker.push(c), renderSignal({ ...spec, sampleRate }));
  return found;
}

describe("NoteTracker", () => {
  it("detects every tine of the 17-key kalimba exactly once", () => {
    for (const tine of KALIMBA_17_C.tines) {
      const found = track({ duration: 1.2, plucks: [{ midi: tine.midi, at: 0.2 }], noise: 0.001 });
      expect(found.map((d) => d.midi), tine.letter).toEqual([tine.midi]);
      expect(Math.abs(found[0].cents)).toBeLessThan(5);
      expect(found[0].time).toBeGreaterThan(0.18);
      expect(found[0].time).toBeLessThan(0.22);
    }
  });

  it("does not re-trigger while a tine keeps ringing", () => {
    const found = track({ duration: 4, plucks: [{ midi: 60, at: 0.1, amplitude: 0.5 }], noise: 0.001 });
    expect(found).toHaveLength(1);
  });

  it("follows a melody of overlapping, still-ringing notes", () => {
    const melody = [60, 64, 67, 72, 67, 64, 60];
    const found = track({
      duration: 4,
      plucks: melody.map((midi, i) => ({ midi, at: 0.2 + i * 0.45 })),
      noise: 0.001,
    });
    expect(found.map((d) => d.midi)).toEqual(melody);
    found.forEach((d, i) => expect(Math.abs(d.time - (0.2 + i * 0.45))).toBeLessThan(0.015));
  });

  it("hears the same note plucked twice", () => {
    const found = track({ duration: 1.5, plucks: [{ midi: 67, at: 0.2 }, { midi: 67, at: 0.6 }] });
    expect(found.map((d) => d.midi)).toEqual([67, 67]);
  });

  it("hears a soft pluck over a loud ringing note", () => {
    const found = track({
      duration: 1.5,
      plucks: [
        { midi: 60, at: 0.1, amplitude: 0.6 },
        { midi: 76, at: 0.4, amplitude: 0.2 },
      ],
      noise: 0.001,
    });
    expect(found.map((d) => d.midi)).toEqual([60, 76]);
  });

  it("ignores silence, room noise and knocks", () => {
    expect(track({ duration: 2, noise: 0.003 })).toEqual([]);
    expect(track({ duration: 2, noise: 0.001, clicks: [0.3, 0.9, 1.4] })).toEqual([]);
  });

  it("respects the calibrated noise floor", () => {
    const quiet = { duration: 1, plucks: [{ midi: 64, at: 0.2, amplitude: 0.01 }], noise: 0.002 };
    expect(track(quiet, { noiseFloor: 0.002, gateMultiplier: 3 })).toEqual([]);
    expect(track({ ...quiet, plucks: [{ midi: 64, at: 0.2, amplitude: 0.2 }] }, { noiseFloor: 0.002 })).toHaveLength(1);
  });

  it("reports how far out of tune a tine is, and applies a tuning offset", () => {
    const sharp = track({ duration: 1, plucks: [{ midi: 69, at: 0.2, cents: 22 }] });
    expect(sharp[0].midi).toBe(69);
    expect(sharp[0].cents).toBeCloseTo(22, 0);
    const corrected = track({ duration: 1, plucks: [{ midi: 69, at: 0.2, cents: 22 }] }, { tuningOffsetCents: 20 });
    expect(corrected[0].cents).toBeCloseTo(2, 0);
  });

  it("works at 44.1 kHz", () => {
    const found = track({ sampleRate: 44100, duration: 1.5, plucks: [{ midi: 62, at: 0.2 }, { midi: 81, at: 0.7 }] });
    expect(found.map((d) => d.midi)).toEqual([62, 81]);
  });

  it("reports notes within ~60 ms of the pluck", () => {
    const found = track({ duration: 1, plucks: [{ midi: 60, at: 0.2 }] });
    expect(found[0].delay).toBeLessThan(0.06);
  });
});

describe("NoteTracker under harder conditions", () => {
  const seeds = Array.from({ length: 16 }, (_, i) => i + 1);

  it("follows fast stepwise melodies (neighbouring notes 2 semitones apart)", () => {
    const melody = [60, 62, 64, 65, 67, 65, 64, 62, 60, 62, 64, 60];
    for (const seed of seeds) {
      const found = track({ seed, duration: 4, plucks: melody.map((midi, i) => ({ midi, at: 0.2 + i * 0.25 })), noise: 0.004 });
      expect(found.map((d) => d.midi), `seed ${seed}`).toEqual(melody);
    }
  });

  it("hears chords as several notes at once", () => {
    for (const seed of seeds) {
      const found = track({
        seed,
        duration: 1.5,
        plucks: [
          { midi: 60, at: 0.2 },
          { midi: 64, at: 0.2 },
          { midi: 67, at: 0.2 },
          { midi: 72, at: 0.8 },
          { midi: 76, at: 0.8 },
        ],
        noise: 0.001,
      });
      expect(found.map((d) => d.midi).sort(), `seed ${seed}`).toEqual([60, 64, 67, 72, 76].sort());
    }
  });

  it("copes with a noisier room", () => {
    const melody = [67, 64, 60, 72, 69, 65];
    for (const seed of seeds) {
      const found = track(
        { seed, duration: 3, plucks: melody.map((midi, i) => ({ midi, at: 0.2 + i * 0.4 })), noise: 0.01 },
        { noiseFloor: 0.01 },
      );
      expect(found.map((d) => d.midi), `seed ${seed}`).toEqual(melody);
    }
  });

  it("recognises a kalimba whose tines are each up to 25 cents off", () => {
    const melody = [60, 64, 67, 72, 76, 79, 84, 88];
    for (const seed of seeds) {
      const cents = melody.map((_, i) => ((i * 37 + seed * 11) % 50) - 25);
      const found = track({ seed, duration: 4, plucks: melody.map((midi, i) => ({ midi, at: 0.2 + i * 0.4, cents: cents[i] })) });
      expect(found.map((d) => d.midi), `seed ${seed}`).toEqual(melody);
      found.forEach((d, i) => expect(Math.abs(d.cents - cents[i])).toBeLessThan(8));
    }
  });
});

describe("NoteTracker extras", () => {
  it("prefers the note the song expects when it clearly rose", () => {
    const tracker = new NoteTracker({ sampleRate: 48000 });
    const found: number[] = [];
    tracker.onNote = (d) => found.push(d.midi);
    tracker.setExpected([64]);
    // E4 plucked softly a semitone below a loud, freshly plucked F4.
    feed((c) => tracker.push(c), renderSignal({ duration: 1, plucks: [{ midi: 65, at: 0.2, amplitude: 0.3 }, { midi: 64, at: 0.2, amplitude: 0.2 }] }));
    expect(found).toContain(64);
  });

  it("produces continuous readings for the tuner", () => {
    const tracker = new NoteTracker({ sampleRate: 48000 });
    const readings: { midi: number | null; cents: number | null }[] = [];
    tracker.onReading = (r) => readings.push(r);
    feed((c) => tracker.push(c), renderSignal({ duration: 1, plucks: [{ midi: 69, at: 0.1, cents: -12 }] }));
    const settled = readings.slice(30, 60).filter((r) => r.midi !== null);
    expect(settled.length).toBeGreaterThan(20);
    for (const r of settled) {
      expect(r.midi).toBe(69);
      expect(r.cents!).toBeCloseTo(-12, 0);
    }
  });
});
