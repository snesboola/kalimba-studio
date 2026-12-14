import { describe, expect, it } from "vitest";
import { noiseFloorFrom, tuningFrom } from "./calibration";

describe("calibration", () => {
  it("ignores the odd loud moment when measuring the room", () => {
    const levels = Array.from({ length: 100 }, (_, i) => (i === 50 ? 0.2 : 0.002));
    expect(noiseFloorFrom(levels)).toBeCloseTo(0.002);
  });

  it("finds an overall detuning and ignores wrong notes", () => {
    const r = tuningFrom(
      [
        { midi: 60, cents: 12 },
        { midi: 64, cents: 10 },
        { midi: 67, cents: 15 },
        { midi: 62, cents: -40 },
      ],
      [60, 64, 67],
    );
    expect(r.offsetCents).toBe(12);
    expect(r.matched).toBe(3);
    expect(r.perNote.find((n) => n.midi === 67)?.cents).toBe(3);
  });
});
