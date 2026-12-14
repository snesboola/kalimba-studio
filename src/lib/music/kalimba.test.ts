import { describe, expect, it } from "vitest";
import { KALIMBA_17_C, numberNotation, octaveShiftFor, tineIndexFor } from "./kalimba";

describe("17-key C major layout", () => {
  it("has 17 tines from C4 to E6 with C4 in the centre", () => {
    expect(KALIMBA_17_C.tines).toHaveLength(17);
    expect(KALIMBA_17_C.tines[8].letter).toBe("C4");
    expect(KALIMBA_17_C.tines[0].letter).toBe("D6");
    expect(KALIMBA_17_C.tines[16].letter).toBe("E6");
  });

  it("alternates outwards, left then right, in ascending pitch", () => {
    const centre = 8;
    const order = [centre];
    for (let k = 1; k <= 8; k++) order.push(centre - k, centre + k);
    const midis = order.map((i) => KALIMBA_17_C.tines[i].midi);
    expect(midis).toEqual([...midis].sort((a, b) => a - b));
  });

  it("makes the centre tine the longest", () => {
    const longest = Math.max(...KALIMBA_17_C.tines.map((t) => t.length));
    expect(KALIMBA_17_C.tines[8].length).toBe(longest);
  });

  it("writes numbered notation with octave marks", () => {
    expect(numberNotation(60)).toBe("1");
    expect(numberNotation(76)).toBe("3°");
    expect(numberNotation(88)).toBe("3°°");
    expect(numberNotation(55)).toBe("5,");
    expect(numberNotation(61)).toBe("#1");
  });

  it("finds tines and octave substitutes", () => {
    expect(tineIndexFor(KALIMBA_17_C, 60)).toBe(8);
    expect(tineIndexFor(KALIMBA_17_C, 61)).toBeUndefined();
    expect(octaveShiftFor(KALIMBA_17_C, 48)).toBe(60); // C3 -> C4
    expect(octaveShiftFor(KALIMBA_17_C, 96)).toBe(84); // C7 -> C6
    expect(octaveShiftFor(KALIMBA_17_C, 61)).toBeUndefined(); // no C# at all
  });
});
