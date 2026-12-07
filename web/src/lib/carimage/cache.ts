// Resolve cache + options cache for carimage.dev. Keyed by
// year|make|model|trim and stored as JSON under outputs/cache/carimage/.
// The free plan's terms forbid storing image bytes on disk, so this
// file holds only text: vehicle_id, confidence, display names, and the
// options response.

import "server-only";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../paths";
import type { Confidence, ResolvedVehicle } from "./types";

export const CACHE_DIR = path.join(REPO_ROOT, "outputs", "cache", "carimage");
export const RESOLVE_FILE = path.join(CACHE_DIR, "resolve.json");
export const OPTIONS_FILE = path.join(CACHE_DIR, "options.json");

export const OPTIONS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface ResolveCacheEntry {
  makeSlug: string;
  modelSlug: string;
  year: number;
  confidence: Confidence;
  displayMake: string;
  displayModel: string;
}

export interface ResolveCache {
  entries: Record<string, ResolveCacheEntry>; // key = resolveKey()
}

export interface OptionsCache {
  fetchedAt: number;
  colorPresets: string[];      // 15 preset color names
  views: string[];             // supported view strings
}

export function resolveKey(year: number, make: string, model: string, trim: string | null | undefined): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return `${year}|${norm(make)}|${norm(model)}|${norm(trim ?? "")}`;
}

async function writeJson(file: string, obj: unknown): Promise<void> {
  await mkdir(CACHE_DIR, { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, JSON.stringify(obj, null, 2));
  await rename(tmp, file);
}

export async function readResolveCache(): Promise<ResolveCache> {
  if (!existsSync(RESOLVE_FILE)) return { entries: {} };
  try {
    const raw = await readFile(RESOLVE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.entries || typeof parsed.entries !== "object") {
      return { entries: {} };
    }
    return parsed as ResolveCache;
  } catch { return { entries: {} }; }
}

export async function writeResolveEntry(key: string, entry: ResolveCacheEntry): Promise<void> {
  const current = await readResolveCache();
  current.entries[key] = entry;
  await writeJson(RESOLVE_FILE, current);
}

export function toCacheEntry(v: ResolvedVehicle): ResolveCacheEntry {
  return {
    makeSlug: v.makeSlug,
    modelSlug: v.modelSlug,
    year: v.year,
    confidence: v.confidence,
    displayMake: v.displayMake,
    displayModel: v.displayModel,
  };
}

export function fromCacheEntry(e: ResolveCacheEntry): ResolvedVehicle {
  return {
    makeSlug: e.makeSlug,
    modelSlug: e.modelSlug,
    year: e.year,
    confidence: e.confidence,
    displayMake: e.displayMake,
    displayModel: e.displayModel,
  };
}

export async function readOptionsCache(now: number = Date.now()): Promise<OptionsCache | null> {
  if (!existsSync(OPTIONS_FILE)) return null;
  try {
    const raw = await readFile(OPTIONS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const p = parsed as Partial<OptionsCache>;
    if (typeof p.fetchedAt !== "number" || !Array.isArray(p.colorPresets) || !Array.isArray(p.views)) return null;
    if (now - p.fetchedAt > OPTIONS_TTL_MS) return null;
    return p as OptionsCache;
  } catch { return null; }
}

export async function writeOptionsCache(cache: OptionsCache): Promise<void> {
  await writeJson(OPTIONS_FILE, cache);
}
