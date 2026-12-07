// Client-side manifest fetch for the image bank. Module-level cache so
// every card shares one network call; a hook wraps it so React
// components can subscribe to the eventual value.

"use client";

import { useEffect, useState } from "react";
import type { Manifest } from "./types";

let cached: Manifest | null = null;
let inflight: Promise<Manifest> | null = null;

async function fetchManifest(): Promise<Manifest> {
  if (cached) return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const resp = await fetch("/api/images/manifest", { cache: "no-store" });
      if (!resp.ok) { cached = { entries: [] }; return cached; }
      cached = (await resp.json()) as Manifest;
      return cached;
    } catch {
      cached = { entries: [] };
      return cached;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function useManifest(): Manifest | null {
  const [m, setM] = useState<Manifest | null>(cached);
  useEffect(() => {
    if (m) return;
    let active = true;
    fetchManifest().then((x) => { if (active) setM(x); });
    return () => { active = false; };
  }, [m]);
  return m;
}
