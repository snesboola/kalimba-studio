"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { KalimbaSynth } from "@/lib/audio/synth";
import { getLayout } from "@/lib/music/kalimba";
import { noteName } from "@/lib/music/pitch";
import { secondsPerBeat } from "@/lib/music/song";
import { parseTab } from "@/lib/music/tabs";
import { useSettings } from "@/lib/storage/settings";
import { getSong, saveSong, songFromTab } from "@/lib/storage/songs";

const EXAMPLE = "1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 -";

export function ImportView() {
  const params = useSearchParams();
  const editId = params.get("edit");
  const existing = editId ? getSong(editId) : undefined;
  return <Editor key={existing?.id ?? "new"} existingId={existing?.id} initial={existing ? { title: existing.title, artist: existing.artist ?? "", bpm: existing.bpm, beatsPerBar: existing.beatsPerBar, tab: existing.tabText ?? "" } : undefined} />;
}

interface Draft {
  title: string;
  artist: string;
  bpm: number;
  beatsPerBar: number;
  tab: string;
}

function Editor({ existingId, initial }: { existingId?: string; initial?: Draft }) {
  const router = useRouter();
  const settings = useSettings();
  const layout = getLayout(settings.layoutId);
  const [draft, setDraft] = useState<Draft>(initial ?? { title: "", artist: "", bpm: 90, beatsPerBar: 4, tab: "" });
  const parsed = useMemo(() => parseTab(draft.tab, { layout }), [draft.tab, layout]);
  const errors = parsed.issues.filter((i) => i.severity === "error");
  const warnings = parsed.issues.filter((i) => i.severity === "warning");
  const synth = useRef<KalimbaSynth | null>(null);
  const canSave = draft.title.trim() !== "" && parsed.notes.length > 0 && errors.length === 0;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const listen = () => {
    synth.current ??= new KalimbaSynth(new AudioContext());
    const s = synth.current;
    const spb = secondsPerBeat(draft.bpm);
    const t0 = s.now + 0.1;
    for (const n of parsed.notes) if (n.playability !== "unplayable") s.pluck(n.midi, t0 + n.startBeat * spb, 0.4);
  };

  const save = (thenPractise: boolean) => {
    const song = songFromTab({ ...draft, layoutId: layout.id, id: existingId });
    const previous = existingId ? getSong(existingId) : undefined;
    saveSong(previous ? { ...song, favourite: previous.favourite, bestAccuracy: previous.bestAccuracy, lastPractisedAt: previous.lastPractisedAt, createdAt: previous.createdAt, source: previous.source.kind === "seed" ? { kind: "manual" } : previous.source } : song);
    router.push(thenPractise ? `/practice?song=${encodeURIComponent(song.id)}` : "/library");
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{existingId ? "Edit song" : "Add a song"}</h1>

      <section className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            Title
            <input className="field" value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder="Twinkle Twinkle" />
          </label>
          <label className="space-y-1 text-sm">
            Artist <span className="text-muted">(optional)</span>
            <input className="field" value={draft.artist} onChange={(e) => set("artist", e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            Tempo (beats per minute)
            <input className="field" type="number" min={30} max={240} value={draft.bpm} onChange={(e) => set("bpm", Math.max(30, Math.min(240, Number(e.target.value) || 90)))} />
          </label>
          <label className="space-y-1 text-sm">
            Beats per bar
            <select className="field" value={draft.beatsPerBar} onChange={(e) => set("beatsPerBar", Number(e.target.value))}>
              {[2, 3, 4, 6].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-sm">
          Kalimba tab
          <textarea className="field min-h-40 font-mono text-base" value={draft.tab} onChange={(e) => set("tab", e.target.value)} placeholder={EXAMPLE} spellCheck={false} />
        </label>
        <details className="text-sm text-muted">
          <summary className="cursor-pointer">How to write tabs</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Numbers 1 to 7 are the notes of the scale. 1 is the middle C tine.</li>
            <li>Add ° for the next octave up (1° is the higher C) and , for lower.</li>
            <li>Each note is one beat. Add _ for half a beat (1_). A - holds the last note one more beat, -_ holds it half a beat.</li>
            <li>Notes in brackets sound together: (1 3 5). 0 is a rest.</li>
            <li>Letters work too: C4, E5, F#4. Bar lines | are optional.</li>
          </ul>
          <button type="button" className="mt-2 text-accent underline" onClick={() => set("tab", EXAMPLE)}>
            Use an example
          </button>
        </details>

        {(errors.length > 0 || warnings.length > 0) && (
          <ul className="space-y-1 text-sm" aria-live="polite">
            {errors.map((i, k) => (
              <li key={`e${k}`} className="text-bad">
                {i.message}
              </li>
            ))}
            {warnings.map((i, k) => (
              <li key={`w${k}`} className="text-accent">
                {i.message}
              </li>
            ))}
          </ul>
        )}

        {parsed.notes.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted">
              {parsed.notes.length} notes, {Math.ceil(parsed.totalBeats / draft.beatsPerBar)} bars
            </p>
            <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
              {parsed.notes.map((n) => (
                <span key={n.id} className={`rounded-md px-1.5 py-0.5 font-mono text-xs ${n.playability === "ok" ? "bg-surface-2" : n.playability === "octave-shifted" ? "bg-accent/30" : "bg-bad/30 line-through"}`} title={n.originalMidi ? `Written as ${noteName(n.originalMidi)}` : undefined}>
                  {noteName(n.midi)}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={listen} disabled={parsed.notes.length === 0}>
            ♪ Hear it
          </button>
          <button className="btn" onClick={() => save(false)} disabled={!canSave}>
            Save to library
          </button>
          <button className="btn btn-primary" onClick={() => save(true)} disabled={!canSave}>
            Save and practise
          </button>
        </div>
        {!canSave && draft.tab && !draft.title.trim() && <p className="text-sm text-muted">Give the song a title to save it.</p>}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="card opacity-70">
          <h2 className="font-semibold">Sheet music</h2>
          <p className="text-sm text-muted">Turn a photo or PDF of sheet music into kalimba tabs. Coming in a later version.</p>
        </div>
        <div className="card opacity-70">
          <h2 className="font-semibold">Pinterest</h2>
          <p className="text-sm text-muted">Import tabs you&apos;ve saved on Pinterest, or a screenshot of one. Coming in a later version.</p>
        </div>
      </section>
    </div>
  );
}
