"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KalimbaCanvas, type CanvasFrame } from "@/components/KalimbaCanvas";
import { SongList } from "@/components/SongList";
import { Toggle } from "@/components/Toggle";
import { useAudio } from "@/lib/hooks/useAudio";
import { getLayout } from "@/lib/music/kalimba";
import { noteName } from "@/lib/music/pitch";
import type { Song } from "@/lib/music/types";
import type { Feedback } from "@/lib/practice/feedback";
import { PracticeSession, type PerformanceSummary, type PracticeMode, type SessionStatus } from "@/lib/practice/session";
import { updateSettings, useSettings } from "@/lib/storage/settings";
import { recordPractice, useSong } from "@/lib/storage/songs";

const SPEEDS = [0.5, 0.75, 0.9, 1];

export function PracticeView() {
  const params = useSearchParams();
  const id = params.get("song");
  const song = useSong(id);
  if (!id || !song) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Pick a song to practise</h1>
        {id && <p className="text-bad">That song isn&apos;t in your library any more.</p>}
        <SongList compact />
      </div>
    );
  }
  return <Practice key={song.id} song={song} />;
}

interface Ui {
  status: SessionStatus;
  feedback: (Feedback & { at: number }) | null;
  loops: number;
  progress: number;
}

function Practice({ song }: { song: Song }) {
  const router = useRouter();
  const settings = useSettings();
  const layout = getLayout(song.layoutId);
  const { ensureAudio, startMic, stopMic, micStatus, micError, micRef, synthRef } = useAudio();

  const [mode, setMode] = useState<PracticeMode>(settings.defaultMode);
  const [speed, setSpeed] = useState(1);
  const [loopOn, setLoopOn] = useState(false);
  const [loopBars, setLoopBars] = useState<[number, number]>([1, 2]);
  const [summary, setSummary] = useState<PerformanceSummary | null>(null);
  const [ui, setUi] = useState<Ui>({ status: "ready", feedback: null, loops: 0, progress: 0 });

  const totalBars = Math.max(1, Math.ceil(Math.max(...song.notes.map((n) => n.startBeat + n.durationBeats), 1) / song.beatsPerBar));
  const loop = useMemo(
    () => (loopOn ? { startBeat: (loopBars[0] - 1) * song.beatsPerBar, endBeat: loopBars[1] * song.beatsPerBar } : null),
    [loopOn, loopBars, song.beatsPerBar],
  );

  const createSession = (m: PracticeMode) =>
    new PracticeSession(song, {
      mode: m,
      speed,
      loop,
      toleranceCents: settings.toleranceCents,
      leadInBeats: m === "free" ? song.beatsPerBar : 2,
    });
  const [session, setSession] = useState(() => createSession(mode));
  const changeMode = (m: PracticeMode) => {
    setMode(m);
    setSession(createSession(m));
    setSummary(null);
  };
  const changeSpeed = (v: number) => {
    setSpeed(v);
    session.setSpeed(v);
  };
  useEffect(() => session.setLoop(loop), [session, loop]);
  useEffect(() => session.setTolerance(settings.toleranceCents), [session, settings.toleranceCents]);
  useEffect(() => {
    if (synthRef.current) synthRef.current.volume = settings.volume;
  }, [settings.volume, synthRef]);

  // Things the frame loop needs without re-subscribing.
  const live = useRef({ lastTime: 0, heard: null as null | { midi: number; at: number; correct: boolean }, recorded: false, settings });
  useEffect(() => {
    live.current.settings = settings;
  }, [settings]);

  const handlePlayed = useCallback(
    (midi: number, cents: number, delay: number) => {
      const fb = session.onDetection({ midi, cents, delay });
      live.current.heard = { midi, at: performance.now(), correct: !!fb && (fb.kind === "correct" || fb.kind === "partial") };
    },
    [session],
  );

  const listen = useCallback(async () => {
    const s = live.current.settings;
    const mic = await startMic({
      noiseFloor: s.noiseFloor ?? undefined,
      gateMultiplier: s.gateMultiplier,
      tuningOffsetCents: s.tuningOffsetCents,
      candidates: layout.tines.map((t) => t.midi),
      echoCancellation: s.playMelody,
      onNote: (d) => {
        const synth = synthRef.current;
        if (synth && micRef.current && synth.isEcho(d.midi, micRef.current.toContextTime(d.time))) return;
        handlePlayed(d.midi, d.cents, d.delay);
      },
    });
    if (mic) mic.tracker.setExpected(session.expectedMidis());
  }, [startMic, layout, synthRef, micRef, handlePlayed, session]);

  const tap = useCallback(
    (midi: number) => {
      ensureAudio().pluck(midi);
      handlePlayed(midi, 0, 0);
    },
    [ensureAudio, handlePlayed],
  );

  const play = useCallback(() => {
    ensureAudio();
    setSummary(null);
    live.current.recorded = false;
    live.current.lastTime = performance.now();
    session.play();
  }, [ensureAudio, session]);

  const pause = useCallback(() => session.pause(), [session]);

  const restart = useCallback(() => {
    session.restart();
    setSummary(null);
  }, [session]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement)?.closest("input,select,textarea,button")) return;
      e.preventDefault();
      if (session.status === "playing" || session.status === "waiting") pause();
      else play();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [play, pause, session]);

  const getFrame = useCallback((): CanvasFrame => {
    const s = session;
    const now = performance.now();
    const dt = live.current.lastTime ? Math.min(0.1, (now - live.current.lastTime) / 1000) : 0;
    live.current.lastTime = now;
    const before = s.beat;
    s.tick(dt);

    // Metronome and melody, scheduled as the clock crosses beats and notes.
    const synth = synthRef.current;
    const set = live.current.settings;
    if (synth && s.status === "playing" && s.beat > before) {
      const from = before;
      const to = s.beat;
      const countIn = s.beat < (s.loop?.startBeat ?? s.groups[0]?.startBeat ?? 0);
      if (set.metronome || countIn) {
        for (let b = Math.ceil(from); b <= to; b++) if (b > from) synth.click(synth.now, ((b % s.song.beatsPerBar) + s.song.beatsPerBar) % s.song.beatsPerBar === 0);
      }
      if (set.playMelody) {
        for (const n of s.notes) if (n.note.startBeat > from && n.note.startBeat <= to) synth.pluck(n.note.midi, synth.now, 0.35);
      }
    }
    micRef.current?.tracker.setExpected(s.expectedMidis());

    const heard = live.current.heard;
    const age = heard ? (now - heard.at) / 1000 : 1;
    if (s.status === "finished" && !live.current.recorded) {
      live.current.recorded = true;
      const sum = s.summary();
      recordPractice(s.song.id, sum);
      setSummary(sum);
    }
    if (s.status !== ui.status || s.lastFeedback?.at !== ui.feedback?.at || s.loopsCompleted !== ui.loops || Math.abs(progressOf(s) - ui.progress) > 0.01) {
      setUi({ status: s.status, feedback: s.lastFeedback, loops: s.loopsCompleted, progress: progressOf(s) });
    }

    return {
      beat: s.beat,
      beatsPerBar: s.song.beatsPerBar,
      loop: s.loop,
      targets: s.status === "waiting" || s.mode === "free" ? s.expectedMidis() : [],
      heard: heard && age < 0.35 ? { midi: heard.midi, strength: 0.18 * (1 - age / 0.35), correct: heard.correct } : undefined,
      notes: s.notes.map((n) => ({ note: n.note, state: n.state, wrong: n.wrongUntil !== undefined && n.wrongUntil > s.elapsed })),
    };
  }, [synthRef, micRef, ui, session]);

  const running = ui.status === "playing" || ui.status === "waiting";
  const unplayable = song.notes.filter((n) => n.playability === "unplayable").length;

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{song.title}</h1>
          <p className="text-sm text-muted">
            {song.artist ? `${song.artist} · ` : ""}
            {song.bpm} BPM · {song.beatsPerBar}/4
          </p>
        </div>
        <div className="flex rounded-xl border border-border p-1 text-sm" role="radiogroup" aria-label="Practice mode">
          {(["guided", "free"] as const).map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} onClick={() => changeMode(m)} className={`rounded-lg px-3 py-1.5 ${mode === m ? "bg-accent text-background" : "text-muted"}`}>
              {m === "guided" ? "Guided" : "Free-flow"}
            </button>
          ))}
        </div>
      </div>

      <p className="text-sm text-muted">
        {mode === "guided" ? "The song waits for you to play each note." : "The song keeps going. You'll get a score at the end."}
        {unplayable > 0 && ` ${unplayable} note${unplayable > 1 ? "s" : ""} can't be played on this kalimba and ${unplayable > 1 ? "are" : "is"} skipped.`}
      </p>

      <div className="relative">
        <KalimbaCanvas layout={layout} getFrame={getFrame} notation={settings.notation} onTineTap={tap} className="h-[58vh] min-h-[340px] w-full rounded-2xl border border-border" />
        <FeedbackBanner ui={ui} mode={mode} micOn={micStatus === "on"} />
        <div className="absolute inset-x-0 top-0 h-1 overflow-hidden rounded-t-2xl bg-surface-2">
          <div className="h-full bg-accent" style={{ width: `${ui.progress * 100}%` }} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <button className="btn btn-primary min-w-24" onClick={pause}>
            ❚❚ Pause
          </button>
        ) : (
          <button className="btn btn-primary min-w-24" onClick={play}>
            ▶ {ui.status === "paused" ? "Resume" : "Play"}
          </button>
        )}
        <button className="btn" onClick={restart}>
          ↺ Restart
        </button>
        <MicButton status={micStatus} onStart={listen} onStop={stopMic} />
        <label className="flex items-center gap-2 text-sm text-muted">
          Speed
          <select className="field w-auto py-1.5" value={speed} onChange={(e) => changeSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {Math.round(s * 100)}%
              </option>
            ))}
          </select>
        </label>
      </div>
      {micError && <p className="text-sm text-bad">{micError} You can still tap the tines on screen.</p>}
      {micStatus !== "on" && !micError && <p className="text-sm text-muted">Turn on the microphone to play your kalimba, or tap the tines on screen.</p>}
      {micStatus === "on" && !settings.calibratedAt && (
        <p className="text-sm text-muted">
          Tip: <Link href="/settings" className="text-accent underline">calibrate the microphone</Link> once so it knows your room and your kalimba.
        </p>
      )}

      <details className="card text-sm">
        <summary className="cursor-pointer font-medium">Sound and sections</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Toggle label="Metronome" checked={settings.metronome} onChange={(v) => updateSettings({ metronome: v })} />
          <Toggle label="Play the melody aloud" hint="Works without headphones: the app ignores its own sound." checked={settings.playMelody} onChange={(v) => updateSettings({ playMelody: v })} />
          <label className="flex items-center gap-3">
            Volume
            <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => updateSettings({ volume: Number(e.target.value) })} className="flex-1 accent-[var(--accent)]" />
          </label>
          <Toggle label="Show letters instead of numbers" checked={settings.notation === "letter"} onChange={(v) => updateSettings({ notation: v ? "letter" : "number" })} />
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Toggle label="Loop bars" checked={loopOn} onChange={setLoopOn} />
            <input type="number" className="field w-20 py-1" min={1} max={totalBars} value={loopBars[0]} onChange={(e) => setLoopBars(([, b]) => [clamp(Number(e.target.value), 1, b), b])} aria-label="Loop from bar" />
            <span className="text-muted">to</span>
            <input type="number" className="field w-20 py-1" min={loopBars[0]} max={totalBars} value={loopBars[1]} onChange={(e) => setLoopBars(([a]) => [a, clamp(Number(e.target.value), a, totalBars)])} aria-label="Loop to bar" />
            <span className="text-muted">of {totalBars}</span>
            {loopOn && ui.loops > 0 && <span className="chip">{ui.loops} times round</span>}
          </div>
        </div>
      </details>

      {summary && <SummaryCard summary={summary} onAgain={() => { restart(); play(); }} onLibrary={() => router.push("/library")} />}
    </div>
  );
}

function progressOf(s: PracticeSession) {
  return s.lengthBeats ? Math.max(0, Math.min(1, s.beat / s.lengthBeats)) : 0;
}

function clamp(v: number, lo: number, hi: number) {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo;
}

function FeedbackBanner({ ui, mode, micOn }: { ui: Ui; mode: PracticeMode; micOn: boolean }) {
  // Feedback fades after a moment so the next prompt can show.
  const [expired, setExpired] = useState<number | null>(null);
  const at = ui.feedback?.at ?? null;
  useEffect(() => {
    if (at === null) return;
    const t = setTimeout(() => setExpired(at), 1600);
    return () => clearTimeout(t);
  }, [at]);
  const fresh = ui.feedback && expired !== at;
  let text: string | null = null;
  let tone = "bg-surface/90 text-foreground";
  if (ui.status === "ready") text = micOn ? "Press Play, then play along on your kalimba." : "Press Play to start.";
  else if (ui.status === "paused") text = "Paused";
  else if (ui.status === "finished") text = "Finished!";
  else if (ui.feedback && fresh) {
    text = ui.feedback.text;
    tone = ui.feedback.kind === "correct" || ui.feedback.kind === "partial" ? "bg-good/90 text-background" : ui.feedback.kind === "flat" || ui.feedback.kind === "sharp" ? "bg-accent/90 text-background" : "bg-bad/90 text-background";
  } else if (ui.status === "waiting" && mode === "guided") text = "Play the glowing tine.";
  if (!text) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-4" aria-live="polite">
      <span className={`rounded-full px-4 py-2 text-sm font-medium shadow-lg ${tone}`}>{text}</span>
    </div>
  );
}

function MicButton({ status, onStart, onStop }: { status: string; onStart: () => void; onStop: () => void }) {
  if (status === "on")
    return (
      <button className="btn border-good text-good" onClick={onStop}>
        ● Listening
      </button>
    );
  return (
    <button className="btn" onClick={onStart} disabled={status === "starting"}>
      🎙 {status === "starting" ? "Starting…" : "Turn on mic"}
    </button>
  );
}

function SummaryCard({ summary, onAgain, onLibrary }: { summary: PerformanceSummary; onAgain: () => void; onLibrary: () => void }) {
  return (
    <section className="card space-y-3" aria-label="Your results">
      <h2 className="text-lg font-semibold">
        {summary.accuracy >= 90 ? "Lovely playing!" : summary.accuracy >= 70 ? "Nice work." : "Good practice. It gets easier every time."}
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Accuracy" value={`${summary.accuracy}%`} />
        <Stat label="Completed" value={`${summary.completion}%`} />
        <Stat label="Correct" value={summary.correct} />
        <Stat label={summary.mode === "free" ? "Wrong / missed" : "Wrong tries"} value={summary.mode === "free" ? `${summary.wrong} / ${summary.missed}` : summary.wrong} />
      </div>
      {summary.troubleNotes.length > 0 && (
        <p className="text-sm text-muted">
          Notes to work on: {summary.troubleNotes.map((t) => `${noteName(t.midi)} (${t.count}×)`).join(", ")}
        </p>
      )}
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={onAgain}>
          Practise again
        </button>
        <button className="btn" onClick={onLibrary}>
          Choose another song
        </button>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="text-2xl font-semibold">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}
