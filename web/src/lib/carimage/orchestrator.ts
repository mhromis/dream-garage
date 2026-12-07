// End-to-end image pipeline for a single car. Resolves the vehicle
// (cached by year|make|model|trim), picks the color preset (options
// cached for 7 days), reserves a budget slot, and fetches the render.
// Returns one of: carimage bytes, or a silhouette-with-reason outcome.
// Bytes themselves are never stored on disk (D42 terms).

import "server-only";

import { wagonRenderMismatch } from "./bodyMatch";

import {
  resolveVehicle, fetchOptions, fetchRender, isEnabled,
} from "./client";
import {
  readResolveCache, writeResolveEntry, toCacheEntry, fromCacheEntry,
  readOptionsCache, writeOptionsCache, resolveKey,
} from "./cache";
import { mapColorToPreset } from "./colorMap";
import { persistHeaders, tryReserve } from "./budget";
import type { Confidence } from "./types";

export type PipelineOutcome =
  | { kind: "carimage"; confidence: Confidence; colorPreset: string | null; bytes: Uint8Array; contentType: string }
  | { kind: "silhouette"; reason:
      | "disabled" | "no_match" | "low_confidence" | "resolve_failed"
      | "cap_reached" | "quota_exceeded" | "rate_limited" | "timeout" | "fetch_failed"
      | "body_mismatch" };

export interface PipelineInput {
  year: number;
  make: string;
  model: string;
  trim?: string | null;
  color?: string | null;
  body?: string | null;  // car's body style; a wagon never gets a non-wagon render
  view?: string;         // default "front-3-4" (chosen because our silhouettes face left too)
  // Manual carimage pin (manifest carimagePins) for this car's catalog
  // variant: skip resolve and the body-mismatch check, render exactly
  // this vehicle.
  pin?: { make: string; model: string; year: number; view?: string; resolution?: "small" | "medium" | "hd" | "2k" } | null;
  width?: number;        // default 800
}

const DEFAULT_VIEW = "front-3-4";

async function getPresets(): Promise<string[]> {
  const cached = await readOptionsCache();
  if (cached) return cached.colorPresets;
  const live = await fetchOptions();
  if (!live) return [];
  const colors = live.colors;
  const views = live.views;
  await writeOptionsCache({ fetchedAt: Date.now(), colorPresets: colors, views });
  return colors;
}

export async function resolveCached(input: PipelineInput) {
  const key = resolveKey(input.year, input.make, input.model, input.trim);
  const cache = await readResolveCache();
  const hit = cache.entries[key];
  if (hit) return { kind: "ok", vehicle: fromCacheEntry(hit) } as const;

  const live = await resolveVehicle({
    year: input.year, make: input.make, model: input.model, trim: input.trim ?? null,
  });
  if (live.kind === "ok") await writeResolveEntry(key, toCacheEntry(live.vehicle));
  return live;
}

export async function runPipeline(input: PipelineInput): Promise<PipelineOutcome> {
  if (!isEnabled()) return { kind: "silhouette", reason: "disabled" };

  const resolved = input.pin
    ? {
        kind: "ok" as const,
        vehicle: {
          makeSlug: input.pin.make, modelSlug: input.pin.model, year: input.pin.year,
          confidence: "high" as Confidence, displayMake: input.make, displayModel: input.model,
        },
      }
    : await resolveCached(input);
  if (resolved.kind === "no_match") return { kind: "silhouette", reason: "no_match" };
  if (resolved.kind === "low_confidence") return { kind: "silhouette", reason: "low_confidence" };
  if (resolved.kind !== "ok") return { kind: "silhouette", reason: "resolve_failed" };
  if (!input.pin && wagonRenderMismatch(input.body, resolved.vehicle.modelSlug)) {
    return { kind: "silhouette", reason: "body_mismatch" };
  }

  const presets = await getPresets();
  const match = mapColorToPreset(input.color ?? null, presets);
  const colorPreset = match.preset;
  const view = input.pin?.view ?? input.view ?? DEFAULT_VIEW;

  // Combo key uses "vehicle_id" = make|model|year for stable counting.
  const vehicleKey = `${resolved.vehicle.makeSlug}|${resolved.vehicle.modelSlug}|${resolved.vehicle.year}`;
  const reserve = await tryReserve(vehicleKey, colorPreset, view);
  if (!reserve.ok) return { kind: "silhouette", reason: "cap_reached" };

  const render = await fetchRender({
    makeSlug: resolved.vehicle.makeSlug,
    modelSlug: resolved.vehicle.modelSlug,
    year: resolved.vehicle.year,
    colorPreset,
    view,
    width: input.width ?? 800,
    resolution: input.pin?.resolution,
    format: "webp",
    framing: "balanced",
  });
  if (render.kind === "quota_exceeded") return { kind: "silhouette", reason: "quota_exceeded" };
  if (render.kind === "rate_limited") return { kind: "silhouette", reason: "rate_limited" };
  if (render.kind === "timeout") return { kind: "silhouette", reason: "timeout" };
  if (render.kind !== "ok") return { kind: "silhouette", reason: "fetch_failed" };

  await persistHeaders(render.used, render.included);
  return {
    kind: "carimage",
    confidence: resolved.vehicle.confidence,
    colorPreset,
    bytes: render.bytes,
    contentType: render.contentType,
  };
}
