import { describe, expect, it } from "vitest";
import { KALIMBA_17_C } from "../music/kalimba";
import { parseTab } from "../music/tabs";
import { SEED_SONGS } from "./seeds";

describe("seed songs", () => {
  it.each(SEED_SONGS.map((s) => [s.title, s] as const))("%s parses cleanly and fills whole bars", (_, song) => {
    const { issues, totalBeats } = parseTab(song.tab, { layout: KALIMBA_17_C });
    expect(issues).toEqual([]);
    const pickup = song.id === "seed-amazing-grace" ? 1 : 0;
    expect((totalBeats - pickup) % song.beatsPerBar).toBe(0);
  });

  it("supports a half-beat hold for dotted notes", () => {
    const { notes } = parseTab("3 -_ 2_", { layout: KALIMBA_17_C });
    expect(notes.map((n) => [n.startBeat, n.durationBeats])).toEqual([
      [0, 1.5],
      [1.5, 0.5],
    ]);
  });
});
