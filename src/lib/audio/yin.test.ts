import { describe, expect, it } from "vitest";
import { midiToFrequency } from "@/lib/music/pitch";
import { renderSignal } from "@/test/signals";
import { TinePitchDetector, YinDetector } from "./yin";

describe("YinDetector", () => {
  const sampleRate = 48000;
  const yin = new YinDetector({ sampleRate });

  it("finds pure tones across the 17-key range", () => {
    for (const midi of [60, 64, 69, 76, 84, 88]) {
      const f = midiToFrequency(midi);
      const buf = new Float32Array(2048).map((_, i) => Math.sin((2 * Math.PI * f * i) / sampleRate));
      const est = yin.detect(buf)!;
      expect(1200 * Math.log2(est.frequency / f)).toBeCloseTo(0, 0);
      expect(est.confidence).toBeGreaterThan(0.95);
    }
  });

  const centsOff = (f: number, midi: number) => 1200 * Math.log2(f / midiToFrequency(midi));

  it("is pulled sharp by a tine's inharmonic overtone (why TinePitchDetector exists)", () => {
    const sig = renderSignal({ duration: 0.2, plucks: [{ midi: 64, at: 0, overtone: 1.5 }] });
    const est = yin.detect(sig, 960, 960 + 2048)!; // 20 ms after the pluck
    expect(centsOff(est.frequency, 64)).toBeGreaterThan(40);
  });

  it("TinePitchDetector measures the fundamental while the overtone is loud", () => {
    const tine = new TinePitchDetector({ sampleRate });
    for (const midi of [60, 64, 72, 88]) {
      const sig = renderSignal({ duration: 0.2, plucks: [{ midi, at: 0, overtone: 1.5 }] });
      const est = tine.detect(sig, 960, 960 + 2048)!;
      expect(Math.abs(centsOff(est.frequency, midi))).toBeLessThan(2);
    }
  });

  it("has low confidence on white noise", () => {
    const sig = renderSignal({ duration: 0.1, noise: 0.1 });
    const est = yin.detect(sig, 0, 2048);
    expect(est === null || est.confidence < 0.6).toBe(true);
  });
});
