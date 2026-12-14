/**
 * A small kalimba-like synth and metronome on the Web Audio clock, plus a
 * record of what it played so the practice page can ignore the microphone
 * hearing the app itself (the PRD asks for practice without headphones).
 */
import { midiToFrequency } from "../music/pitch";

export class KalimbaSynth {
  readonly context: AudioContext;
  private master: GainNode;
  private noise: AudioBuffer;
  /** [midi, context time] of recent synth notes. */
  private played: [number, number][] = [];

  constructor(context: AudioContext) {
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(context.destination);
    const len = Math.round(context.sampleRate * 0.03);
    this.noise = context.createBuffer(1, len, context.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }

  set volume(v: number) {
    this.master.gain.value = Math.max(0, Math.min(1, v));
  }

  get now(): number {
    return this.context.currentTime;
  }

  /** A plucked tine: a decaying sine plus a short, bright overtone. */
  pluck(midi: number, when = this.now, gain = 0.5) {
    const f = midiToFrequency(midi);
    const ring = 1.6 * Math.pow(261.6 / f, 0.6);
    this.partial(f, when, gain, ring);
    this.partial(f * 6.27, when, gain * 0.15, 0.05);
    this.played.push([midi, when]);
    if (this.played.length > 64) this.played.splice(0, this.played.length - 64);
  }

  /** Metronome tick: unpitched, so the note tracker treats it as a knock. */
  click(when = this.now, accent = false) {
    const src = this.context.createBufferSource();
    src.buffer = this.noise;
    const g = this.context.createGain();
    g.gain.value = accent ? 0.5 : 0.25;
    const hp = this.context.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = accent ? 3000 : 2000;
    src.connect(hp).connect(g).connect(this.master);
    src.start(when);
  }

  /**
   * True if a detection of `midi` at context time `time` is probably the
   * synth heard through the speakers rather than the player's kalimba.
   */
  isEcho(midi: number, time: number, window = 0.18): boolean {
    return this.played.some(([m, t]) => m === midi && time >= t - 0.02 && time - t < window);
  }

  dispose() {
    this.master.disconnect();
  }

  private partial(f: number, when: number, gain: number, tau: number) {
    const osc = this.context.createOscillator();
    osc.frequency.value = f;
    const g = this.context.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.004);
    g.gain.setTargetAtTime(0, when + 0.004, tau / 3);
    osc.connect(g).connect(this.master);
    osc.start(when);
    osc.stop(when + tau * 2 + 0.05);
  }
}
