/**
 * Browser microphone input: getUserMedia -> AudioWorklet -> NoteTracker.
 * The only file in the audio engine that touches browser APIs.
 */
import { NoteTracker, type TrackerOptions } from "./noteTracker";
import type { NoteDetection, PitchReading } from "./types";
import { withBase } from "@/lib/basePath";

export class MicError extends Error {
  constructor(
    readonly kind: "unsupported" | "denied" | "no-device" | "busy" | "insecure" | "unknown",
    message: string,
  ) {
    super(message);
  }
}

export interface MicOptions extends Omit<TrackerOptions, "sampleRate"> {
  /** Let the browser cancel echo of the app's own sound. Costs some accuracy, so off unless the melody plays aloud. */
  echoCancellation?: boolean;
  onNote?: (d: NoteDetection) => void;
  onReading?: (r: PitchReading) => void;
  /** Raw RMS of each batch, for level meters and calibration. */
  onLevel?: (rms: number) => void;
}

export class MicInput {
  readonly context: AudioContext;
  readonly tracker: NoteTracker;
  private stream: MediaStream;
  private node: AudioWorkletNode;
  private source: MediaStreamAudioSourceNode;
  private sink: GainNode;
  private onLevel?: (rms: number) => void;
  /** AudioContext time minus tracker time, refreshed with every batch. */
  private clockOffset = 0;

  private constructor(context: AudioContext, stream: MediaStream, node: AudioWorkletNode, source: MediaStreamAudioSourceNode, sink: GainNode, tracker: NoteTracker, onLevel?: (rms: number) => void) {
    this.context = context;
    this.stream = stream;
    this.node = node;
    this.source = source;
    this.sink = sink;
    this.tracker = tracker;
    this.onLevel = onLevel;
    node.port.onmessage = (e: MessageEvent<{ samples: Float32Array; time: number }>) => {
      const s = e.data.samples;
      if (this.onLevel) {
        let sum = 0;
        for (let i = 0; i < s.length; i++) sum += s[i] * s[i];
        this.onLevel(Math.sqrt(sum / s.length));
      }
      this.tracker.push(s);
      this.clockOffset = e.data.time + 128 / this.context.sampleRate - this.tracker.currentTime;
    };
  }

  static async open(options: MicOptions = {}, context?: AudioContext): Promise<MicInput> {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      if (typeof window !== "undefined" && !window.isSecureContext) throw new MicError("insecure", "The microphone only works on a secure (https) page.");
      throw new MicError("unsupported", "This browser can't use the microphone. Try a recent Chrome, Edge, Firefox or Safari.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: options.echoCancellation ?? false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
    } catch (err) {
      throw toMicError(err);
    }
    const ctx = context ?? new AudioContext({ latencyHint: "interactive" });
    if (!ctx.audioWorklet) {
      stream.getTracks().forEach((t) => t.stop());
      throw new MicError("unsupported", "This browser can't process audio in the background. Try a recent Chrome, Edge, Firefox or Safari.");
    }
    if (ctx.state === "suspended") await ctx.resume();
    await ctx.audioWorklet.addModule(withBase("/worklets/frame-tap.js"));
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, "frame-tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { batch: 512 } });
    // The worklet has to be pulled by the graph to run; a silent sink does that.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    source.connect(node).connect(sink).connect(ctx.destination);

    const { onNote, onReading, onLevel, echoCancellation, ...trackerOptions } = options;
    void echoCancellation;
    const tracker = new NoteTracker({ ...trackerOptions, sampleRate: ctx.sampleRate });
    tracker.onNote = onNote;
    tracker.onReading = onReading;
    return new MicInput(ctx, stream, node, source, sink, tracker, onLevel);
  }

  /** Converts a detection time (tracker clock) to AudioContext time. */
  toContextTime(trackerTime: number): number {
    return trackerTime + this.clockOffset;
  }

  setOnLevel(cb?: (rms: number) => void) {
    this.onLevel = cb;
  }

  /** Stops the microphone. Leaves the AudioContext open if it was passed in. */
  close(closeContext = false) {
    this.node.port.onmessage = null;
    this.source.disconnect();
    this.node.disconnect();
    this.sink.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    if (closeContext) void this.context.close();
  }
}

function toMicError(err: unknown): MicError {
  const name = err instanceof DOMException ? err.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return new MicError("denied", "Microphone access is blocked. Allow it in your browser's site settings, then try again.");
    case "NotFoundError":
    case "OverconstrainedError":
      return new MicError("no-device", "No microphone was found. Plug one in or check your system settings.");
    case "NotReadableError":
    case "AbortError":
      return new MicError("busy", "Another app is using the microphone. Close it and try again.");
    default:
      return new MicError("unknown", err instanceof Error ? err.message : "The microphone couldn't start.");
  }
}
