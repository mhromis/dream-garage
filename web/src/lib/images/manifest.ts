// Read/write the image-bank manifest. Reaches the local filesystem,
// so only imported by server routes and the bank-build script (not by
// client components). Does not use `server-only` because the builder
// script runs under tsx, outside Next.js's server-only shim.

import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../paths";
import type { CarimagePin, Manifest, ManifestEntry } from "./types";

export function findCarimagePin(m: Manifest, variantId: number | null | undefined): CarimagePin | null {
  if (variantId == null) return null;
  return m.carimagePins?.find((p) => p.variantId === variantId) ?? null;
}

export const BANK_DIR = path.join(REPO_ROOT, "data", "car-art");
export const MANIFEST_FILE = path.join(BANK_DIR, "manifest.json");
export const IMAGES_DIR = path.join(BANK_DIR, "images");

export function validateManifest(obj: unknown): { ok: true; manifest: Manifest } | { ok: false; error: string } {
  if (!obj || typeof obj !== "object") return { ok: false, error: "manifest_not_object" };
  const m = obj as Record<string, unknown>;
  if (!Array.isArray(m.entries)) return { ok: false, error: "entries_not_array" };
  for (const e of m.entries) {
    if (!e || typeof e !== "object") return { ok: false, error: "entry_not_object" };
    const r = e as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id) return { ok: false, error: "entry_id" };
    if (typeof r.make !== "string") return { ok: false, error: "entry_make" };
    if (typeof r.model !== "string") return { ok: false, error: "entry_model" };
    if (typeof r.yearStart !== "number" || !Number.isFinite(r.yearStart)) return { ok: false, error: "entry_yearStart" };
    if (typeof r.yearEnd !== "number" || !Number.isFinite(r.yearEnd)) return { ok: false, error: "entry_yearEnd" };
    if (r.yearEnd < r.yearStart) return { ok: false, error: "entry_year_range" };
    if (typeof r.file !== "string" || !r.file) return { ok: false, error: "entry_file" };
    if (r.alternates && (!Array.isArray(r.alternates) || r.alternates.some((x) => typeof x !== "string"))) {
      return { ok: false, error: "entry_alternates" };
    }
  }
  if (m.carimagePins !== undefined) {
    if (!Array.isArray(m.carimagePins)) return { ok: false, error: "carimagePins_not_array" };
    for (const p of m.carimagePins) {
      const r = (p ?? {}) as Record<string, unknown>;
      if (typeof r.id !== "string" || !r.id) return { ok: false, error: "pin_id" };
      if (typeof r.variantId !== "number" || !Number.isInteger(r.variantId)) return { ok: false, error: "pin_variantId" };
      if (typeof r.make !== "string" || !r.make || typeof r.model !== "string" || !r.model) return { ok: false, error: "pin_make_model" };
      if (typeof r.year !== "number" || !Number.isInteger(r.year)) return { ok: false, error: "pin_year" };
      if (r.view !== undefined && typeof r.view !== "string") return { ok: false, error: "pin_view" };
      if (r.resolution !== undefined && !["small", "medium", "hd", "2k"].includes(r.resolution as string)) return { ok: false, error: "pin_resolution" };
      if (typeof r.note !== "string" || !r.note) return { ok: false, error: "pin_note" };
    }
  }
  return { ok: true, manifest: obj as Manifest };
}

export async function readManifest(): Promise<Manifest> {
  if (!existsSync(MANIFEST_FILE)) return { entries: [] };
  try {
    const raw = await readFile(MANIFEST_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const v = validateManifest(parsed);
    return v.ok ? v.manifest : { entries: [] };
  } catch {
    return { entries: [] };
  }
}

export async function writeManifest(m: Manifest): Promise<void> {
  await mkdir(BANK_DIR, { recursive: true });
  const tmp = `${MANIFEST_FILE}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, JSON.stringify(m, null, 2) + "\n");
  await rename(tmp, MANIFEST_FILE);
}

export function upsertEntry(m: Manifest, e: ManifestEntry): Manifest {
  const entries = [...m.entries];
  const i = entries.findIndex((x) => x.id === e.id);
  if (i >= 0) entries[i] = e; else entries.push(e);
  return { ...m, entries };   // keep carimagePins
}
