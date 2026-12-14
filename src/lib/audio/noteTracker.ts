/**
 * Turns a stream of microphone samples into note events.
 *
 * A kalimba tine rings for seconds, so "the pitch I can hear" is not the same
 * as "the note that was just played". The tracker therefore reports a note
 * only when it sees an **onset**: a sharp rise in high-frequency energy over
 * the last few analysis hops. That energy is measured above ~1.8 kHz, where
 * a fresh pluck puts its click and its fast-dying inharmonic overtone, and
 * where the fundamentals of tines that are still ringing (all below 1.5 kHz)
 * don't reach. So a soft pluck over loud ringing notes is still seen, and
 * the slow beating between ringing neighbours isn't mistaken for a pluck. After an onset it compares the energy at every candidate pitch
 * just before and just after the attack; the pitch that rose is the note
 * that was played, even if older notes are still ringing louder (see
 * spectral.ts). Two agreeing readings produce a NoteDetection per note, so
 * chords come out as several detections with the same time. A tine that is merely still ringing never
 * produces an onset, so it can't be mistaken for a fresh note.
 *
 * Pure TypeScript with no browser APIs, so the exact same code runs in the
 * app, in unit tests and in scripts/analyze-wav.ts.
 */
import { frequencyToMidiFloat } from "../music/pitch";
import type { NoteDetection, PitchReading } from "./types";
import { KALIMBA_17_C } from "../music/kalimba";
import { findNewNotes, TineAnalyzer } from "./spectral";
import { lowpassInPlace, rms, TinePitchDetector } from "./yin";

export interface TrackerOptions {
  sampleRate: number;
  /** Samples between analyses. ~10 ms is a good balance. */
  hopSize?: number;
  /** Lowest/highest fundamental to look for, Hz. */
  minFrequency?: number;
  maxFrequency?: number;
  /** Absolute RMS below which nothing is considered a note. */
  minLevel?: number;
  /** Ambient noise RMS measured during calibration. */
  noiseFloor?: number;
  /** A note must be this many times louder than the noise floor. */
  gateMultiplier?: number;
  /** Attack energy must rise by this factor over the quietest of the last few hops. */
  onsetRatio?: number;
  /** How many previous hops the rise is measured against. */
  onsetLookbackHops?: number;
  /** Ignore new onsets closer together than this, seconds. */
  minInterOnset?: number;
  /** Minimum YIN confidence for a reading to count. */
  minConfidence?: number;
  /** Skip this much of the attack before measuring pitch, seconds. */
  attackSkip?: number;
  /** Global tuning correction in cents, from calibration. */
  tuningOffsetCents?: number;
  /**
   * The notes the instrument can actually make (MIDI). Listening only for
   * these, rather than every semitone, is what lets the tracker tell which
   * tine was plucked. Defaults to the standard 17-key C major kalimba.
   */
  candidates?: number[];
  a4?: number;
}

interface PendingOnset {
  sample: number;
  level: number;
  attempts: number;
  /** Tines found on the previous attempt; two matching attempts settle it. */
  lastKey?: string;
  lastPhases?: Map<number, number>;
  lastAbs?: number;
}

export class NoteTracker {
  readonly sampleRate: number;
  readonly hopSize: number;
  private readonly detector: TinePitchDetector;
  private readonly opts: Required<Omit<TrackerOptions, "sampleRate" | "hopSize">>;

  private ring: Float32Array;
  private writePos = 0;
  private filled = 0;
  private totalSamples = 0;
  private sinceHop = 0;
  private hopFlux: number[] = [];
  private readonly highpass: Biquad[];
  private hopHighEnergy = 0;
  private lastOnsetSample = -Infinity;
  private pending: PendingOnset | null = null;
  private analysisWindow: number;
  private scratch: Float32Array;
  // Onset analysis runs on a ~12 kHz copy (see resolvePending).
  private readonly decimation: number;
  private readonly decRate: number;
  /** Length of the before/after comparison windows, in decimated samples. */
  private readonly windowDec: number;
  private segment: Float32Array = new Float32Array(0);
  private decimated: Float32Array = new Float32Array(0);
  private analyzerKey = "";
  private tineAnalyzer?: TineAnalyzer;
  private candidateMidis: number[] = [];

  private expected: Set<number> = new Set();

  onNote?: (d: NoteDetection) => void;
  onReading?: (r: PitchReading) => void;

  constructor(options: TrackerOptions) {
    this.sampleRate = options.sampleRate;
    this.hopSize = options.hopSize ?? Math.round(options.sampleRate / 94);
    this.opts = {
      minFrequency: 180,
      maxFrequency: 1480,
      minLevel: 0.002,
      noiseFloor: 0,
      gateMultiplier: 3,
      onsetRatio: 1.8,
      onsetLookbackHops: 3,
      minInterOnset: 0.08,
      minConfidence: 0.8,
      attackSkip: 0.006,
      tuningOffsetCents: 0,
      a4: 440,
      candidates: KALIMBA_17_C.tines.map((t) => t.midi),
      ...stripUndefined(options),
    };
    this.detector = new TinePitchDetector({
      sampleRate: this.sampleRate,
      minFrequency: this.opts.minFrequency,
      maxFrequency: this.opts.maxFrequency,
    });
    // At least ~22 ms of signal on top of the longest lag YIN considers.
    const tauMax = this.detector.yin.tauMax;
    this.analysisWindow = tauMax + Math.max(tauMax, Math.round(0.022 * this.sampleRate)) + 2;
    this.scratch = new Float32Array(this.analysisWindow);
    const hpCutoff = Math.min(1800, this.sampleRate * 0.4);
    this.highpass = [new Biquad(this.sampleRate, hpCutoff), new Biquad(this.sampleRate, hpCutoff)];

    this.decimation = Math.max(1, Math.round(this.sampleRate / 12000));
    this.decRate = this.sampleRate / this.decimation;
    this.windowDec = Math.round(0.035 * this.decRate);
    this.ring = new Float32Array(Math.max(this.analysisWindow * 4, Math.round(this.sampleRate * 0.35)));
  }

  /**
   * Tell the tracker which notes the song expects next. When one of them is
   * among the notes that clearly rose, it wins over a slightly stronger
   * neighbour, the same way a teacher listening for a specific note would
   * hear it. Pass [] to listen without expectations.
   */
  setExpected(midis: number[]) {
    this.expected = new Set(midis);
  }

  /** Current gate level: the louder of the absolute floor and the calibrated noise. */
  get gate(): number {
    return Math.max(this.opts.minLevel, this.opts.noiseFloor * this.opts.gateMultiplier);
  }

  /** Seconds of audio processed so far. */
  get currentTime(): number {
    return this.totalSamples / this.sampleRate;
  }

  update(options: Partial<TrackerOptions>) {
    Object.assign(this.opts, stripUndefined(options));
  }

  reset() {
    this.writePos = 0;
    this.filled = 0;
    this.sinceHop = 0;
    this.hopFlux = [];
    this.pending = null;
    this.lastOnsetSample = -Infinity;
  }

  /** Feed any number of samples. Callbacks fire synchronously. */
  push(samples: Float32Array) {
    const [hp1, hp2] = this.highpass;
    for (let i = 0; i < samples.length; i++) {
      const high = hp2.process(hp1.process(samples[i]));
      this.hopHighEnergy += high * high;
      this.ring[this.writePos] = samples[i];
      this.writePos = (this.writePos + 1) % this.ring.length;
      if (this.filled < this.ring.length) this.filled++;
      this.totalSamples++;
      if (++this.sinceHop >= this.hopSize) {
        this.sinceHop = 0;
        this.analyseHop();
      }
    }
  }

  /** Copy the most recent `length` samples (ending `offset` samples ago) into `out`. */
  private copyRecent(out: Float32Array, length: number, offset = 0): boolean {
    if (this.filled < length + offset) return false;
    let idx = (this.writePos - length - offset + this.ring.length * 2) % this.ring.length;
    for (let i = 0; i < length; i++) {
      out[i] = this.ring[idx];
      idx = (idx + 1) % this.ring.length;
    }
    return true;
  }

  private analyseHop() {
    const hopBuf = this.scratch.subarray(0, this.hopSize);
    this.copyRecent(hopBuf, this.hopSize);
    const level = rms(hopBuf);
    const flux = Math.sqrt(this.hopHighEnergy / this.hopSize);
    this.hopHighEnergy = 0;
    const now = this.totalSamples;

    // ---- Onset detection -------------------------------------------------
    const lookback = this.hopFlux.slice(-this.opts.onsetLookbackHops);
    const baseline = lookback.length ? Math.min(...lookback) : Infinity;
    const gate = this.gate;
    const isRise = level > gate && flux > baseline * this.opts.onsetRatio;
    const farEnough = (now - this.lastOnsetSample) / this.sampleRate >= this.opts.minInterOnset;
    if (isRise && farEnough) {
      // Place the onset at the start of this hop; the rise happened within it.
      this.lastOnsetSample = now - this.hopSize;
      this.pending = { sample: this.lastOnsetSample, level, attempts: 0 };
    } else if (this.pending && level > this.pending.level) {
      this.pending.level = level;
    }
    this.hopFlux.push(flux);
    if (this.hopFlux.length > 16) this.hopFlux.shift();

    // ---- Continuous reading (tuner) -------------------------------------
    // Only computed when someone (the tuner) is listening for it.
    let estimate = null;
    if (this.onReading && this.filled >= this.analysisWindow && level > gate) {
      this.copyRecent(this.scratch, this.analysisWindow);
      estimate = this.detector.detect(this.scratch);
    }
    if (this.onReading) {
      const ok = estimate && estimate.confidence >= this.opts.minConfidence;
      const exact = ok ? this.toMidiFloat(estimate!.frequency) : null;
      this.onReading({
        time: now / this.sampleRate,
        frequency: ok ? estimate!.frequency : null,
        midi: exact !== null ? Math.round(exact) : null,
        cents: exact !== null ? (exact - Math.round(exact)) * 100 : null,
        confidence: estimate?.confidence ?? 0,
        level,
      });
    }

    // ---- Resolve a pending onset into a note ----------------------------
    if (this.pending) this.resolvePending();
  }

  /**
   * Work out which tine(s) a pending onset added, by comparing every tine's
   * amplitude just before and just after the attack (see spectral.ts). Runs
   * on a copy decimated to ~12 kHz, since every kalimba fundamental sits
   * below 1.5 kHz. Two consecutive attempts must agree; the phase change
   * between them then gives each note's exact frequency.
   */
  private resolvePending() {
    const p = this.pending!;
    const now = this.totalSamples;
    const d = this.decimation;
    const usableStart = p.sample + Math.round(this.opts.attackSkip * this.sampleRate);
    if (now - usableStart < this.windowDec * d) return; // not enough post-attack audio yet
    p.attempts++;

    // Contiguous copy covering [pre-attack window | attack | post-attack window].
    const warm = 128;
    const segStart = p.sample - this.windowDec * d - warm;
    const span = Math.min(now - segStart, this.filled);
    if (this.segment.length < span) this.segment = new Float32Array(span);
    const seg = this.segment.subarray(0, span);
    this.copyRecent(seg, span);
    if (d > 1) {
      lowpassInPlace(seg, this.sampleRate, 0.4 * this.decRate);
      lowpassInPlace(seg, this.sampleRate, 0.4 * this.decRate);
    }
    const decLength = Math.floor(span / d);
    if (this.decimated.length < decLength) this.decimated = new Float32Array(decLength);
    const dec = this.decimated.subarray(0, decLength);
    const firstFull = span - decLength * d; // index in seg of dec[0]
    for (let i = 0, j = firstFull; i < decLength; i++, j += d) dec[i] = seg[j];

    const onsetDec = decLength - Math.round((now - p.sample) / d);
    const postStart = decLength - this.windowDec;
    const preStart = onsetDec - this.windowDec;
    if (preStart < 0 || postStart < onsetDec) return;

    const analyzer = this.analyzer();
    const freqs = analyzer.frequencies;
    const preferred = [...this.expected].map((m) => this.candidateMidis.indexOf(m)).filter((i) => i >= 0);
    const found = findNewNotes(analyzer, dec, preStart, postStart, {
      minRise: Math.SQRT2 * this.gate,
      preferred,
    });

    // Absolute sample (full rate) where the post window starts: phase reference.
    const postAbs = now - span + firstFull + postStart * d;
    const key = found.map((n) => n.index).sort((x, y) => x - y).join(",");
    if (key && key === p.lastKey && p.lastPhases) {
      const dt = (postAbs - p.lastAbs!) / this.sampleRate;
      for (const n of found) {
        const fc = freqs[n.index];
        const prev = p.lastPhases.get(n.index)!;
        const expected = 2 * Math.PI * fc * dt;
        const delta = wrapPhase(n.phase - prev - expected);
        const frequency = dt > 0 ? fc + delta / (2 * Math.PI * dt) : fc;
        this.emit(p, frequency, Math.min(1, n.rise / (n.amplitude || 1)), n.amplitude / Math.SQRT2, this.candidateMidis[n.index]);
      }
      this.pending = null;
      return;
    }
    p.lastKey = key;
    p.lastPhases = new Map(found.map((n) => [n.index, n.phase]));
    p.lastAbs = postAbs;
    if (p.attempts >= 6) this.pending = null; // never settled: a knock, a click, speech...
  }

  private midiFrequency(midi: number): number {
    return this.opts.a4 * Math.pow(2, (midi - 69 + this.opts.tuningOffsetCents / 100) / 12);
  }

  /** The analyzer for the current candidate tines, rebuilt only when they change. */
  private analyzer(): TineAnalyzer {
    const { a4, tuningOffsetCents, minFrequency, maxFrequency, candidates } = this.opts;
    const key = `${minFrequency}|${maxFrequency}|${a4}|${tuningOffsetCents}|${candidates.join(",")}`;
    if (!this.tineAnalyzer || this.analyzerKey !== key) {
      const midis = [...new Set(candidates)].filter((m) => {
        const f = this.midiFrequency(m);
        return f >= minFrequency && f <= maxFrequency;
      });
      midis.sort((x, y) => x - y);
      this.candidateMidis = midis;
      this.tineAnalyzer = new TineAnalyzer(midis.map((m) => this.midiFrequency(m)), this.windowDec, this.decRate);
      this.analyzerKey = key;
    }
    return this.tineAnalyzer;
  }

  private toMidiFloat(frequency: number): number {
    return frequencyToMidiFloat(frequency, this.opts.a4) - this.opts.tuningOffsetCents / 100;
  }

  private emit(p: PendingOnset, frequency: number, confidence: number, level: number, midi: number) {
    const exact = this.toMidiFloat(frequency);
    this.onNote?.({
      time: p.sample / this.sampleRate,
      delay: (this.totalSamples - p.sample) / this.sampleRate,
      frequency,
      midi,
      cents: Math.max(-99, Math.min(99, (exact - midi) * 100)),
      confidence,
      level,
    });
  }
}

/** Second-order Butterworth high-pass, one sample at a time. */
class Biquad {
  private b0: number;
  private b1: number;
  private b2: number;
  private a1: number;
  private a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(sampleRate: number, cutoff: number) {
    const w0 = (2 * Math.PI * cutoff) / sampleRate;
    const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
    const cos = Math.cos(w0);
    const a0 = 1 + alpha;
    this.b0 = (1 + cos) / 2 / a0;
    this.b1 = -(1 + cos) / a0;
    this.b2 = this.b0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function wrapPhase(x: number): number {
  return x - 2 * Math.PI * Math.round(x / (2 * Math.PI));
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
