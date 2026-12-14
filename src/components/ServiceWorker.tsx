"use client";

import { useEffect } from "react";
import { withBase } from "@/lib/basePath";

/** Registers the offline service worker in production builds. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(withBase("/sw.js"), { scope: withBase("/") }).catch(() => {
      // Offline support is a bonus; the app works without it.
    });
  }, []);
  return null;
}
