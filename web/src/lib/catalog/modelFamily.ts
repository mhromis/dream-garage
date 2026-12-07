// Model-family mapping, ported verbatim from spikes/spike_3/inventory.py
// (MODEL_FAMILY + _family_for). The table turns vPIC's `Model` string
// into the enthusiast family name used in the catalog: M340i -> 3 Series,
// Challenge Stradale -> 360, LS400 -> LS. Everything else passes through.
//
// Duplicate-generation risk: a vPIC decode of a car whose model is
// really a trim ("M340I") would otherwise create a "G20 / M340i"
// generation parallel to the correct "G20 / 3 Series". Keeping this
// mapping in one place, with tests, is the only fix.

import type { CatalogGeneration } from "./types";

// Keys are stored upper-case. Lookup is case-insensitive.
const MODEL_FAMILY: Record<string, string> = {
  "BMW|M340I": "3 Series",
  "FERRARI|CHALLENGE STRADALE": "360",
  "LEXUS|LS400": "LS",
};

export function modelFamilyOf(make: string, model: string): string {
  const key = `${(make || "").toUpperCase()}|${(model || "").toUpperCase()}`;
  return MODEL_FAMILY[key] ?? model;
}

// Normalize for comparing two "same family" strings across providers
// ("3 Series" vs "3-Series" vs "3series").
export function normalizeFamily(s: string): string {
  return (s || "").toLowerCase().replace(/[\s-]/g, "");
}

export function sameFamily(a: string, b: string): boolean {
  return normalizeFamily(a) === normalizeFamily(b) && normalizeFamily(a).length > 0;
}

// Pick the existing generation for this car by matching on make
// (exact) and model_family (normalized) with model year inside the
// generation's year range. Returns null if nothing matches.
export function findGenerationFor(
  make: string,
  family: string,
  year: number,
  generations: CatalogGeneration[],
): CatalogGeneration | null {
  const wantedFamily = normalizeFamily(family);
  const wantedMake = (make || "").toUpperCase();
  for (const g of generations) {
    if (g.make !== wantedMake) continue;
    if (normalizeFamily(g.model_family) !== wantedFamily) continue;
    if (g.year_start > year) continue;
    if (g.year_end != null && g.year_end < year) continue;
    return g;
  }
  return null;
}
