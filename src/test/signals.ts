/**
 * Synthetic kalimba-like test signals.
 *
 * A tine behaves like a clamped-free bar: its second mode sits about 6.27x
 * above the fundamental (not a harmonic), is loud at the attack and dies
 * within ~100 ms, while the fundamental rings for seconds. A short burst of
 * broadband noise models the pluck itself. These are stand-ins for unit
 * tests only. Real recordings are checked with scripts/analyze-wav.ts.
 */
import { midiToFrequency } from "../lib/music/pitch";

export interface PluckSpec {
  midi: number;
  at: number; // seconds
  amplitude?: number;
  cents?: number;
  /** Loudness of the inharmonic overtone relative to the fundamental. */
  overtone?: number;
}

export interface SignalSpec {
  sampleRate?: number;
  duration: number;
  plucks?: PluckSpec[];
  noise?: number; // RMS of background white noise
  clicks?: number[]; // times of unpitched knocks
  seed?: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function renderSignal({ sampleRate = 48000, duration, plucks = [], noise = 0, clicks = [], seed = 1 }: SignalSpec): Float32Array {
  const n = Math.round(duration * sampleRate);
  const out = new Float32Array(n);
  const rand = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };

  for (const p of plucks) {
    // Plucking a tine that is still ringing restarts it, so the earlier
    // vibration stops (with a short fade) when the next pluck of it lands.
    const next = plucks.filter((q) => q.midi === p.midi && q.at > p.at).sort((a, b) => a.at - b.at)[0];
    const stopAt = next ? next.at : Infinity;
    const f = midiToFrequency(p.midi) * Math.pow(2, (p.cents ?? 0) / 1200);
    const amp = p.amplitude ?? 0.3;
    const over = p.overtone ?? 0.6;
    const ringTau = 2.2 * Math.pow(261.6 / f, 0.6); // higher tines die sooner
    const start = Math.round(p.at * sampleRate);
    const phase2 = rand() * Math.PI * 2;
    for (let i = start; i < n; i++) {
      const t = (i - start) / sampleRate;
      const tail = (stopAt - i / sampleRate) / 0.005;
      if (tail <= 0) break;
      const attack = Math.min(1, t / 0.002) * Math.min(1, tail);
      let s = amp * attack * Math.exp(-t / ringTau) * Math.sin(2 * Math.PI * f * t);
      s += amp * over * attack * Math.exp(-t / 0.06) * Math.sin(2 * Math.PI * f * 6.27 * t + phase2);
      if (t < 0.004) s += amp * 0.4 * gauss() * (1 - t / 0.004);
      out[i] += s;
    }
  }

  for (const at of clicks) {
    const start = Math.round(at * sampleRate);
    for (let i = start; i < Math.min(n, start + sampleRate * 0.01); i++) {
      const t = (i - start) / sampleRate;
      out[i] += 0.5 * gauss() * Math.exp(-t / 0.002);
    }
  }

  if (noise > 0) for (let i = 0; i < n; i++) out[i] += noise * gauss();
  return out;
}

/** Feed a signal through in chunks the size the AudioWorklet delivers. */
export function feed(push: (chunk: Float32Array) => void, signal: Float32Array, chunk = 128) {
  for (let i = 0; i < signal.length; i += chunk) push(signal.subarray(i, Math.min(signal.length, i + chunk)));
}
