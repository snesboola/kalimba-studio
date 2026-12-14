/**
 * A tiny localStorage-backed store that React can subscribe to with
 * useSyncExternalStore. Phase 1 keeps everything on the device; the
 * repository interfaces in songs.ts let Supabase replace this later.
 */
export interface Store<T> {
  get(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
  serverSnapshot(): T;
}

export function localStore<T>(key: string, fallback: T, revive: (raw: unknown) => T = (r) => r as T): Store<T> {
  let cache: T | undefined;
  const listeners = new Set<() => void>();

  const read = (): T => {
    if (cache !== undefined) return cache;
    if (typeof window === "undefined") return fallback;
    try {
      const raw = window.localStorage.getItem(key);
      cache = raw === null ? fallback : revive(JSON.parse(raw));
    } catch {
      cache = fallback;
    }
    return cache;
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      cache = undefined;
      listeners.forEach((l) => l());
    });
  }

  return {
    get: read,
    set(value) {
      cache = value;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Storage full or blocked (private mode): keep the value for this visit.
      }
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    serverSnapshot: () => fallback,
  };
}
