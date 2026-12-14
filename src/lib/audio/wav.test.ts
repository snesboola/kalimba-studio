import { describe, expect, it } from "vitest";
import { decodeWav, encodeWav16 } from "./wav";

describe("wav", () => {
  it("round-trips 16-bit mono", () => {
    const samples = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 10) * 0.5);
    const decoded = decodeWav(encodeWav16(samples, 44100));
    expect(decoded.sampleRate).toBe(44100);
    expect(decoded.samples.length).toBe(1000);
    decoded.samples.forEach((v, i) => expect(v).toBeCloseTo(samples[i], 3));
  });

  it("rejects non-WAV data", () => {
    expect(() => decodeWav(new Uint8Array(64))).toThrow(/Not a WAV/);
  });
});
