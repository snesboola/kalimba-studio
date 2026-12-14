/**
 * The song library. Phase 1 keeps songs in localStorage behind this small
 * interface; the PRD's Supabase tables (songs, song notes, practice
 * sessions, favourites) can implement the same functions later.
 */
import { useSyncExternalStore } from "react";
import { getLayout } from "../music/kalimba";
import { estimateDifficulty, newId } from "../music/song";
import { parseTab } from "../music/tabs";
import type { Song } from "../music/types";
import type { PerformanceSummary } from "../practice/session";
import { SEED_SONGS } from "./seeds";
import { localStore } from "./store";

export interface PracticeRecord {
  id: string;
  songId: string;
  at: string;
  summary: PerformanceSummary;
}

interface LibraryState {
  songs: Song[];
  /** Seed songs the user removed, so they don't come back. */
  hiddenSeeds: string[];
  history: PracticeRecord[];
}

const EMPTY: LibraryState = { songs: [], hiddenSeeds: [], history: [] };

const store = localStore<LibraryState>("kalimba-studio:library", EMPTY, (raw) => ({ ...EMPTY, ...(raw as Partial<LibraryState>) }));

export function songFromTab(input: { title: string; artist?: string; bpm: number; beatsPerBar: number; tab: string; layoutId?: string; id?: string; source?: Song["source"] }): Song {
  const layoutId = input.layoutId ?? "17-c-major";
  const { notes } = parseTab(input.tab, { layout: getLayout(layoutId) });
  const song: Song = {
    id: input.id ?? newId("song"),
    title: input.title.trim() || "Untitled",
    artist: input.artist?.trim() || undefined,
    bpm: input.bpm,
    beatsPerBar: input.beatsPerBar,
    source: input.source ?? { kind: "manual" },
    layoutId,
    notes,
    tabText: input.tab,
    createdAt: new Date().toISOString(),
  };
  song.difficulty = estimateDifficulty(song);
  return song;
}

let seedCache: Song[] | null = null;
function seeds(): Song[] {
  seedCache ??= SEED_SONGS.map((s) => ({ ...songFromTab({ ...s, source: { kind: "seed" } }), createdAt: "2026-01-01T00:00:00.000Z" }));
  return seedCache;
}

let listCache: { state: LibraryState; list: Song[] } | null = null;
function allSongs(): Song[] {
  const state = store.get();
  if (listCache?.state === state) return listCache.list;
  const own = new Set(state.songs.map((s) => s.id));
  const list = [...state.songs, ...seeds().filter((s) => !own.has(s.id) && !state.hiddenSeeds.includes(s.id))];
  listCache = { state, list };
  return list;
}

const serverList = () => seeds();

export function useSongs(): Song[] {
  return useSyncExternalStore(store.subscribe, allSongs, serverList);
}

export function useSong(id: string | null): Song | undefined {
  const songs = useSongs();
  return id ? songs.find((s) => s.id === id) : undefined;
}

export function useHistory(): PracticeRecord[] {
  return useSyncExternalStore(store.subscribe, () => store.get().history, () => EMPTY.history);
}

export function getSong(id: string): Song | undefined {
  return allSongs().find((s) => s.id === id);
}

/** Saves a song. Editing a seed song saves the user's own copy over it. */
export function saveSong(song: Song) {
  const state = store.get();
  const songs = state.songs.some((s) => s.id === song.id) ? state.songs.map((s) => (s.id === song.id ? song : s)) : [song, ...state.songs];
  store.set({ ...state, songs });
}

export function deleteSong(id: string) {
  const state = store.get();
  const isSeed = SEED_SONGS.some((s) => s.id === id);
  store.set({
    ...state,
    songs: state.songs.filter((s) => s.id !== id),
    hiddenSeeds: isSeed ? [...new Set([...state.hiddenSeeds, id])] : state.hiddenSeeds,
    history: state.history.filter((h) => h.songId !== id),
  });
}

export function toggleFavourite(id: string) {
  const song = getSong(id);
  if (song) saveSong({ ...song, favourite: !song.favourite });
}

export function recordPractice(songId: string, summary: PerformanceSummary) {
  const song = getSong(songId);
  const at = new Date().toISOString();
  if (song) {
    saveSong({
      ...song,
      lastPractisedAt: at,
      bestAccuracy: Math.max(song.bestAccuracy ?? 0, summary.accuracy),
    });
  }
  const state = store.get();
  store.set({ ...state, history: [{ id: newId("p"), songId, at, summary }, ...state.history].slice(0, 200) });
}

/** Practice sessions in the last `days` days. 0 on the server. */
export function useRecentPracticeCount(days: number): number {
  return useSyncExternalStore(
    store.subscribe,
    () => store.get().history.filter((h) => Date.now() - Date.parse(h.at) < days * 864e5).length,
    () => 0,
  );
}
