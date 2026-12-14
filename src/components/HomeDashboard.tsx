"use client";

import Link from "next/link";
import { useSettings } from "@/lib/storage/settings";
import { useHistory, useRecentPracticeCount, useSongs } from "@/lib/storage/songs";

export function HomeDashboard() {
  const songs = useSongs();
  const history = useHistory();
  const settings = useSettings();
  const last = history[0];
  const lastSong = last ? songs.find((s) => s.id === last.songId) : undefined;
  const firstSong = songs[0];
  const week = useRecentPracticeCount(7);

  return (
    <section className="grid gap-3 sm:grid-cols-2">
      <div className="card space-y-3">
        {lastSong ? (
          <>
            <p className="text-sm text-muted">Pick up where you left off</p>
            <h2 className="text-xl font-semibold">{lastSong.title}</h2>
            <p className="text-sm text-muted">Last time: {last.summary.accuracy}% accuracy</p>
            <Link href={`/practice?song=${encodeURIComponent(lastSong.id)}`} className="btn btn-primary">
              ▶ Keep practising
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">New here? Start with an easy one.</p>
            <h2 className="text-xl font-semibold">{firstSong?.title ?? "Your first song"}</h2>
            {firstSong && (
              <Link href={`/practice?song=${encodeURIComponent(firstSong.id)}`} className="btn btn-primary">
                ▶ Start practising
              </Link>
            )}
          </>
        )}
      </div>
      <div className="card space-y-2">
        <p className="text-sm text-muted">This week</p>
        <p className="text-xl font-semibold">
          {week} practice session{week === 1 ? "" : "s"}
        </p>
        {!settings.calibratedAt ? (
          <p className="text-sm">
            <Link href="/settings" className="text-accent underline">
              Calibrate the microphone
            </Link>{" "}
            so it learns your room and your kalimba.
          </p>
        ) : (
          <p className="text-sm text-muted">Microphone calibrated.</p>
        )}
      </div>
    </section>
  );
}
