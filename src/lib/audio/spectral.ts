/**
 * "Which tine was just plucked?"
 *
 * When a new tine is plucked, the tines played before it are usually still
 * ringing, often louder than the new one, so "what pitch is loudest?" gives
 * the wrong answer. Instead we measure every tine's amplitude in a window
 * just *before* the attack and in a window just *after* it. Ringing tines
 * only decay, so the tine whose amplitude *rose* is the one that was played.
 * Several tines rising together is a chord.
 *
 * Neighbouring tines can be a semitone apart (E/F, B/C), closer than a
 * 50 ms window can separate, so each tine's measurement also picks up its
 * neighbours (spectral leakage). Two ringing neighbours then "beat", and one
 * of them can look as if it rose. TineAnalyzer removes that: it knows
 * exactly how much each tine leaks into every other tine's measurement (the
 * leakage matrix L, computed once) and solves L·a = x for the true complex
 * amplitudes a. Unmixed, a ringing tine no longer appears to rise.
 */

interface Complex {
  re: number;
  im: number;
}

export class TineAnalyzer {
  readonly frequencies: number[];
  readonly length: number;
  readonly sampleRate: number;
  private cos: Float64Array[];
  private sin: Float64Array[];
  private inverse: Complex[][];
  private x: Complex[];
  private norm: number;

  constructor(frequencies: number[], length: number, sampleRate: number) {
    this.frequencies = frequencies;
    this.length = length;
    this.sampleRate = sampleRate;
    const hann = new Float64Array(length);
    let sum = 0;
    for (let i = 0; i < length; i++) {
      hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1));
      sum += hann[i];
    }
    this.norm = 2 / sum; // a sinusoid of amplitude A measures |A|
    this.cos = frequencies.map((f) => hann.map((h, i) => h * Math.cos((2 * Math.PI * f * i) / sampleRate)));
    this.sin = frequencies.map((f) => hann.map((h, i) => -h * Math.sin((2 * Math.PI * f * i) / sampleRate)));

    // Leakage matrix: measurement j of a unit complex exponential at f_k.
    const n = frequencies.length;
    const L: Complex[][] = [];
    for (let j = 0; j < n; j++) {
      L.push([]);
      for (let k = 0; k < n; k++) {
        let re = 0;
        let im = 0;
        for (let i = 0; i < length; i++) {
          const ph = (2 * Math.PI * frequencies[k] * i) / sampleRate;
          // e^{i ph} · (cos_j + i sin_j)
          re += Math.cos(ph) * this.cos[j][i] - Math.sin(ph) * this.sin[j][i];
          im += Math.cos(ph) * this.sin[j][i] + Math.sin(ph) * this.cos[j][i];
        }
        L[j].push({ re: (re * this.norm) / 2, im: (im * this.norm) / 2 });
      }
    }
    this.inverse = invert(L);
    this.x = frequencies.map(() => ({ re: 0, im: 0 }));
  }

  /** Unmixed complex amplitude of every tine in buf[start..start+length). */
  measure(buf: Float32Array, start: number): Complex[] {
    const n = this.frequencies.length;
    for (let j = 0; j < n; j++) {
      let re = 0;
      let im = 0;
      const c = this.cos[j];
      const s = this.sin[j];
      for (let i = 0; i < this.length; i++) {
        const v = buf[start + i];
        re += v * c[i];
        im += v * s[i];
      }
      this.x[j] = { re: re * this.norm, im: im * this.norm };
    }
    // x = L·a, so a = L⁻¹·x.
    return this.inverse.map((row) => {
      let re = 0;
      let im = 0;
      for (let k = 0; k < n; k++) {
        re += row[k].re * this.x[k].re - row[k].im * this.x[k].im;
        im += row[k].re * this.x[k].im + row[k].im * this.x[k].re;
      }
      return { re, im };
    });
  }
}

function invert(m: Complex[][]): Complex[][] {
  const n = m.length;
  const a = m.map((row, i) => [...row.map((c) => ({ ...c })), ...Array.from({ length: n }, (_, k) => ({ re: k === i ? 1 : 0, im: 0 }))]);
  const div = (p: Complex, q: Complex): Complex => {
    const d = q.re * q.re + q.im * q.im;
    return { re: (p.re * q.re + p.im * q.im) / d, im: (p.im * q.re - p.re * q.im) / d };
  };
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.hypot(a[r][col].re, a[r][col].im) > Math.hypot(a[pivot][col].re, a[pivot][col].im)) pivot = r;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const p = a[col][col];
    for (let k = 0; k < 2 * n; k++) a[col][k] = div(a[col][k], p);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      for (let k = 0; k < 2 * n; k++) {
        const t = a[col][k];
        a[r][k] = { re: a[r][k].re - (f.re * t.re - f.im * t.im), im: a[r][k].im - (f.re * t.im + f.im * t.re) };
      }
    }
  }
  return a.map((row) => row.slice(n));
}

export interface NewNote {
  /** Index into the analyzer's frequencies. */
  index: number;
  /** Amplitude after the attack minus amplitude before. */
  rise: number;
  /** Amplitude after the attack. */
  amplitude: number;
  /** Complex amplitude after the attack, for phase-based tuning. */
  phase: number;
}

export interface FindNewNotesOptions {
  /** Ignore amplitude rises smaller than this. */
  minRise: number;
  /** A second note joins a chord if its rise is at least this share of the biggest. */
  chordRatio?: number;
  /** Indices of notes the caller expects next (e.g. the song's next notes). */
  preferred?: number[];
  /** An expected note counts as played if it rose at least this share of the biggest rise. */
  preferredRatio?: number;
}

/**
 * Tines whose amplitude rose between buf[preStart..] and buf[postStart..],
 * strongest first. Overtones of a stronger new note (2x, 3x, 4x) are dropped
 * unless they rose nearly as much themselves.
 */
export function findNewNotes(
  analyzer: TineAnalyzer,
  buf: Float32Array,
  preStart: number,
  postStart: number,
  { minRise, chordRatio = 0.4, preferred = [], preferredRatio = 0.5 }: FindNewNotesOptions,
): NewNote[] {
  const before = analyzer.measure(buf, preStart);
  const after = analyzer.measure(buf, postStart);
  const scored: NewNote[] = after.map((a, index) => {
    const amp = Math.hypot(a.re, a.im);
    return {
      index,
      amplitude: amp,
      rise: amp - Math.hypot(before[index].re, before[index].im),
      phase: Math.atan2(a.im, a.re),
    };
  });
  scored.sort((a, b) => b.rise - a.rise);
  const best = scored[0]?.rise ?? 0;
  if (best < minRise) return [];

  const promoted = scored.filter((c) => preferred.includes(c.index) && c.rise >= best * preferredRatio && c.rise >= minRise);
  const picked: NewNote[] = promoted.length ? [...promoted] : [scored[0]];
  const f = analyzer.frequencies;
  for (const c of scored) {
    if (picked.includes(c)) continue;
    if (c.rise < best * chordRatio || c.rise < minRise) continue;
    const isOvertone = picked.some((p) => {
      const ratio = f[c.index] / f[p.index];
      const nearest = Math.round(ratio);
      return nearest >= 2 && Math.abs(1200 * Math.log2(ratio / nearest)) < 40 && c.rise < p.rise * 0.7;
    });
    if (!isOvertone) picked.push(c);
  }
  return picked;
}
