import { describe, expect, it } from "vitest";
import { KALIMBA_17_C } from "./kalimba";
import { formatTab, parseSingleNote, parseTab } from "./tabs";

const layout = KALIMBA_17_C;

describe("parseSingleNote", () => {
  it("reads numbered notes with octave marks", () => {
    expect(parseSingleNote("1")).toBe(60);
    expect(parseSingleNote("1°")).toBe(72);
    expect(parseSingleNote("1'")).toBe(72);
    expect(parseSingleNote("3°°")).toBe(88);
    expect(parseSingleNote("1̇")).toBe(72); // 1 with a combining dot above
    expect(parseSingleNote("5,")).toBe(55);
    expect(parseSingleNote("#4")).toBe(66);
  });

  it("reads letter names", () => {
    expect(parseSingleNote("E5")).toBe(76);
    expect(parseSingleNote("G")).toBe(67);
  });

  it("rejects junk", () => {
    expect(parseSingleNote("8")).toBeUndefined();
    expect(parseSingleNote("1x")).toBeUndefined();
  });
});

describe("parseTab", () => {
  it("places one note per beat and maps each to its tine", () => {
    const { notes, issues, totalBeats } = parseTab("1 1 5 5 | 6 6 5 -", { layout });
    expect(issues).toEqual([]);
    expect(totalBeats).toBe(8);
    expect(notes.map((n) => n.midi)).toEqual([60, 60, 67, 67, 69, 69, 67]);
    expect(notes.map((n) => n.startBeat)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(notes[6].durationBeats).toBe(2);
    expect(notes[0].tine).toBe(8);
  });

  it("handles chords, rests and short notes", () => {
    const { notes, totalBeats } = parseTab("(1 3 5) 0 1_ 2_ (135)", { layout });
    expect(totalBeats).toBe(4);
    expect(notes.filter((n) => n.startBeat === 0).map((n) => n.midi)).toEqual([60, 64, 67]);
    expect(notes.every((n) => (n.startBeat === 0 ? n.chord : true))).toBe(true);
    expect(notes.find((n) => n.midi === 60 && n.startBeat === 2)?.durationBeats).toBe(0.5);
    expect(notes.filter((n) => n.startBeat === 3).map((n) => n.midi)).toEqual([60, 64, 67]);
  });

  it("moves out-of-range notes by octaves and says so", () => {
    const { notes, issues } = parseTab("C3", { layout });
    expect(notes[0]).toMatchObject({ midi: 60, originalMidi: 48, playability: "octave-shifted" });
    expect(issues[0].severity).toBe("warning");
    expect(issues[0].message).toMatch(/moved to C4/);
  });

  it("never drops a note it can't place", () => {
    const { notes, issues } = parseTab("1 #1 2", { layout });
    expect(notes).toHaveLength(3);
    expect(notes[1]).toMatchObject({ playability: "unplayable", tine: undefined });
    expect(issues[0].message).toMatch(/can't be played/);
  });

  it("reports unknown tokens with their position", () => {
    const { issues } = parseTab("1 2 x 3", { layout });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ token: "x", index: 4, severity: "error" });
  });

  it("ignores comments", () => {
    const { notes } = parseTab("1 2 // twinkle\n3", { layout });
    expect(notes).toHaveLength(3);
  });
});

describe("formatTab", () => {
  it("round-trips a simple tab", () => {
    const text = "1 1 5 5 | 6 6 5 - | (1 3 5) 0 1_ 2_ 3 |";
    const parsed = parseTab(text, { layout });
    const again = parseTab(formatTab(parsed.notes), { layout });
    expect(again.notes.map(({ midi, startBeat, durationBeats }) => ({ midi, startBeat, durationBeats }))).toEqual(
      parsed.notes.map(({ midi, startBeat, durationBeats }) => ({ midi, startBeat, durationBeats })),
    );
  });
});
