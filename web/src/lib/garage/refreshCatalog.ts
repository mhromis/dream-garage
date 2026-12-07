// Re-check stale catalog misses on garage load. A slot saved while its
// car was not in the catalog keeps read.kind "miss" forever, even after
// the catalog gains the car (the Passat W8 after its write-path fix).
// For each filled slot whose catalog read is a miss, run the catalog
// READ again (VIN pattern lookup in Supabase; never the write path,
// never a provider or AI call) and swap in the new block on a hit or
// ambiguous result. Pure over its injected deps so it is testable.

import type { CatalogBlock, Car } from "../car/types";
import type { CatalogRead } from "../catalog/types";
import type { Slot } from "./types";
import { isFilled } from "./types";

export interface RefreshDeps {
  lookup: (vin: string, listingTrim: string | null) => Promise<CatalogRead>;
  // Latest commonness snapshot for a hit; null when none. Read-only.
  commonness: (read: Extract<CatalogRead, { kind: "hit" }>) => Promise<CatalogBlock["commonness"]>;
  now?: () => Date;
}

export async function refreshStaleSlots(
  slots: Slot[],
  deps: RefreshDeps,
): Promise<{ slots: Slot[]; refreshed: number[] }> {
  const out = slots.slice();
  const refreshed: number[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!isFilled(slot)) continue;
    if (slot.car.catalog?.read.kind !== "miss") continue;
    let read: CatalogRead;
    try {
      read = await deps.lookup(slot.car.vin, slot.car.trim.value);
    } catch (e) {
      console.warn("catalog_refresh_failed:", (e as Error).message);
      continue;
    }
    if (read.kind === "miss") continue;
    let commonness: CatalogBlock["commonness"] = null;
    if (read.kind === "hit") {
      try { commonness = await deps.commonness(read); }
      catch (e) { console.warn("commonness_lookup_failed:", (e as Error).message); }
    }
    const block: CatalogBlock = {
      read_at: (deps.now?.() ?? new Date()).toISOString(),
      variant_id: read.kind === "hit" ? read.variant.id : null,
      generation_id: read.kind === "hit" ? read.generation.id : (read.generation?.id ?? null),
      read,
      commonness,
    };
    const car: Car = { ...slot.car, catalog: block };
    out[i] = { ...slot, car };
    refreshed.push(i);
  }
  return { slots: out, refreshed };
}
