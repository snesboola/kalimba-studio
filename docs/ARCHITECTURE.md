# Kalimba Studio: architecture and risk review

This document is the "before implementation" review asked for in section 12 of the PRD. It
explains how the app is split up, the shared music format every feature writes into, the
technical risks (mostly around listening to a real kalimba through a browser microphone) and
the milestones the build follows.

## 1. Guiding decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Platform | Responsive Next.js web app, installable as a PWA | PRD: phone and computer, no app store. |
| Rendering of the practice view | HTML Canvas 2D, driven by `requestAnimationFrame` | Dozens of moving notes at 60 fps without React re-rendering every frame. |
| Audio input | `getUserMedia` → `AudioWorkletNode` (frame tap) → pitch/onset analysis | The worklet runs on the audio thread, so frames are never dropped while the UI animates. |
| Pitch detection | Two detectors. The tuner uses YIN with a low-pass refinement pass. Practice uses an onset detector plus a "which tine got louder" analysis over the instrument's own tines | A single "what is the pitch?" answer is wrong whenever older notes are still ringing, which on a kalimba is almost always. See §6. |
| Song timing | Note times stored in **beats**, tempo stored once per song | Slowing a song to 50/75/90% changes only the beat→seconds factor, so pitch never changes. |
| Storage (phases 1–2) | Browser `localStorage` behind a `SongRepository` interface | No account is needed to practise. Supabase replaces the implementation in phase 5 without touching the UI. |
| Testing | Vitest unit tests on the pure engines, plus an offline analyser that runs the real detector over WAV recordings | The PRD forbids claiming recognition works from a simulated mic. The same code that runs in the browser is run over recorded audio. |

## 2. Module layout

```
src/lib/
  music/      pitch maths, kalimba layouts, the Song/NoteEvent format, tab parser/formatter
  audio/      YIN detector, onset detector, NoteTracker, mic capture, synth, calibration
  practice/   PracticeSession state machine (guided + free-flow), feedback text, summary stats
  storage/    SongRepository + SettingsStore (localStorage today, Supabase later)
src/components/  canvas renderer, transport controls, tuner meter, navigation
src/app/         routes: home, library, import, practice, tuner, settings, calibrate
public/worklets/ frame-tap.js (AudioWorkletProcessor, plain JS by necessity)
scripts/         analyze-wav.ts: run the app's detection over a WAV recording and score it
```

The **audio recognition engine** (`lib/audio`) and the **visual practice engine**
(`lib/practice` + the canvas component) never import each other. They meet in one place, the
practice page, through a single event type:

```ts
interface NoteDetection {
  time: number;        // seconds on the audio clock
  frequency: number;   // Hz, fundamental from YIN
  midi: number;        // nearest equal-tempered note
  cents: number;       // deviation from that note (after calibration offset)
  confidence: number;  // 0..1, from YIN's aperiodicity
  level: number;       // RMS of the attack, for echo and noise gating
}
```

That means the practice engine can be driven by a microphone, a MIDI keyboard later, or a
test script, and the audio engine can feed the tuner, the calibrator and the practice view
without knowing about any of them.

## 3. Common music format

Every import path (manual tabs today, OMR and Pinterest later) produces the same `Song`:

```ts
interface Song {
  id: string;
  title: string;
  artist?: string;
  bpm: number;            // quarter-note beats per minute
  beatsPerBar: number;
  key?: string;           // e.g. "C major"
  difficulty?: "beginner" | "intermediate" | "advanced";
  source: { kind: "manual" | "seed" | "omr" | "pinterest"; url?: string; fileUrl?: string };
  layoutId: string;       // which kalimba the song was arranged for
  notes: NoteEvent[];
  tabText?: string;       // the editable text the user typed, if any
  createdAt: string;
  favourite?: boolean;
}

interface NoteEvent {
  id: string;
  midi: number;           // pitch + octave in one number (C4 = 60)
  startBeat: number;
  durationBeats: number;
  velocity?: number;      // 0..1 when the source has it
  chord?: boolean;        // true when it shares its start with another note
  tine?: number;          // index into the layout's tines; undefined when unplayable
  playability: "ok" | "octave-shifted" | "unplayable";
  originalMidi?: number;  // set when the converter moved the note
}
```

Pitch name and octave are derived from `midi`, so they can never disagree. `playability` and
`originalMidi` exist so that converters can never silently drop or move a note (PRD feature B):
the UI lists every flagged note.

## 4. The 17-key layout

Standard 17-key C major, C4 to E6, centre tine lowest, alternating outwards:

```
D6 B5 G5 E5 C5 A4 F4 D4 [C4] E4 G4 B4 D5 F5 A5 C6 E6
```

Numbered notation follows the usual kalimba convention: 1 to 7 are C to B, with one dot (`°`)
per octave above C4. Layouts are data (`lib/music/kalimba.ts`), so other key counts and custom
tunings are new entries, not new code.

## 5. Practice engine

`PracticeSession` is a pure state machine with no browser APIs. It owns the song clock (in
beats), the state of every note (`upcoming → active → hit | wrong | missed`) and the running
stats. The page calls `tick(dtSeconds)` from the animation loop and `onDetection(d)` from the
audio engine.

* **Guided mode.** The clock runs until it reaches the next chord group, then stops there.
  A group completes only when every note in it has been matched by a *new attack* (onset) of
  the right pitch. Wrong notes produce feedback and the clock keeps waiting.
* **Free-flow mode.** The clock never stops. A detection matches the nearest unplayed note of
  the same pitch inside a ±hit window; unmatched detections count as wrong; notes that leave
  the window unplayed become missed. A summary is produced at the end.
* **Speed, loops, sections.** Speed scales beats-per-second only. A loop range rewinds the
  clock and resets the notes inside the range.

## 6. Technical risks and how they are handled

| Risk | Mitigation in this build | What still needs real-world testing |
| --- | --- | --- |
| **Harmonics mistaken for the note.** A tine's second mode sits ≈6.3× above the fundamental (not a harmonic) and is loud at the attack. | Practice detection only scores the instrument's own tine frequencies, all below 1.5 kHz, so the overtone is never a candidate. The tuner's YIN is limited to the same band and re-runs on a copy low-passed at 2× the first estimate, because the inharmonic overtone otherwise pulls YIN up to 70 cents sharp (there is a test showing exactly this). | Very bright or buzzy tines on cheap instruments. |
| **Previous notes still ringing.** A tine rings for seconds, so the loudest pitch is often an old note. | (1) A note is only reported after an **onset**, measured as a jump in energy above 1.8 kHz, where a fresh pluck's click and overtone live and ringing fundamentals don't, so beating between ringing tines doesn't trigger it. (2) The onset is then resolved by comparing each tine's amplitude 35 ms before vs 35 ms after the attack; the tine that *rose* is the new note. (3) Neighbouring tines a semitone apart leak into each other's measurements and make ringing notes appear to rise, so the measurements are unmixed with the exact leakage matrix of the window (`TineAnalyzer`). (4) The phase change between two consecutive measurements gives each note's exact frequency for the "slightly flat" feedback. | Very soft plucks over a loud ringing chord on a real instrument. |
| **Score-informed listening.** | The practice engine tells the tracker which notes it expects next; an expected tine that clearly rose wins over a slightly stronger neighbour, the way a teacher listening for one note would hear it. Wrong notes are still reported. | — |
| **Background noise and clicks.** | Noise-floor gate from calibration, YIN confidence threshold, and pitch must stay stable for a few frames after the onset before a note is reported. Clicks and speech fail the periodicity check. | Noisy rooms, TV in the background. |
| **The app hearing its own playback** (no headphones). | Pitched playback is off by default while listening (metronome clicks are not periodic, so YIN ignores them). When the user turns on melody playback the mic is opened with browser echo cancellation, and a playback gate rejects detections that match a note the app itself just played. | Phone speakers at full volume. |
| **Imperfect kalimba tuning.** | Configurable tolerance (default ±40 cents) plus a global tuning offset measured during calibration. | — |
| **Latency.** | Analysis every ≈10 ms; a note is reported ≈50–60 ms after the pluck and carries its true onset time, so free-flow scoring back-dates it. Free-flow hit window defaults to ±250 ms. The analysis runs at ~200× real time on a laptop core. | Low-end phones; Bluetooth headphones add output latency (affects free-flow sync, not detection). |
| **Browser limits.** | Mic requires HTTPS and a user gesture; the app explains denied/unsupported states and never starts the mic on page load. Raw-audio constraints (`echoCancellation`, `noiseSuppression`, `autoGainControl` off) because those filters smear tonal attacks. | iOS Safari's audio session quirks. |
| **OMR quality (phase 3).** | Out of scope for the MVP. Planned as a server-side job (Audiveris → MusicXML → `NoteEvent[]`) because OMR engines are Java/native. | — |
| **Pinterest access (phase 4).** | Out of scope for the MVP. Only the official API/oEmbed or user-supplied files, never scraping. | — |

## 7. Milestones

1. **M1 music core**: pitch maths, 17-key layout, tab parser/formatter, unit tests.
2. **M2 audio engine**: YIN, onset detector, NoteTracker, offline WAV analyser, tests with
   synthetic kalimba audio. Recorded kalimba audio is still to come (see "Status" below).
3. **M3 practice engine**: `PracticeSession` guided and free-flow, stats and feedback, tests.
4. **M4 UI**: app shell, kalimba canvas with falling notes, practice page, manual tab import,
   local library with seed songs, settings, mic permission and calibration flow.
5. **M5 tuner** (PRD phase 2).
6. **M6 PWA**: manifest, icons, offline shell.

Phases 3–5 of the PRD (OMR, Pinterest, Supabase-backed library and progress) follow once the
practice loop has been tried on a real kalimba.

## Status

M1–M6 are built. Everything below the browser is covered by unit tests, including an
end-to-end test that streams synthetic kalimba audio through `NoteTracker` into a
`PracticeSession` (`src/lib/practice/pipeline.test.ts`).

What has **not** been verified yet:

- **A real kalimba through a real microphone.** The detection tests use synthesised tines
  (a decaying fundamental, the clamped-bar overtone at ~6.27×, a pluck click, room noise).
  That is a good model, not proof. To check it, record a song on your kalimba as a WAV and run
  `npm run analyze -- recording.wav --expect "1 1 5 5 6 6 5"`, then practise in the app after
  calibrating in Settings. Whatever is learned there should feed back into the tests as
  recorded fixtures.
- **The screens in a browser.** Pages build and serve, but the canvas, microphone flow and
  tuner have not been driven in a real browser in this environment.
