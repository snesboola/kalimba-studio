"use client";

import { useEffect, useRef } from "react";
import type { KalimbaLayout, NoteEvent } from "@/lib/music/types";

export type FallingState = "upcoming" | "active" | "hit" | "missed";

export interface FallingNote {
  note: NoteEvent;
  state: FallingState;
  wrong?: boolean;
}

export interface CanvasFrame {
  /** Song position in beats. */
  beat: number;
  notes: FallingNote[];
  /** Tines to glow because the player should play them now. */
  targets: number[];
  /** Tine the microphone (or a tap) last heard, and how fresh it is (0..1). */
  heard?: { midi: number; strength: number; correct: boolean };
  /** Optional loop shading, in beats. */
  loop?: { startBeat: number; endBeat: number } | null;
  beatsPerBar: number;
}

interface Props {
  layout: KalimbaLayout;
  /** Called every animation frame; return what to draw. */
  getFrame: () => CanvasFrame;
  notation: "number" | "letter";
  /** Beats visible above the hit line. */
  lookahead?: number;
  /** Tapping a tine on screen. */
  onTineTap?: (midi: number) => void;
  className?: string;
}

const COLORS = {
  bg: "#17120e",
  lane: "#1d1712",
  laneAlt: "#211a14",
  bar: "rgba(243,233,220,0.10)",
  beat: "rgba(243,233,220,0.04)",
  hitLine: "#f0a944",
  upcoming: "#c9853a",
  active: "#ffc46b",
  hit: "#6fcf8a",
  missed: "#6b5a4b",
  wrong: "#ef6b5b",
  tine: "#c9c2b8",
  tineTarget: "#ffc46b",
  body: "#5a3b22",
  text: "#17120e",
  label: "#f3e9dc",
};

/**
 * Falling-note view on a canvas. It only draws: the practice engine decides
 * what each note's state is, so the same view works for any import source.
 */
export function KalimbaCanvas({ layout, getFrame, notation, lookahead = 6, onTineTap, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(getFrame);
  useEffect(() => {
    frameRef.current = getFrame;
  }, [getFrame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const tineIndex = new Map(layout.tines.map((t, i) => [t.midi, i]));

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const f = frameRef.current();
      const n = layout.tines.length;
      const laneW = w / n;
      const tineArea = Math.min(170, h * 0.32);
      const hitY = h - tineArea;
      const pxPerBeat = hitY / lookahead;

      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = i % 2 ? COLORS.laneAlt : COLORS.lane;
        ctx.fillRect(i * laneW, 0, laneW, hitY);
      }

      // Beat and bar lines.
      const first = Math.floor(f.beat);
      for (let b = first; b <= f.beat + lookahead + 1; b++) {
        const y = hitY - (b - f.beat) * pxPerBeat;
        if (y < 0 || y > hitY) continue;
        ctx.fillStyle = b % f.beatsPerBar === 0 ? COLORS.bar : COLORS.beat;
        ctx.fillRect(0, y, w, 1);
      }

      if (f.loop) {
        const y1 = hitY - (f.loop.endBeat - f.beat) * pxPerBeat;
        const y0 = hitY - (f.loop.startBeat - f.beat) * pxPerBeat;
        ctx.fillStyle = "rgba(240,169,68,0.06)";
        ctx.fillRect(0, Math.max(0, y1), w, Math.min(hitY, y0) - Math.max(0, y1));
      }

      // Falling notes.
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const fn of f.notes) {
        const lane = tineIndex.get(fn.note.midi);
        if (lane === undefined) continue;
        const bottom = hitY - (fn.note.startBeat - f.beat) * pxPerBeat;
        const height = Math.max(18, fn.note.durationBeats * pxPerBeat - 4);
        const top = bottom - height;
        if (top > hitY + 4 || bottom < 0) continue;
        if (fn.state === "hit" && bottom > hitY + 40) continue;
        const x = lane * laneW + 3;
        const nw = laneW - 6;
        ctx.globalAlpha = fn.state === "hit" ? Math.max(0, 1 - (bottom - hitY) / 40) : 1;
        ctx.fillStyle = fn.wrong ? COLORS.wrong : COLORS[fn.state];
        roundRect(ctx, x, top, nw, Math.min(height, hitY - top + (fn.state === "hit" ? 40 : 0)), Math.min(10, nw / 3));
        ctx.fill();
        if (fn.state === "active" && !fn.wrong) {
          ctx.strokeStyle = "#fff4e0";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (bottom - 12 < hitY && nw > 14) {
          ctx.fillStyle = COLORS.text;
          ctx.font = `600 ${Math.min(16, nw * 0.42)}px ui-sans-serif, system-ui`;
          ctx.fillText(label(layout, lane, notation), x + nw / 2, Math.min(bottom - 11, hitY - 11));
        }
      }

      // Hit line.
      ctx.fillStyle = COLORS.hitLine;
      ctx.fillRect(0, hitY - 1, w, 2);

      // The instrument: body, bridge and tines.
      ctx.fillStyle = COLORS.body;
      ctx.fillRect(0, hitY + 1, w, tineArea);
      ctx.fillStyle = "#3a2615";
      ctx.fillRect(0, hitY + 6, w, 8);
      const targets = new Set(f.targets);
      for (let i = 0; i < n; i++) {
        const t = layout.tines[i];
        const len = (tineArea - 40) * t.length;
        const x = i * laneW + laneW * 0.22;
        const tw = laneW * 0.56;
        const heard = f.heard && f.heard.midi === t.midi ? f.heard : undefined;
        ctx.fillStyle = targets.has(t.midi) ? COLORS.tineTarget : COLORS.tine;
        if (heard) ctx.fillStyle = heard.correct ? COLORS.hit : COLORS.wrong;
        roundRect(ctx, x, hitY + 10, tw, len, Math.min(6, tw / 2));
        ctx.fill();
        if (targets.has(t.midi)) {
          ctx.shadowColor = COLORS.tineTarget;
          ctx.shadowBlur = 16;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        if (heard) {
          ctx.globalAlpha = heard.strength;
          ctx.fillStyle = heard.correct ? COLORS.hit : COLORS.wrong;
          ctx.fillRect(i * laneW, 0, laneW, hitY);
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = COLORS.label;
        ctx.font = `500 ${Math.min(13, laneW * 0.36)}px ui-sans-serif, system-ui`;
        ctx.fillText(label(layout, i, notation), i * laneW + laneW / 2, hitY + tineArea - 14);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [layout, lookahead, notation]);

  const tap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onTineTap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lane = Math.floor(((e.clientX - rect.left) / rect.width) * layout.tines.length);
    const t = layout.tines[lane];
    if (t) onTineTap(t.midi);
  };

  return <canvas ref={canvasRef} onPointerDown={tap} className={className} style={{ touchAction: "manipulation" }} aria-label="Falling notes on the kalimba" role="img" />;
}

function label(layout: KalimbaLayout, lane: number, notation: "number" | "letter") {
  const t = layout.tines[lane];
  return notation === "number" ? t.number : t.letter.replace(/\d+$/, "");
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, Math.max(0, h), r);
}
