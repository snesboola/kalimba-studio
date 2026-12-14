import { describe, expect, it } from "vitest";
import { centsBetween, frequencyToNote, midiToFrequency, noteName, parseNoteName } from "./pitch";

describe("pitch maths", () => {
  it("maps A4 and C4 to the right frequencies", () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 6);
    expect(midiToFrequency(60)).toBeCloseTo(261.6256, 3);
  });

  it("finds the nearest note and the cents offset", () => {
    expect(frequencyToNote(440)).toEqual({ midi: 69, cents: 0 });
    const slightlyFlatE = frequencyToNote(midiToFrequency(64) * Math.pow(2, -10 / 1200));
    expect(slightlyFlatE.midi).toBe(64);
    expect(slightlyFlatE.cents).toBeCloseTo(-10, 6);
  });

  it("measures cents between two frequencies", () => {
    expect(centsBetween(880, 440)).toBeCloseTo(1200, 6);
    expect(centsBetween(440, 466.1638)).toBeCloseTo(-100, 3);
  });

  it("names and parses notes", () => {
    expect(noteName(60)).toBe("C4");
    expect(noteName(73)).toBe("C#5");
    expect(parseNoteName("C4")).toBe(60);
    expect(parseNoteName("bb3")).toBe(58);
    expect(parseNoteName("E")).toBe(64);
    expect(parseNoteName("H2")).toBeUndefined();
  });
});
