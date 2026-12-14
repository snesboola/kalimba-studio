"use client";

import { useEffect, useRef, useState } from "react";
import { noiseFloorFrom, tuningFrom, type TuningResult } from "@/lib/audio/calibration";
import type { NoteDetection } from "@/lib/audio/types";
import { useAudio } from "@/lib/hooks/useAudio";
import { getLayout, numberNotation } from "@/lib/music/kalimba";
import { noteName } from "@/lib/music/pitch";
import { updateSettings, useSettings } from "@/lib/storage/settings";

type Step = "idle" | "quiet" | "pluck" | "done";
const ASK = [60, 64, 67, 72]; // C4, E4, G4, C5: tines 1, 3, 5, 1°
const QUIET_SECONDS = 3;

/**
 * The calibration flow from the PRD: permission, a quiet moment to measure
 * the room, a few plucked notes to check the instrument, then confirm.
 */
export function Calibration() {
  const settings = useSettings();
  const { startMic, stopMic, micError, micRef } = useAudio();
  const [step, setStep] = useState<Step>("idle");
  const [asked, setAsked] = useState(0);
  const [heard, setHeard] = useState<NoteDetection[]>([]);
  const [result, setResult] = useState<{ noiseFloor: number; tuning: TuningResult } | null>(null);
  const levels = useRef<number[]>([]);
  const meter = useRef<HTMLDivElement>(null);
  const noise = useRef(0);
  const layout = getLayout(settings.layoutId);

  const begin = async () => {
    levels.current = [];
    setHeard([]);
    setAsked(0);
    setResult(null);
    const mic = await startMic({
      candidates: layout.tines.map((t) => t.midi),
      onLevel: (rms) => {
        levels.current.push(rms);
        if (meter.current) meter.current.style.width = `${Math.min(100, Math.sqrt(rms) * 400)}%`;
      },
    });
    if (mic) setStep("quiet");
  };

  const finish = (heardNotes: NoteDetection[]) => {
    stopMic();
    setResult({ noiseFloor: noise.current, tuning: tuningFrom(heardNotes, ASK) });
    setStep("done");
  };

  useEffect(() => {
    if (step !== "quiet") return;
    const t = setTimeout(() => {
      noise.current = noiseFloorFrom(levels.current);
      const mic = micRef.current;
      if (!mic) return;
      mic.tracker.update({ noiseFloor: noise.current, gateMultiplier: settings.gateMultiplier });
      mic.tracker.setExpected([ASK[0]]);
      let index = 0;
      const notes: NoteDetection[] = [];
      mic.tracker.onNote = (d) => {
        notes.push(d);
        setHeard([...notes]);
        if (d.midi !== ASK[index]) return;
        index += 1;
        if (index < ASK.length) {
          setAsked(index);
          mic.tracker.setExpected([ASK[index]]);
        } else {
          mic.tracker.onNote = undefined;
          finish(notes);
        }
      };
      setStep("pluck");
    }, QUIET_SECONDS * 1000);
    return () => clearTimeout(t);
    // finish only uses stable setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, micRef, settings.gateMultiplier]);

  const save = () => {
    if (!result) return;
    updateSettings({ noiseFloor: result.noiseFloor, tuningOffsetCents: result.tuning.offsetCents, calibratedAt: new Date().toISOString() });
    setStep("idle");
  };

  const last = heard.at(-1);
  const wrong = step === "pluck" && last && last.midi !== ASK[asked] ? last : undefined;

  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Microphone calibration</h2>
        {settings.calibratedAt && step === "idle" && <span className="chip">Calibrated {new Date(settings.calibratedAt).toLocaleDateString()}</span>}
      </div>

      {step === "idle" && (
        <>
          <p className="text-sm text-muted">Takes about 20 seconds. Have your kalimba ready and sit where you usually practise.</p>
          <button className="btn btn-primary" onClick={begin}>
            {settings.calibratedAt ? "Calibrate again" : "Start calibration"}
          </button>
          {micError && <p className="text-sm text-bad">{micError}</p>}
        </>
      )}

      {(step === "quiet" || step === "pluck") && (
        <div className="h-2 overflow-hidden rounded bg-surface-2" aria-hidden>
          <div ref={meter} className="h-full bg-accent transition-[width] duration-75" style={{ width: 0 }} />
        </div>
      )}

      {step === "quiet" && <p className="text-lg">Stay quiet for {QUIET_SECONDS} seconds while I listen to the room…</p>}

      {step === "pluck" && (
        <div className="space-y-2">
          <p className="text-lg">
            Pluck <strong className="text-accent">{noteName(ASK[asked])}</strong> (tine {numberNotation(ASK[asked])}) once and let it ring.
          </p>
          <p className="text-sm text-muted">
            Note {asked + 1} of {ASK.length}
            {wrong ? `. I heard ${noteName(wrong.midi)}, try ${noteName(ASK[asked])}.` : ""}
          </p>
          <button className="btn" onClick={() => { stopMic(); setStep("idle"); }}>
            Cancel
          </button>
        </div>
      )}

      {step === "done" && result && (
        <div className="space-y-2 text-sm">
          <p>
            Your room&apos;s background noise is <strong>{result.noiseFloor < 0.003 ? "quiet" : result.noiseFloor < 0.01 ? "moderate" : "loud"}</strong>.{" "}
            {Math.abs(result.tuning.offsetCents) < 5
              ? "Your kalimba is in tune with standard pitch."
              : `Your kalimba sits ${Math.abs(result.tuning.offsetCents)} cents ${result.tuning.offsetCents > 0 ? "sharp" : "flat"} overall, and I'll allow for that.`}
          </p>
          {result.tuning.perNote.some((n) => Math.abs(n.cents) > 15) && (
            <p className="text-accent">
              Some tines sound out of tune with the others: {result.tuning.perNote.filter((n) => Math.abs(n.cents) > 15).map((n) => noteName(n.midi)).join(", ")}. The Tuner can help.
            </p>
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={save}>
              Save calibration
            </button>
            <button className="btn" onClick={begin}>
              Try again
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
