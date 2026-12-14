import { describe, expect, it } from "vitest";
import { alignSequences } from "./align";

describe("alignSequences", () => {
  it("counts matches, wrong, missed and extra notes", () => {
    expect(alignSequences([60, 62, 64, 65], [60, 62, 64, 65])).toEqual({ matches: 4, substitutions: 0, missing: 0, extra: 0 });
    expect(alignSequences([60, 62, 64, 65], [60, 64, 65])).toMatchObject({ matches: 3, missing: 1 });
    expect(alignSequences([60, 62, 64], [60, 61, 62, 64])).toMatchObject({ matches: 3, extra: 1 });
    expect(alignSequences([60, 62, 64], [60, 63, 64])).toMatchObject({ matches: 2, substitutions: 1 });
  });
});
