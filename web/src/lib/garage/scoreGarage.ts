// Garage-level scoring orchestrator. Pure of I/O at the leaf (scoreGarage
// from lib/scoring/breakdown is pure); this wrapper reads the shipped
// config and, per catalog-hit car, pulls commonness snapshots from
// the store so pickSnapshot (D53) can choose the right one for the
// challenge's opens_at.

import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";

import { REPO_ROOT } from "../paths";
import { parsePromptConfig, type PromptConfig, type PromptAttribute } from "../scoring/config";
import { scoreGarage as scoreGarageCore, type ScoreCarInput, type GarageBreakdown } from "../scoring/breakdown";
import { pickSnapshot, type SnapshotLike } from "../scoring/snapshot";
import { toScoreCarInput } from "../scoring/adapter";
import type { Slot } from "./types";
import type { Car } from "../car/types";
import { effectivePrice } from "../car/price";
import type { CatalogStore } from "../catalog/store";

// Filled-but-no-catalog-hit input: price survives (budget counts it);
// every scoring field is null; scoreCar short-circuits on
// catalog_status "miss" with ineligible_reason "not_in_catalog".
function missInput(car: Car): ScoreCarInput {
  const price = effectivePrice(car).value;
  return {
    variant_id: null, generation_id: null, catalog_status: "miss",
    price,
    body: null, drivetrain: null, aspiration: null,
    engine_configuration: null, cylinders: null,
    transmissions_available: null,
    horsepower: null, horsepower_estimated: false,
    curb_weight_lb: null, curb_weight_estimated: false,
    miles: car.miles?.value ?? null,
    model_year: car.year?.value ?? null,
    miles_per_year: null,
    color_raw: null, commonness_n: null,
    commonness_snapshot_id: null, commonness_snapshot_as_of: null,
    definingTrim: false, coolLists: 0,
  };
}

export function loadPromptConfig(promptId: string): PromptConfig {
  const file = path.join(REPO_ROOT, "data", "prompts", `${promptId}.v1.json`);
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return parsePromptConfig(raw);
}

// Expand the prompt's attribute list with universals at default weights
// (game-design 3.5), honoring universal_overrides (0 = drop).
function withUniversals(cfg: PromptConfig): PromptConfig {
  const base: Record<string, PromptAttribute> = {};
  for (const a of cfg.attributes) base[a.id] = a;
  const UNIVERSAL_DEFAULTS: PromptAttribute[] = [
    { id: "power_to_weight_universal", method: "curve", curve: "power_to_weight",
      weight: cfg.universal_overrides.power_to_weight ?? 5, direction: "normal", role: "supporting" },
    { id: "miles_per_year", method: "curve", curve: "miles_per_year",
      weight: cfg.universal_overrides.miles_per_year ?? 5, direction: "normal", role: "supporting" },
    // reliability stays at weight 0 for v1 (not implemented).
  ];
  const universals = UNIVERSAL_DEFAULTS.filter((u) => u.weight > 0);
  return { ...cfg, attributes: [...cfg.attributes, ...universals] };
}

// The persisted breakdown keeps per-slot alignment: cars[i] is the
// scoring for slot i, or null when the slot is empty / has no catalog
// hit (and so can't be scored at all).
export type SlotScoredBreakdown = Omit<GarageBreakdown, "cars"> & {
  cars: (GarageBreakdown["cars"][number] | null)[];
};

export async function orchestrateGarageScore(
  slots: readonly Slot[], openedAt: string,
  store: CatalogStore, loader: (promptId: string) => PromptConfig,
  promptId: string, now: Date = new Date(),
): Promise<SlotScoredBreakdown> {
  const cfg = withUniversals(loader(promptId));

  const inputs: ScoreCarInput[] = [];
  const slotIndexOf: number[] = [];
  // Garage-level snapshot_used is deprecated in favor of
  // cars[i].snapshot_used; kept as null for shape compatibility.
  const chosenSnapshot: { id: number; as_of: string } | null = null;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!slot || slot.kind !== "filled") continue;
    const car = slot.car;
    const block = car.catalog;
    if (!block || block.read.kind !== "hit") {
      // Filled slot without a catalog hit: still a scoring input so
      // its price counts toward the budget. scoreCar short-circuits
      // on catalog_status "miss" with reason "not_in_catalog".
      inputs.push(missInput(car));
      slotIndexOf.push(i);
      continue;
    }
    const read = block.read;
    const gid = read.generation.id;
    const snaps = await store.listCommonnessSnapshotsByGeneration(gid);
    const picked = pickSnapshot(snaps as SnapshotLike[], openedAt);
    const common = picked && picked.status === "ok"
      ? { activeCount: (picked as unknown as { active_count: number }).active_count, status: "ok" as const }
      : picked && picked.status === "suspect_zero"
        ? { activeCount: 0, status: "suspect_zero" as const }
        : null;
    const base = toScoreCarInput({
      car, variant: read.variant, generationId: gid, commonness: common, now,
    });
    // Per-car snapshot (fix from the commit 6 review): each car carries
    // its own picked snapshot id/as_of, so a 3-generation garage gets
    // three different snapshot references in the saved breakdown.
    base.commonness_snapshot_id = picked ? picked.id : null;
    base.commonness_snapshot_as_of = picked ? picked.as_of : null;
    base.catalog_status = "hit";
    inputs.push(base);
    slotIndexOf.push(i);
  }

  const raw = scoreGarageCore(inputs, cfg, { snapshot_used: chosenSnapshot });
  const slotCars: (GarageBreakdown["cars"][number] | null)[] = [null, null, null];
  raw.cars.forEach((c, idx) => { slotCars[slotIndexOf[idx]] = c; });
  return { ...raw, cars: slotCars };
}
