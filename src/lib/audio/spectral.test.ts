import { describe, expect, it } from "vitest";
import { midiToFrequency } from "@/lib/music/pitch";
import { KALIMBA_17_C } from "@/lib/music/kalimba";
import { TineAnalyzer } from "./spectral";

describe("TineAnalyzer", () => {
  const sampleRate = 12000;
  const length = 420; // 35 ms
  const midis = KALIMBA_17_C.tines.map((t) => t.midi).sort((a, b) => a - b);
  const analyzer = new TineAnalyzer(midis.map((m) => midiToFrequency(m)), length, sampleRate);

  const tone = (parts: { midi: number; amp: number; phase: number }[]) =>
    Float32Array.from({ length }, (_, i) =>
      parts.reduce((s, p) => s + p.amp * Math.cos((2 * Math.PI * midiToFrequency(p.midi) * i) / sampleRate + p.phase), 0),
    );

  it("separates tines a semitone apart (E4 and F4)", () => {
    for (const phase of [0, 1, 2, 3]) {
      const amps = analyzer.measure(tone([{ midi: 64, amp: 0.5, phase }, { midi: 65, amp: 0.2, phase: 0 }]), 0);
      const amp = (m: number) => Math.hypot(amps[midis.indexOf(m)].re, amps[midis.indexOf(m)].im);
      expect(amp(64)).toBeCloseTo(0.5, 3);
      expect(amp(65)).toBeCloseTo(0.2, 3);
      expect(amp(67)).toBeLessThan(1e-3);
    }
  });

  it("recovers a three-note chord with the right phases", () => {
    const parts = [
      { midi: 60, amp: 0.3, phase: 0.4 },
      { midi: 64, amp: 0.25, phase: -1.2 },
      { midi: 67, amp: 0.2, phase: 2.5 },
    ];
    const amps = analyzer.measure(tone(parts), 0);
    for (const p of parts) {
      const a = amps[midis.indexOf(p.midi)];
      expect(Math.hypot(a.re, a.im)).toBeCloseTo(p.amp, 3);
      expect(Math.atan2(a.im, a.re)).toBeCloseTo(p.phase, 2);
    }
  });
});
