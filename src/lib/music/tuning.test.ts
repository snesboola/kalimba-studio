import { describe, expect, it } from "vitest";
import { KALIMBA_17_C } from "./kalimba";
import { midiToFrequency } from "./pitch";
import { judge, ReadingSmoother, tuningAdvice } from "./tuning";

const cents = (midi: number, c: number) => midiToFrequency(midi) * Math.pow(2, c / 1200);

describe("tuner", () => {
  it("judges against the nearest tine", () => {
    const r = judge(cents(64, -12), KALIMBA_17_C, "auto");
    expect(r.targetMidi).toBe(64);
    expect(r.verdict).toBe("flat");
    expect(r.cents).toBeCloseTo(-12, 5);
    expect(tuningAdvice(r)).toMatch(/push it in/);
  });

  it("says sharp tines need lengthening", () => {
    const r = judge(cents(67, 20), KALIMBA_17_C, 67);
    expect(r.verdict).toBe("sharp");
    expect(tuningAdvice(r)).toMatch(/pull it out/);
  });

  it("calls a few cents in tune", () => {
    expect(judge(cents(72, 3), KALIMBA_17_C, "auto").verdict).toBe("in-tune");
  });

  it("warns when the wrong tine is plucked for a chosen target", () => {
    expect(tuningAdvice(judge(midiToFrequency(65), KALIMBA_17_C, 60))).toMatch(/right tine/);
  });

  it("smooths outliers but follows a new note at once", () => {
    const s = new ReadingSmoother(5);
    [440, 441, 439, 452, 440].forEach((f) => s.push(f));
    expect(s.push(440)).toBe(440);
    expect(s.push(523.25)).toBe(523.25);
  });
});
