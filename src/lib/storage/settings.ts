import { useSyncExternalStore } from "react";
import { localStore } from "./store";
import type { PracticeMode } from "../practice/session";

export interface Settings {
  layoutId: string;
  defaultMode: PracticeMode;
  /** How far off pitch (cents) still counts as the right note. */
  toleranceCents: number;
  /** Microphone sensitivity: a note must be this many times louder than the room. */
  gateMultiplier: number;
  /** From calibration. */
  noiseFloor: number | null;
  tuningOffsetCents: number;
  calibratedAt: string | null;
  /** Play the melody through the speakers while practising. */
  playMelody: boolean;
  metronome: boolean;
  volume: number;
  notation: "number" | "letter";
}

export const DEFAULT_SETTINGS: Settings = {
  layoutId: "17-c-major",
  defaultMode: "guided",
  toleranceCents: 40,
  gateMultiplier: 3,
  noiseFloor: null,
  tuningOffsetCents: 0,
  calibratedAt: null,
  playMelody: false,
  metronome: false,
  volume: 0.6,
  notation: "number",
};

const store = localStore<Settings>("kalimba-studio:settings", DEFAULT_SETTINGS, (raw) => ({ ...DEFAULT_SETTINGS, ...(raw as Partial<Settings>) }));

export const getSettings = store.get;

export function updateSettings(patch: Partial<Settings>) {
  store.set({ ...store.get(), ...patch });
}

export function useSettings(): Settings {
  return useSyncExternalStore(store.subscribe, store.get, store.serverSnapshot);
}
