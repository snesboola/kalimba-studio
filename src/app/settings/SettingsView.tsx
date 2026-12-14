"use client";

import { Toggle } from "@/components/Toggle";
import { Calibration } from "@/components/Calibration";
import { LAYOUTS } from "@/lib/music/kalimba";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/lib/storage/settings";

export function SettingsView() {
  const s = useSettings();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <Calibration />

      <section className="card space-y-4">
        <h2 className="font-semibold">Listening</h2>
        <label className="block space-y-1 text-sm">
          How close to pitch counts as right: <strong>{s.toleranceCents <= 25 ? "strict" : s.toleranceCents >= 50 ? "relaxed" : "normal"}</strong>
          <input type="range" min={15} max={60} step={5} value={s.toleranceCents} onChange={(e) => updateSettings({ toleranceCents: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          <span className="text-xs text-muted">Notes further off than this still count, but you&apos;ll be told the tine needs tuning.</span>
        </label>
        <label className="block space-y-1 text-sm">
          Microphone sensitivity: <strong>{s.gateMultiplier <= 2 ? "high" : s.gateMultiplier >= 5 ? "low" : "medium"}</strong>
          <input type="range" min={1.5} max={6} step={0.5} value={7.5 - s.gateMultiplier} onChange={(e) => updateSettings({ gateMultiplier: 7.5 - Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          <span className="text-xs text-muted">Turn it down in a noisy room, up if soft notes are missed.</span>
        </label>
      </section>

      <section className="card space-y-4 text-sm">
        <h2 className="font-semibold">Practice</h2>
        <label className="flex items-center gap-3">
          Kalimba
          <select className="field w-auto" value={s.layoutId} onChange={(e) => updateSettings({ layoutId: e.target.value })}>
            {Object.values(LAYOUTS).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-3">
          Start in
          <select className="field w-auto" value={s.defaultMode} onChange={(e) => updateSettings({ defaultMode: e.target.value as "guided" | "free" })}>
            <option value="guided">Guided mode</option>
            <option value="free">Free-flow mode</option>
          </select>
        </label>
        <Toggle label="Show letters instead of numbers" checked={s.notation === "letter"} onChange={(v) => updateSettings({ notation: v ? "letter" : "number" })} />
        <Toggle label="Metronome on by default" checked={s.metronome} onChange={(v) => updateSettings({ metronome: v })} />
        <Toggle label="Play the melody aloud" checked={s.playMelody} onChange={(v) => updateSettings({ playMelody: v })} />
        <button className="btn" onClick={() => updateSettings(DEFAULT_SETTINGS)}>
          Reset all settings
        </button>
      </section>
    </div>
  );
}
