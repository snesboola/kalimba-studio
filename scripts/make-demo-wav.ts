/**
 * Write a synthetic kalimba-like recording for trying out analyze-wav.
 *   npm run demo-wav -- out.wav
 * This is a test signal, not a real instrument. Real recordings are what
 * prove detection works.
 */
import { writeFileSync } from "node:fs";
import { encodeWav16 } from "../src/lib/audio/wav";
import { renderSignal } from "../src/test/signals";

const out = process.argv[2] ?? "demo.wav";
const melody = [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60];
const sig = renderSignal({ sampleRate: 44100, duration: 8, plucks: melody.map((midi, i) => ({ midi, at: 0.3 + i * 0.5 })), noise: 0.003 });
writeFileSync(out, encodeWav16(sig, 44100));
console.log(`Wrote ${out}`);
