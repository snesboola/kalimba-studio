"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Song } from "@/lib/music/types";
import { deleteSong, toggleFavourite, useSongs } from "@/lib/storage/songs";

export function SongList({ compact = false }: { compact?: boolean }) {
  const songs = useSongs();
  const [query, setQuery] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return songs
      .filter((s) => (!favOnly || s.favourite) && (!q || `${s.title} ${s.artist ?? ""}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(!!b.favourite) - Number(!!a.favourite) || (b.lastPractisedAt ?? "").localeCompare(a.lastPractisedAt ?? ""));
  }, [songs, query, favOnly]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="field flex-1" placeholder="Search songs" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search songs" />
        <button className={`btn ${favOnly ? "border-accent text-accent" : ""}`} onClick={() => setFavOnly((v) => !v)} aria-pressed={favOnly}>
          ★ Favourites
        </button>
      </div>
      {shown.length === 0 && <p className="text-muted">No songs match. <Link className="text-accent underline" href="/import">Add one</Link>.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((s) => (
          <SongCard key={s.id} song={s} compact={compact} />
        ))}
      </ul>
    </div>
  );
}

function SongCard({ song, compact }: { song: Song; compact: boolean }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{song.title}</h3>
          <p className="text-sm text-muted">{song.artist ?? "Unknown artist"}</p>
        </div>
        <button onClick={() => toggleFavourite(song.id)} className={`text-xl ${song.favourite ? "text-accent" : "text-muted"}`} aria-label={song.favourite ? "Remove from favourites" : "Add to favourites"} aria-pressed={!!song.favourite}>
          ★
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {song.difficulty && <span className="chip capitalize">{song.difficulty}</span>}
        <span className="chip">{song.notes.length} notes</span>
        {song.bestAccuracy !== undefined && <span className="chip">Best {song.bestAccuracy}%</span>}
        {song.source.kind === "seed" && <span className="chip">Starter song</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/practice?song=${encodeURIComponent(song.id)}`} className="btn btn-primary">
          ▶ Practise
        </Link>
        {!compact && (
          <>
            <Link href={`/import?edit=${encodeURIComponent(song.id)}`} className="btn">
              Edit
            </Link>
            {confirming ? (
              <button className="btn border-bad text-bad" onClick={() => deleteSong(song.id)}>
                Delete for good?
              </button>
            ) : (
              <button className="btn" onClick={() => setConfirming(true)}>
                Delete
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}
