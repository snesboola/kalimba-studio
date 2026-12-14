"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MicError, MicInput, type MicOptions } from "../audio/mic";
import { KalimbaSynth } from "../audio/synth";

export type MicStatus = "off" | "starting" | "on" | "error";

/**
 * One AudioContext per page, created on the first tap (browsers block audio
 * until then), plus the synth and the microphone.
 */
export function useAudio() {
  const ctxRef = useRef<AudioContext | null>(null);
  const synthRef = useRef<KalimbaSynth | null>(null);
  const micRef = useRef<MicInput | null>(null);
  const [micStatus, setMicStatus] = useState<MicStatus>("off");
  const [micError, setMicError] = useState<string | null>(null);

  const ensureAudio = useCallback((): KalimbaSynth => {
    if (!ctxRef.current) ctxRef.current = new AudioContext({ latencyHint: "interactive" });
    if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
    if (!synthRef.current) synthRef.current = new KalimbaSynth(ctxRef.current);
    return synthRef.current;
  }, []);

  const startMic = useCallback(
    async (options: MicOptions) => {
      ensureAudio();
      micRef.current?.close();
      micRef.current = null;
      setMicStatus("starting");
      setMicError(null);
      try {
        micRef.current = await MicInput.open(options, ctxRef.current!);
        setMicStatus("on");
        return micRef.current;
      } catch (err) {
        setMicStatus("error");
        setMicError(err instanceof MicError ? err.message : "The microphone couldn't start.");
        return null;
      }
    },
    [ensureAudio],
  );

  const stopMic = useCallback(() => {
    micRef.current?.close();
    micRef.current = null;
    setMicStatus("off");
  }, []);

  useEffect(
    () => () => {
      micRef.current?.close();
      synthRef.current?.dispose();
      void ctxRef.current?.close();
    },
    [],
  );

  return { ensureAudio, startMic, stopMic, micStatus, micError, micRef, synthRef };
}
