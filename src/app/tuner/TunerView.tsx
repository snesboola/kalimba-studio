"use client";

import { useRef, useState } from "react";
import { useAudio } from "@/lib/hooks/useAudio";
import { getLayout } from "@/lib/music/kalimba";
import { noteName } from "@/lib/music/pitch";
import { judge, ReadingSmoother, tuningAdvice, type TunerReading } from "@/lib/music/tuning";
import { useSettings } from "@/lib/storage/settings";

export function TunerView() {
  const settings = useSettings();
  const layout = getLayout(settings.layoutId);
  const { startMic, stopMic, micStatus, micError, ensureAudio } = useAudio();
  const [target, setTarget] = useState<number | "auto">("auto");
  const [reading, setReading] = useState<TunerReading | null>(null);
  const smoother = useRef(new ReadingSmoother());
  const targetRef = useRef(target);
  const choose = (t: number | "auto") => {
    targetRef.current = t;
    setTarget(t);
  };
  const lastSeen = useRef(0);

  const start = () =>
    startMic({
      noiseFloor: settings.noiseFloor ?? undefined,
      gateMultiplier: settings.gateMultiplier,
      candidates: layout.tines.map((t) => t.midi),
      onReading: (r) => {
        if (r.frequency === null) {
          // Keep the last reading on screen briefly while the note decays.
          if (performance.now() - lastSeen.current > 1500) {
            smoother.current.clear();
            setReading(null);
          }
          return;
        }
        lastSeen.current = performance.now();
        setReading(judge(smoother.current.push(r.frequency), layout, targetRef.current));
      },
    });

  const shown = reading && target !== "auto" ? judge(reading.frequency, layout, target) : reading;
  const needle = shown ? Math.max(-50, Math.min(50, shown.cents)) : 0;
  const colour = !shown ? "text-muted" : shown.verdict === "in-tune" ? "text-good" : "text-accent";

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Tuner</h1>
      <p className="text-sm text-muted">{layout.name}. Pluck one tine at a time and let it ring.</p>

      <section className="card space-y-4 text-center">
        <div className="flex items-end justify-center gap-6">
          <div>
            <div className="text-xs text-muted">Heard</div>
            <div className={`text-6xl font-semibold ${colour}`}>{shown ? noteName(shown.heardMidi) : "–"}</div>
          </div>
          <div>
            <div className="text-xs text-muted">Target</div>
            <div className="text-3xl font-semibold">{shown ? noteName(shown.targetMidi) : target === "auto" ? "Auto" : noteName(target)}</div>
          </div>
        </div>

        <div className="relative mx-auto h-14 max-w-md" aria-hidden>
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded bg-surface-2" />
          <div className="absolute left-1/2 top-1 h-12 w-0.5 -translate-x-1/2 bg-good" />
          <div className="absolute top-0 h-14 w-1.5 -translate-x-1/2 rounded bg-accent transition-[left] duration-100" style={{ left: `${50 + needle}%`, opacity: shown ? 1 : 0.2 }} />
          <div className="absolute -bottom-1 left-0 text-xs text-muted">flat</div>
          <div className="absolute -bottom-1 right-0 text-xs text-muted">sharp</div>
        </div>

        <p className={`text-lg font-medium ${colour}`} aria-live="polite">
          {!shown ? (micStatus === "on" ? "Listening…" : "Turn on the microphone to start.") : shown.verdict === "in-tune" ? "In tune" : `${Math.abs(Math.round(shown.cents))} cents ${shown.verdict}`}
        </p>
        {shown && (
          <p className="text-sm text-muted">
            {shown.frequency.toFixed(1)} Hz, target {shown.targetFrequency.toFixed(1)} Hz
          </p>
        )}
        {shown && <p className="mx-auto max-w-md text-sm">{tuningAdvice(shown)}</p>}

        <div className="flex flex-wrap justify-center gap-2">
          {micStatus === "on" ? (
            <button className="btn border-good text-good" onClick={stopMic}>
              ● Listening
            </button>
          ) : (
            <button className="btn btn-primary" onClick={start} disabled={micStatus === "starting"}>
              🎙 Turn on mic
            </button>
          )}
          <button className="btn" disabled={target === "auto"} onClick={() => target !== "auto" && ensureAudio().pluck(target, undefined, 0.6)}>
            ♪ Hear target
          </button>
        </div>
        {micError && <p className="text-sm text-bad">{micError}</p>}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Tune a specific tine</h2>
        <div className="flex flex-wrap gap-1">
          <button className={`btn px-3 py-1 ${target === "auto" ? "border-accent text-accent" : ""}`} onClick={() => choose("auto")}>
            Auto
          </button>
          {[...layout.tines].sort((a, b) => a.midi - b.midi).map((t) => (
            <button key={t.midi} className={`btn px-3 py-1 ${target === t.midi ? "border-accent text-accent" : ""}`} onClick={() => choose(t.midi)}>
              {t.letter}
            </button>
          ))}
        </div>
      </section>

      <section className="card space-y-1 text-sm text-muted">
        <h2 className="font-semibold text-foreground">Tuning safely</h2>
        <p>Make tiny adjustments and check after every tap. Tines move further than you&apos;d expect.</p>
        <p>Never force a tine or bend it sideways. If it won&apos;t move with a light tap, stop.</p>
      </section>
    </div>
  );
}
