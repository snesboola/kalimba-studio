import { describe, expect, it } from "vitest";
import { parseTab } from "../music/tabs";
import { KALIMBA_17_C } from "../music/kalimba";
import type { Song } from "../music/types";
import { PracticeSession } from "./session";
import { describeAttempt } from "./feedback";

function song(tab: string, bpm = 60): Song {
  return {
    id: "t",
    title: "Test",
    bpm,
    beatsPerBar: 4,
    source: { kind: "manual" },
    layoutId: "17-c-major",
    notes: parseTab(tab, { layout: KALIMBA_17_C }).notes,
    createdAt: "2026-01-01T00:00:00Z",
  };
}

/** Run the clock in small steps. */
function run(s: PracticeSession, seconds: number, step = 1 / 60) {
  for (let t = 0; t < seconds - 1e-9; t += step) s.tick(step);
}

describe("feedback", () => {
  it("speaks in keys, not frequencies", () => {
    expect(describeAttempt(60, 0, [60], 40).text).toBe("Correct!");
    expect(describeAttempt(62, 0, [64], 40).text).toBe("You played D (2), but the target is E (3).");
    expect(describeAttempt(60, 0, [72], 40).text).toBe("Right note, wrong octave. Try the higher C.");
    expect(describeAttempt(60, -55, [60], 40).text).toMatch(/slightly flat/);
    expect(describeAttempt(60, 55, [60], 40).text).toMatch(/slightly sharp/);
  });
});

describe("guided mode", () => {
  it("waits at each note until it is played", () => {
    const s = new PracticeSession(song("1 2 3"), { mode: "guided", leadInBeats: 1 });
    s.play();
    run(s, 5);
    expect(s.status).toBe("waiting");
    expect(s.beat).toBe(0);
    expect(s.expectedMidis()).toEqual([60]);

    expect(s.onDetection({ midi: 62, cents: 0, delay: 0.05 })?.kind).toBe("wrong");
    expect(s.beat).toBe(0);
    expect(s.onDetection({ midi: 60, cents: 3, delay: 0.05 })?.text).toBe("Correct!");
    expect(s.status).toBe("playing");

    run(s, 3);
    expect(s.beat).toBe(1);
    expect(s.expectedMidis()).toEqual([62]);
    s.onDetection({ midi: 62, cents: 0, delay: 0 });
    run(s, 2);
    s.onDetection({ midi: 64, cents: 0, delay: 0 });
    run(s, 2);
    expect(s.status).toBe("finished");
    const sum = s.summary();
    expect(sum.correct).toBe(3);
    expect(sum.wrong).toBe(1);
    expect(sum.accuracy).toBe(75);
    expect(sum.completion).toBe(100);
    expect(sum.troubleNotes[0]).toEqual({ midi: 60, count: 1 });
  });

  it("needs every note of a chord", () => {
    const s = new PracticeSession(song("(1 3 5) 1"), { mode: "guided", leadInBeats: 0 });
    s.play();
    s.tick(0.01);
    expect(s.expectedMidis().sort()).toEqual([60, 64, 67]);
    expect(s.onDetection({ midi: 64, cents: 0, delay: 0 })?.kind).toBe("partial");
    expect(s.onDetection({ midi: 60, cents: 0, delay: 0 })?.kind).toBe("partial");
    expect(s.status).toBe("waiting");
    expect(s.onDetection({ midi: 67, cents: 0, delay: 0 })?.kind).toBe("correct");
    expect(s.status).toBe("playing");
  });

  it("speed changes how fast the notes come, not which notes", () => {
    const s = new PracticeSession(song("1 2", 120), { mode: "guided", leadInBeats: 2, speed: 0.5 });
    s.play();
    run(s, 1);
    expect(s.beat).toBeCloseTo(-1, 1);
  });
});

describe("free mode", () => {
  const bpm = 60; // one beat per second

  it("never stops, and counts hits, wrong notes and misses", () => {
    const s = new PracticeSession(song("1 2 3 4", bpm), { mode: "free", leadInBeats: 1 });
    s.play();
    run(s, 1.05); // first note due at 1 s
    expect(s.onDetection({ midi: 60, cents: 0, delay: 0.05 })?.kind).toBe("correct");
    run(s, 1);
    expect(s.onDetection({ midi: 65, cents: 0, delay: 0.05 })?.kind).toBe("wrong");
    run(s, 1);
    // note 3 (E4) is left unplayed and becomes a miss
    run(s, 1);
    s.onDetection({ midi: 65, cents: 0, delay: 0.04 });
    run(s, 2);
    expect(s.status).toBe("finished");
    const sum = s.summary();
    expect(sum).toMatchObject({ correct: 2, wrong: 1, missed: 2, total: 4, completion: 50, accuracy: 40 });
  });

  it("back-dates a detection by its delay", () => {
    const s = new PracticeSession(song("1", bpm), { mode: "free", leadInBeats: 1, hitWindowSec: 0.2 });
    s.play();
    run(s, 1.3); // 0.3 s late on the clock, but plucked 0.15 s late
    expect(s.onDetection({ midi: 60, cents: 0, delay: 0.15 })?.kind).toBe("correct");
  });

  it("loops a section", () => {
    const s = new PracticeSession(song("1 2 3 4", bpm), { mode: "free", leadInBeats: 0, loop: { startBeat: 1, endBeat: 3 } });
    s.play();
    run(s, 2.1);
    expect(s.loopsCompleted).toBe(1);
    expect(s.status).toBe("playing");
    expect(s.beat).toBeLessThan(1.5);
  });
});
