/**
 * Calibration maths, kept pure so it can be tested. The UI collects the
 * numbers (levels while the room is quiet, notes while the player plucks)
 * and these functions turn them into tracker settings.
 */
import type { NoteDetection } from "./types";

/**
 * Ambient noise from RMS levels recorded while nobody plays. Uses a high
 * percentile so the odd quiet moment doesn't make the gate too low, while a
 * single bump (a chair creak) doesn't make it too high.
 */
export function noiseFloorFrom(levels: number[]): number {
  if (levels.length === 0) return 0.001;
  const sorted = [...levels].sort((a, b) => a - b);
  const p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
  return Math.max(0.0003, p90);
}

export interface TuningResult {
  /** Median detuning of the instrument as a whole, cents. */
  offsetCents: number;
  /** Detections that matched the note asked for. */
  matched: number;
  /** Per note, cents from equal temperament after the offset is removed. */
  perNote: { midi: number; cents: number }[];
}

/**
 * The whole-instrument tuning offset from notes played on request. A
 * kalimba tuned a little sharp or flat overall still plays in tune with
 * itself, so this shifts what the app expects instead of failing every note.
 */
export function tuningFrom(detections: Pick<NoteDetection, "midi" | "cents">[], asked: number[]): TuningResult {
  const hits = detections.filter((d) => asked.includes(d.midi));
  if (hits.length === 0) return { offsetCents: 0, matched: 0, perNote: [] };
  const cents = hits.map((d) => d.cents).sort((a, b) => a - b);
  const offset = cents[Math.floor(cents.length / 2)];
  const byNote = new Map<number, number[]>();
  for (const d of hits) byNote.set(d.midi, [...(byNote.get(d.midi) ?? []), d.cents - offset]);
  return {
    offsetCents: Math.round(offset * 10) / 10,
    matched: hits.length,
    perNote: [...byNote.entries()].map(([midi, list]) => ({ midi, cents: Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 })),
  };
}
