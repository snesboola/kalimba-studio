/**
 * Run the app's note detection over a recording, offline.
 *
 *   npm run analyze -- my-kalimba.wav
 *   npm run analyze -- my-kalimba.wav --expect "1 2 3 1 | 1 2 3 1"
 *
 * Use it to check detection against a real kalimba: record yourself playing
 * (phone voice memo exported as WAV works; any sample rate, mono or stereo),
 * then compare what was heard with what you played. With --expect, the
 * detected notes are aligned against the tab and an accuracy is printed.
 * Other formats can be converted first: ffmpeg -i take.m4a take.wav
 */
import { readFileSync } from "node:fs";
import { NoteTracker } from "../src/lib/audio/noteTracker";
import { decodeWav } from "../src/lib/audio/wav";
import { KALIMBA_17_C, numberNotation } from "../src/lib/music/kalimba";
import { noteName } from "../src/lib/music/pitch";
import { parseTab } from "../src/lib/music/tabs";
import { alignSequences } from "./align";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const expectIdx = args.indexOf("--expect");
const expectText = expectIdx >= 0 ? args[expectIdx + 1] : undefined;
if (!file) {
  console.error('Usage: npm run analyze -- <file.wav> [--expect "1 2 3"]');
  process.exit(1);
}

const wav = decodeWav(new Uint8Array(readFileSync(file)));
const tracker = new NoteTracker({ sampleRate: wav.sampleRate, candidates: KALIMBA_17_C.tines.map((t) => t.midi) });
const heard: { time: number; midi: number; cents: number }[] = [];
tracker.onNote = (d) => heard.push({ time: d.time, midi: d.midi, cents: d.cents });

const started = performance.now();
for (let i = 0; i < wav.samples.length; i += 128) tracker.push(wav.samples.subarray(i, i + 128));
const elapsed = (performance.now() - started) / 1000;
const duration = wav.samples.length / wav.sampleRate;

console.log(`${file}: ${duration.toFixed(1)} s at ${wav.sampleRate} Hz, analysed in ${elapsed.toFixed(2)} s (${(duration / elapsed).toFixed(0)}x real time)\n`);
for (const h of heard) {
  const c = Math.round(h.cents);
  console.log(`${h.time.toFixed(3).padStart(8)} s  ${noteName(h.midi).padEnd(4)} ${numberNotation(h.midi).padEnd(4)} ${c >= 0 ? "+" : ""}${c} cents`);
}
console.log(`\n${heard.length} notes heard.`);

if (expectText) {
  const expected = parseTab(expectText, { layout: KALIMBA_17_C }).notes.map((n) => n.midi);
  const { matches, substitutions, missing, extra } = alignSequences(expected, heard.map((h) => h.midi));
  console.log(`Expected ${expected.length}: ${matches} matched, ${substitutions} wrong, ${missing} missed, ${extra} extra.`);
  console.log(`Accuracy: ${((100 * matches) / Math.max(1, expected.length)).toFixed(1)}%`);
}
