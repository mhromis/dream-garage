// Disk-backed HTTP cache keyed by (provider, key). Writes to
// <repo>/outputs/cache/<provider>/<key>.json (gitignored). TTLs are set
// per provider by the caller: indefinite for NHTSA vPIC decode (a VIN's
// decoded result does not change), 7 days for NHTSA recalls and EPA
// fuel economy, 24 hours for listing-page fetches (to avoid repeated
// hits on sites that tier up anti-bot defenses, like CarMax). This
// cache does NOT gate live calls: NHTSA and EPA are free, so this
// module simply caches their responses on first call and reads from
// disk on subsequent calls. The CLAUDE.md "offline by default" rule
// (Live provider calls section) applies only to Marketcheck, Auto.dev
// and Visor, which this module does not touch.

import "server-only";

import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

import { REPO_ROOT } from "../paths";

export const CACHE_DIR = path.join(REPO_ROOT, "outputs", "cache");
export { REPO_ROOT };

export const TTL_INDEFINITE = Number.POSITIVE_INFINITY;
export const TTL_7D_SEC = 7 * 24 * 3600;
export const TTL_24H_SEC = 24 * 3600;

export interface CacheEntry<T> {
  cachedAt: string;         // ISO timestamp
  ttlSec: number;           // Infinity for indefinite
  payload: T;
}

export function safeKey(input: string): string {
  // Keep short, filesystem-safe. Hash long inputs; preserve short keys as-is.
  if (input.length <= 64 && /^[A-Za-z0-9._-]+$/.test(input)) return input;
  const h = createHash("sha1").update(input).digest("hex").slice(0, 32);
  return h;
}

export async function readCache<T>(provider: string, key: string): Promise<T | null> {
  const file = path.join(CACHE_DIR, provider, `${safeKey(key)}.json`);
  if (!existsSync(file)) return null;
  try {
    const raw = await readFile(file, "utf8");
    const entry = JSON.parse(raw) as CacheEntry<T>;
    const age = (Date.now() - new Date(entry.cachedAt).getTime()) / 1000;
    if (entry.ttlSec !== null && age > entry.ttlSec) return null;
    return entry.payload;
  } catch {
    return null;
  }
}

export async function writeCache<T>(provider: string, key: string, payload: T, ttlSec: number): Promise<void> {
  const dir = path.join(CACHE_DIR, provider);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${safeKey(key)}.json`);
  const entry: CacheEntry<T> = {
    cachedAt: new Date().toISOString(),
    ttlSec: ttlSec === TTL_INDEFINITE ? Number.MAX_SAFE_INTEGER : ttlSec,
    payload,
  };
  await writeFile(file, JSON.stringify(entry, null, 2));
}

export interface CachedJsonOptions {
  provider: string;
  key: string;
  ttlSec: number;
  fetchFn: () => Promise<unknown>;   // caller does the actual request
}

// Thin orchestration: read cache, else call fetchFn, else write cache.
// The caller controls auth and headers so this stays provider-agnostic.
export async function cachedJson<T>(opts: CachedJsonOptions): Promise<T> {
  const hit = await readCache<T>(opts.provider, opts.key);
  if (hit !== null) return hit;
  const fresh = (await opts.fetchFn()) as T;
  await writeCache(opts.provider, opts.key, fresh, opts.ttlSec);
  return fresh;
}
