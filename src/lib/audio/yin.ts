/**
 * YIN fundamental-frequency estimator (de Cheveigné & Kawahara, 2002).
 *
 * YIN looks for the period at which the waveform best repeats itself, rather
 * than the loudest frequency. That matters for kalimba tines, whose first
 * overtone is loud, inharmonic and five to six times the fundamental: an FFT
 * peak picker locks onto it, YIN does not.
 *
 * The search is limited to a frequency band so that the detector is cheap
 * enough to run every 10 ms on the main thread.
 */

export interface YinOptions {
  sampleRate: number;
  /** Lowest frequency to consider, Hz. */
  minFrequency?: number;
  /** Highest frequency to consider, Hz. */
  maxFrequency?: number;
  /** Absolute threshold on the normalised difference (lower = stricter). */
  threshold?: number;
}

export interface PitchEstimate {
  frequency: number;
  /** 1 - aperiodicity at the chosen lag, 0..1. */
  confidence: number;
}

export class YinDetector {
  readonly sampleRate: number;
  readonly tauMin: number;
  readonly tauMax: number;
  private readonly threshold: number;
  private diff: Float32Array;

  constructor({ sampleRate, minFrequency = 180, maxFrequency = 1480, threshold = 0.15 }: YinOptions) {
    this.sampleRate = sampleRate;
    this.tauMin = Math.max(2, Math.floor(sampleRate / maxFrequency));
    this.tauMax = Math.ceil(sampleRate / minFrequency);
    this.threshold = threshold;
    this.diff = new Float32Array(this.tauMax + 2);
  }

  /** Smallest buffer the detector can work with. */
  get minimumBufferLength(): number {
    return this.tauMax * 2 + 2;
  }

  detect(buffer: Float32Array, start = 0, end = buffer.length): PitchEstimate | null {
    const tauMax = this.tauMax;
    const window = end - start - tauMax - 1;
    if (window < tauMax) return null;

    const d = this.diff;
    // Difference function d(tau) = sum_j (x_j - x_{j+tau})^2
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let sum = 0;
      for (let j = start, k = start + tau, stop = start + window; j < stop; j++, k++) {
        const delta = buffer[j] - buffer[k];
        sum += delta * delta;
      }
      d[tau] = sum;
    }

    // Cumulative mean normalised difference, in place.
    d[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      running += d[tau];
      d[tau] = running === 0 ? 1 : (d[tau] * tau) / running;
    }

    // First dip under the threshold, walked down to its local minimum.
    let tau = -1;
    for (let t = this.tauMin; t <= tauMax; t++) {
      if (d[t] < this.threshold) {
        while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
        tau = t;
        break;
      }
    }
    if (tau === -1) {
      // No clear period: take the global minimum but report low confidence.
      let best = this.tauMin;
      for (let t = this.tauMin + 1; t <= tauMax; t++) if (d[t] < d[best]) best = t;
      tau = best;
    }

    const value = d[tau];
    if (!Number.isFinite(value)) return null;

    // Parabolic interpolation around the minimum for sub-sample accuracy.
    let refined = tau;
    if (tau > 1 && tau < tauMax + 1) {
      const a = d[tau - 1];
      const b = d[tau];
      const c = d[tau + 1];
      const denom = a + c - 2 * b;
      if (denom !== 0) refined = tau + (a - c) / (2 * denom);
    }

    return {
      frequency: this.sampleRate / refined,
      confidence: Math.max(0, Math.min(1, 1 - value)),
    };
  }
}

/**
 * Tine pitch detector: YIN, then YIN again on a low-passed copy.
 *
 * A tine's second mode is inharmonic (≈6.3× the fundamental), so the waveform
 * never exactly repeats at the fundamental's period and plain YIN's minimum is
 * pulled up to a semitone sharp while that overtone is still sounding. The
 * first pass gives a rough fundamental; a 4th-order low-pass at twice that
 * frequency then removes the overtone (≈40 dB down) and the second pass
 * measures the fundamental cleanly.
 */
export class TinePitchDetector {
  readonly yin: YinDetector;
  private filtered: Float32Array = new Float32Array(0);

  constructor(options: YinOptions) {
    this.yin = new YinDetector(options);
  }

  detect(buffer: Float32Array, start = 0, end = buffer.length): PitchEstimate | null {
    const rough = this.yin.detect(buffer, start, end);
    if (!rough) return null;
    const length = end - start;
    if (this.filtered.length < length) this.filtered = new Float32Array(length);
    const f = this.filtered.subarray(0, length);
    f.set(buffer.subarray(start, end));
    const cutoff = Math.min(rough.frequency * 2, this.yin.sampleRate * 0.45);
    lowpassInPlace(f, this.yin.sampleRate, cutoff);
    lowpassInPlace(f, this.yin.sampleRate, cutoff);
    // Skip the filter's start-up transient.
    const settle = Math.min(Math.round((4 * this.yin.sampleRate) / cutoff), Math.floor(length / 4));
    const refined = this.yin.detect(f, settle, length);
    if (refined && refined.confidence >= rough.confidence - 0.1) return refined;
    return rough;
  }
}

/** Second-order Butterworth low-pass (RBJ biquad), applied in place. */
export function lowpassInPlace(buf: Float32Array, sampleRate: number, cutoff: number) {
  const w0 = (2 * Math.PI * cutoff) / sampleRate;
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const cos = Math.cos(w0);
  const a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0;
  const b1 = (1 - cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    buf[i] = y;
  }
}

export function rms(buffer: Float32Array, start = 0, end = buffer.length): number {
  let sum = 0;
  for (let i = start; i < end; i++) sum += buffer[i] * buffer[i];
  return Math.sqrt(sum / Math.max(1, end - start));
}
