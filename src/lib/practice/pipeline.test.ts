/**
 * End-to-end on synthetic audio: plucks -> NoteTracker -> PracticeSession,
 * the same wiring the practice page uses. This proves the parts fit
 * together; it is not a substitute for testing with a real kalimba.
 */
import { describe, expect, it } from "vitest";
import { NoteTracker } from "../audio/noteTracker";
import { KALIMBA_17_C } from "../music/kalimba";
import { parseTab } from "../music/tabs";
import type { Song } from "../music/types";
import { renderSignal, type PluckSpec } from "../../test/signals";
import { PracticeSession } from "./session";

const SR = 48000;

function song(tab: string, bpm: number): Song {
  return { id: "p", title: "P", bpm, beatsPerBar: 4, source: { kind: "manual" }, layoutId: KALIMBA_17_C.id, notes: parseTab(tab, { layout: KALIMBA_17_C }).notes, createdAt: "" };
}

/** Streams audio in 512-sample batches and ticks the session in step. */
function play(session: PracticeSession, plucks: PluckSpec[], duration: number) {
  const audio = renderSignal({ sampleRate: SR, duration, plucks, noise: 0.003, seed: 7 });
  const tracker = new NoteTracker({ sampleRate: SR });
  tracker.onNote = (d) => session.onDetection({ midi: d.midi, cents: d.cents, delay: d.delay });
  session.play();
  for (let i = 0; i < audio.length; i += 512) {
    tracker.setExpected(session.expectedMidis());
    tracker.push(audio.subarray(i, i + 512));
    session.tick(512 / SR);
  }
}

describe("mic to practice engine", () => {
  it("guided mode waits through a late, wrong start and finishes the song", () => {
    const s = new PracticeSession(song("1 3 5 1°", 120), { mode: "guided", leadInBeats: 1 });
    // The player is slow: a wrong note first, then each right note well after it is due.
    play(
      s,
      [
        { midi: 62, at: 1.0 },
        { midi: 60, at: 2.0 },
        { midi: 64, at: 3.5 },
        { midi: 67, at: 5.0 },
        { midi: 72, at: 6.5 },
      ],
      8.5,
    );
    expect(s.status).toBe("finished");
    expect(s.summary()).toMatchObject({ correct: 4, wrong: 1, completion: 100 });
  });

  it("free-flow mode scores a performance in time with one note missed", () => {
    const bpm = 90;
    const spb = 60 / bpm;
    const s = new PracticeSession(song("1 2 3 4 5 4 3 2", bpm), { mode: "free", leadInBeats: 4 });
    const start = 4 * spb;
    const plucks = [0, 1, 2, 4, 5, 6, 7].map((beat, k) => ({ midi: [60, 62, 64, 65, 67, 65, 64, 62][beat], at: start + beat * spb + (k % 2 ? 0.03 : -0.02) }));
    play(s, plucks, start + 9 * spb + 1);
    expect(s.status).toBe("finished");
    expect(s.summary()).toMatchObject({ correct: 7, missed: 1, wrong: 0 });
    expect(s.summary().troubleNotes[0].midi).toBe(65);
  });
});
