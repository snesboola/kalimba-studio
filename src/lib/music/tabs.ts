/**
 * Plain-text kalimba tab format used for manual entry and editing.
 *
 *   1 2 3 1 | 1 2 3 1 | 3 4 5 - |
 *
 * - Numbers 1–7 are scale degrees of C major (1 = C4). Add ° (or ' * ^) per
 *   octave up and , per octave down: 1° is C5, 3°° is E6, 5, is G3.
 *   A leading # or b raises or lowers by a semitone.
 * - Letter names work too: C4, E5, F#4, Bb4. A bare letter means octave 4.
 * - Every note or rest lasts one beat. Each trailing _ halves it (1_ is an
 *   eighth note, 1__ a sixteenth). A standalone - adds a beat to the note
 *   before it, and -_ adds half a beat (so "3 -_ 2_" is a dotted rhythm).
 *   0 is a rest.
 * - Notes in brackets sound together: (1 3 5) or [1 3 5], or (135).
 * - | bar lines and line breaks are only for readability. // starts a comment.
 */
import type { KalimbaLayout, NoteEvent, Playability } from "./types";
import { noteName, parseNoteName } from "./pitch";
import { numberNotation, octaveShiftFor, tineIndexFor } from "./kalimba";

const DEGREE_TO_SEMITONE = [0, 2, 4, 5, 7, 9, 11];
const UP_MARKS = new Set(["°", "'", "*", "^", "̇", "º"]);
const DOWN_MARKS = new Set([",", "̣"]);

export interface TabIssue {
  token: string;
  /** Index of the token's first character in the source text. */
  index: number;
  message: string;
  severity: "error" | "warning";
}

export interface ParseOptions {
  layout: KalimbaLayout;
  /** MIDI note that "1" stands for. Default C4. */
  tonicMidi?: number;
  /** Move out-of-range notes by octaves onto the instrument when possible. */
  autoOctaveShift?: boolean;
}

export interface ParseResult {
  notes: NoteEvent[];
  issues: TabIssue[];
  totalBeats: number;
}

interface RawToken {
  text: string;
  index: number;
}

function tokenize(source: string): RawToken[] {
  const tokens: RawToken[] = [];
  const withoutComments = source.replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
  const re = /[([][^)\]]*[)\]][_]*|[^\s|]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(withoutComments))) tokens.push({ text: m[0], index: m.index });
  return tokens;
}

/** Parse one numbered note like "#4°°" or one letter note like "F#5". */
export function parseSingleNote(text: string, tonicMidi = 60): number | undefined {
  const letter = parseNoteName(text);
  if (letter !== undefined) return letter;
  const m = /^([#b]?)([1-7])(.*)$/u.exec(text.normalize("NFD"));
  if (!m) return undefined;
  let octave = 0;
  for (const ch of m[3]) {
    if (UP_MARKS.has(ch)) octave += 1;
    else if (DOWN_MARKS.has(ch)) octave -= 1;
    else return undefined;
  }
  const accidental = m[1] === "#" ? 1 : m[1] === "b" ? -1 : 0;
  return tonicMidi + DEGREE_TO_SEMITONE[Number(m[2]) - 1] + 12 * octave + accidental;
}

/** Split chord contents: "(1 3 5)" or compact "(135)" / "(1°3°5)". */
function splitChord(inner: string): string[] {
  const spaced = inner.trim().split(/[\s,]+/).filter(Boolean);
  if (spaced.length > 1) return spaced;
  const compact = inner.trim().normalize("NFD");
  const parts = compact.match(/[#b]?[1-7](?:[°'*^̇º]|̣)*/gu);
  if (parts && parts.join("") === compact) return parts;
  return spaced;
}

function durationFromSuffix(token: string): { core: string; beats: number } {
  const m = /^(.*?)(_*)$/.exec(token)!;
  return { core: m[1], beats: Math.pow(0.5, m[2].length) };
}

export function parseTab(source: string, options: ParseOptions): ParseResult {
  const { layout, tonicMidi = 60, autoOctaveShift = true } = options;
  const notes: NoteEvent[] = [];
  const issues: TabIssue[] = [];
  let beat = 0;
  let lastGroup: NoteEvent[] = [];
  let idCounter = 0;

  const place = (writtenMidi: number, startBeat: number, durationBeats: number, token: RawToken): NoteEvent => {
    let midi = writtenMidi;
    let playability: Playability = "ok";
    let originalMidi: number | undefined;
    let tine = tineIndexFor(layout, midi);
    if (tine === undefined) {
      const shifted = autoOctaveShift ? octaveShiftFor(layout, midi) : undefined;
      if (shifted !== undefined) {
        originalMidi = midi;
        midi = shifted;
        tine = tineIndexFor(layout, midi);
        playability = "octave-shifted";
        issues.push({
          token: token.text,
          index: token.index,
          severity: "warning",
          message: `${noteName(writtenMidi)} isn't on this kalimba, so it was moved to ${noteName(midi)} (${numberNotation(midi, tonicMidi)}).`,
        });
      } else {
        playability = "unplayable";
        issues.push({
          token: token.text,
          index: token.index,
          severity: "warning",
          message: `${noteName(writtenMidi)} can't be played on this kalimba. It's kept in the song but marked unplayable.`,
        });
      }
    }
    return {
      id: `n${idCounter++}`,
      midi,
      startBeat,
      durationBeats,
      tine,
      playability,
      ...(originalMidi !== undefined ? { originalMidi } : {}),
    };
  };

  for (const token of tokenize(source)) {
    const hold = /^-(_*)$/.exec(token.text);
    if (hold) {
      if (lastGroup.length === 0) {
        issues.push({ token: token.text, index: token.index, severity: "error", message: "A - needs a note before it to hold." });
        continue;
      }
      const extra = Math.pow(0.5, hold[1].length);
      for (const n of lastGroup) n.durationBeats += extra;
      beat += extra;
      continue;
    }

    const { core, beats } = durationFromSuffix(token.text);
    const chordMatch = /^[([](.*)[)\]]$/.exec(core);

    if (core === "0") {
      beat += beats;
      lastGroup = [];
      continue;
    }

    const parts = chordMatch ? splitChord(chordMatch[1]) : [core];
    const group: NoteEvent[] = [];
    let bad = false;
    for (const part of parts) {
      const midi = parseSingleNote(part, tonicMidi);
      if (midi === undefined) {
        issues.push({ token: token.text, index: token.index, severity: "error", message: `"${part}" isn't a note I recognise.` });
        bad = true;
        continue;
      }
      group.push(place(midi, beat, beats, token));
    }
    if (group.length === 0) {
      if (!bad) issues.push({ token: token.text, index: token.index, severity: "error", message: "Empty chord." });
      continue;
    }
    if (group.length > 1) for (const n of group) n.chord = true;
    notes.push(...group);
    lastGroup = group;
    beat += beats;
  }

  return { notes, issues, totalBeats: beat };
}

/** Turn notes back into tab text, so songs from any source can be edited by hand. */
export function formatTab(notes: NoteEvent[], beatsPerBar = 4, tonicMidi = 60): string {
  const byStart = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    const list = byStart.get(n.startBeat) ?? [];
    list.push(n);
    byStart.set(n.startBeat, list);
  }
  const starts = [...byStart.keys()].sort((a, b) => a - b);
  const out: string[] = [];
  let beat = 0;
  let barStart = 0;

  const maybeBar = () => {
    while (beat - barStart >= beatsPerBar - 1e-9) {
      out.push("|");
      barStart += beatsPerBar;
    }
  };

  const suffixFor = (beats: number): { suffix: string; holds: number } => {
    if (beats >= 1) return { suffix: "", holds: Math.round(beats) - 1 };
    const halvings = Math.round(-Math.log2(beats));
    return { suffix: "_".repeat(Math.max(0, halvings)), holds: 0 };
  };

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    while (start - beat >= 1 - 1e-9) {
      out.push("0");
      beat += 1;
      maybeBar();
    }
    if (start - beat > 1e-9) {
      const gap = start - beat;
      out.push(`0${"_".repeat(Math.round(-Math.log2(gap)))}`);
      beat = start;
      maybeBar();
    }
    const group = byStart.get(start)!;
    const next = starts[i + 1];
    const written = Math.min(...group.map((n) => n.durationBeats));
    const span = next !== undefined ? Math.min(written, next - start) : written;
    const { suffix, holds } = suffixFor(span);
    const label = (n: NoteEvent) => numberNotation(n.originalMidi ?? n.midi, tonicMidi);
    out.push(group.length > 1 ? `(${group.map(label).join(" ")})${suffix}` : `${label(group[0])}${suffix}`);
    beat = start + (span >= 1 ? 1 : span);
    maybeBar();
    for (let h = 0; h < holds; h++) {
      out.push("-");
      beat += 1;
      maybeBar();
    }
  }
  return out.join(" ").replace(/ \|$/, " |").trim();
}
