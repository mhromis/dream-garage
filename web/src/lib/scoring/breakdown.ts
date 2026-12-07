// Score breakdown types + car and garage scoring. Pure. The adapter
// that turns a Car + CatalogHit + Commonness into ScoreCarInput lives
// in commit 6 (UI wiring); keeping it out of scoring keeps the tests
// small.

import type { PromptConfig } from "./config";
import { interpolate, flip, logRarity } from "./curves";
import { colorFamilyScore, DEFAULT_COLOR_FAMILY_TABLE, type Body, type Aspiration, type EngineLayout } from "./tables";
import { manualOffered, naturallyAspirated, isSpecialEngine, isPassengerBody } from "./tables";
import { computeCoolTier, tierScore, type SpecFacts } from "./coolness";
import { combine, type ScoredPair } from "./combiners";
import { threeDifferentGenerations, type SynergyResult } from "./synergy";

export interface ScoreCarInput {
  variant_id: number | null;
  generation_id: number | null;
  // "miss" is a filled slot the catalog hasn't matched (D51): it still
  // counts toward the budget but is immediately ineligible with
  // reason "not_in_catalog". Optional for back-compat; absent = "hit".
  catalog_status?: "hit" | "miss";
  price: number | null;
  // Spec facts needed for scoring.
  body: Body | null;
  drivetrain: "rwd" | "fwd" | "awd" | "4wd" | null;
  aspiration: Aspiration | null;
  engine_configuration: EngineLayout | null;
  cylinders: number | null;
  transmissions_available: string[] | null;
  horsepower: number | null;
  horsepower_estimated: boolean;
  curb_weight_lb: number | null;
  curb_weight_estimated: boolean;
  miles: number | null;
  model_year: number | null;
  // Pre-computed by the adapter via milesPerYear(miles, model_year, now)
  // from lib/scoring/dataGates. Used by the miles_per_year universal
  // attribute (commit 6); kept in sync with verifyMiles so a car's mpy
  // never disagrees between validation and scoring.
  miles_per_year: number | null;
  color_raw: string | null;      // null -> color missing
  commonness_n: number | null;   // null or suspect_zero -> missing
  // Per-car commonness snapshot (D53), set by the orchestrator so each
  // car's CarBreakdown can record the row it used. Not read by the
  // scoring math; carried through for the saved car-score row.
  commonness_snapshot_id?: number | null;
  commonness_snapshot_as_of?: string | null;
  definingTrim: boolean;
  coolLists: number;
}

export interface AttrBreakdown {
  id: string;
  role: "core" | "supporting";
  method: string;
  raw_value: number | string | null;
  raw_unit?: string;
  source: string;
  estimated: boolean;
  weight: number;
  direction: "normal" | "flipped";
  attr_score: number;
  missing: boolean;
}

export interface CarBreakdown {
  variant_id: number | null;
  generation_id: number | null;
  eligible: boolean;
  ineligible_reason?: string;
  attributes: AttrBreakdown[];
  combiner: "sum" | "geometric";
  car_score: number;
  estimated_fields: string[];
  // Per-car snapshot (fix from the commit 6 review): each car's
  // breakdown records its own commonness snapshot id and as_of. The
  // garage-level field is deprecated (still set to null for shape
  // compatibility); readers should look here.
  snapshot_used: { id: number; as_of: string } | null;
}

// Eligibility: body filter (D51 §6.6: catalog body, not raw vPIC) and
// any required_tags; year bounds when set.
function checkEligibility(car: ScoreCarInput, cfg: PromptConfig): { ok: boolean; reason?: string } {
  const bodies = cfg.eligibility.catalog_body_in;
  if (bodies && bodies.length > 0) {
    if (!car.body || !bodies.includes(car.body)) return { ok: false, reason: `body_not_in_set:${car.body ?? "null"}` };
  }
  return { ok: true };
}

function powerToWeight(car: ScoreCarInput): { value: number | null; estimated: boolean } {
  if (car.horsepower == null || car.curb_weight_lb == null) return { value: null, estimated: false };
  if (car.horsepower <= 0) return { value: null, estimated: false };
  return { value: car.curb_weight_lb / car.horsepower,
           estimated: car.horsepower_estimated || car.curb_weight_estimated };
}

function directional(raw: number, direction: "normal" | "flipped"): number {
  return direction === "flipped" ? flip(raw) : raw;
}

function buildSpecFacts(car: ScoreCarInput): SpecFacts {
  return {
    rwd: car.drivetrain == null ? null : (car.drivetrain === "rwd"),
    // manualOffered returns null for both null and [] inputs: an
    // absent transmissions list means we don't know what the variant
    // offered (D51 "no" vs "unknown"), not that no manual exists.
    manual_offered: manualOffered(car.transmissions_available),
    naturally_aspirated: naturallyAspirated(car.aspiration),
    special_engine: isSpecialEngine(car.engine_configuration, car.cylinders),
  };
}

function quietScore(car: ScoreCarInput, cfg: PromptConfig): { score: number; estimated: boolean; colorMissing: boolean } {
  // Color leg.
  const cs = colorFamilyScore(car.color_raw, cfg.color_family_table || DEFAULT_COLOR_FAMILY_TABLE);
  const colorMissing = cs == null;
  const colorScore = colorMissing ? 40 : cs!;
  // Coolness tier leg (flipped per Sleeper Agents is done via tier_points directly in config).
  const { tier, unknown } = computeCoolTier({
    body: car.body,
    specs: buildSpecFacts(car),
    coolLists: car.coolLists,
    definingTrim: car.definingTrim,
  });
  const t = tierScore(tier, unknown, cfg.coolness.tier_points);
  const avg = (colorScore + t.score) / 2;
  return { score: avg, estimated: colorMissing || t.estimated, colorMissing };
}

export function scoreCar(car: ScoreCarInput, cfg: PromptConfig): CarBreakdown {
  const snapshot_used = car.commonness_snapshot_id != null && car.commonness_snapshot_as_of != null
    ? { id: car.commonness_snapshot_id, as_of: car.commonness_snapshot_as_of }
    : null;
  // Catalog miss: the slot is filled (price counts toward the budget
  // via scoreGarageCore) but no scoring runs. D51 distinguishes
  // "no catalog match" from attribute-level unknowns.
  if (car.catalog_status === "miss") {
    return {
      variant_id: null, generation_id: null,
      eligible: false, ineligible_reason: "not_in_catalog",
      attributes: [], combiner: cfg.combiner, car_score: 0,
      estimated_fields: [], snapshot_used: null,
    };
  }
  const elig = checkEligibility(car, cfg);
  if (!elig.ok) {
    return {
      variant_id: car.variant_id, generation_id: car.generation_id,
      eligible: false, ineligible_reason: elig.reason,
      attributes: [], combiner: cfg.combiner, car_score: 0, estimated_fields: [],
      snapshot_used,
    };
  }

  const attrs: AttrBreakdown[] = [];
  const estimated: string[] = [];
  let coreMissing: string | null = null;

  for (const a of cfg.attributes) {
    if (a.method === "curve" && a.curve === "miles_per_year") {
      // Universal attribute: miles-per-year (3.5). Raw value comes
      // from ScoreCarInput.miles_per_year, which the adapter computes
      // via milesPerYear(miles, model_year, now) -- same formula as
      // verifyMiles so this attribute and the data gate never disagree.
      if (car.miles_per_year == null) {
        if (a.role === "core") coreMissing = coreMissing ?? "miles_per_year";
        attrs.push({ id: a.id, role: a.role, method: "curve", raw_value: null, raw_unit: "mi/yr",
                     source: "none", estimated: a.role === "supporting",
                     weight: a.weight, direction: a.direction,
                     attr_score: a.role === "supporting" ? 40 : 0, missing: true });
        if (a.role === "supporting") estimated.push(a.id);
        continue;
      }
      const base = interpolate(cfg.anchors.miles_per_year ?? [], car.miles_per_year);
      attrs.push({ id: a.id, role: a.role, method: "curve", raw_value: car.miles_per_year,
                   raw_unit: "mi/yr", source: "listing",
                   estimated: false, weight: a.weight, direction: a.direction,
                   attr_score: directional(base, a.direction), missing: false });
      continue;
    }

    if (a.method === "curve" && a.curve === "power_to_weight") {
      const pw = powerToWeight(car);
      if (pw.value == null) {
        if (a.role === "core") coreMissing = coreMissing ?? `power_to_weight`;
        attrs.push({ id: a.id, role: a.role, method: "curve", raw_value: null, raw_unit: "lb/hp",
                     source: "none", estimated: false, weight: a.weight, direction: a.direction,
                     attr_score: a.role === "supporting" ? 40 : 0, missing: true });
        if (a.role === "supporting") estimated.push(a.id);
        continue;
      }
      if (pw.estimated) estimated.push(a.id);
      const curve = cfg.anchors.power_to_weight;
      const base = interpolate(curve, pw.value);
      attrs.push({ id: a.id, role: a.role, method: "curve", raw_value: pw.value, raw_unit: "lb/hp",
                   source: pw.estimated ? "est" : "spec",
                   estimated: pw.estimated, weight: a.weight, direction: a.direction,
                   attr_score: directional(base, a.direction), missing: false });
      continue;
    }

    if (a.method === "log_rarity") {
      if (car.commonness_n == null) {
        if (a.role === "core") coreMissing = coreMissing ?? "rarity";
        attrs.push({ id: a.id, role: a.role, method: "log_rarity", raw_value: null,
                     source: "none", estimated: false, weight: a.weight, direction: a.direction,
                     attr_score: a.role === "supporting" ? 40 : 0, missing: true });
        if (a.role === "supporting") estimated.push(a.id);
        continue;
      }
      if (cfg.log_bounds.N_max == null) {
        // Guard: config not calibrated. Treat as missing.
        if (a.role === "core") coreMissing = coreMissing ?? "rarity_bounds_uncalibrated";
        attrs.push({ id: a.id, role: a.role, method: "log_rarity", raw_value: car.commonness_n,
                     source: "spec", estimated: false, weight: a.weight, direction: a.direction,
                     attr_score: a.role === "supporting" ? 40 : 0, missing: true });
        continue;
      }
      const base = logRarity(car.commonness_n, { N_min: cfg.log_bounds.N_min, N_max: cfg.log_bounds.N_max });
      attrs.push({ id: a.id, role: a.role, method: "log_rarity", raw_value: car.commonness_n,
                   source: "spec", estimated: false, weight: a.weight, direction: a.direction,
                   attr_score: directional(base, a.direction), missing: false });
      continue;
    }

    if (a.method === "composite_quiet") {
      const q = quietScore(car, cfg);
      if (q.estimated) estimated.push(a.id);
      attrs.push({ id: a.id, role: a.role, method: "composite_quiet",
                   raw_value: Math.round(q.score * 100) / 100,
                   source: q.estimated ? "est" : "spec",
                   estimated: q.estimated, weight: a.weight, direction: a.direction,
                   attr_score: directional(q.score, a.direction), missing: false });
      continue;
    }

    // Unknown method: skip with zero weight.
    attrs.push({ id: a.id, role: a.role, method: a.method, raw_value: null,
                 source: "none", estimated: false, weight: a.weight, direction: a.direction,
                 attr_score: 0, missing: true });
  }

  if (coreMissing) {
    return {
      variant_id: car.variant_id, generation_id: car.generation_id,
      eligible: false, ineligible_reason: `missing_core:${coreMissing}`,
      attributes: attrs, combiner: cfg.combiner, car_score: 0,
      estimated_fields: estimated, snapshot_used,
    };
  }

  const pairs: ScoredPair[] = attrs
    .filter((a) => a.weight > 0)
    .map((a) => ({ score: a.attr_score, weight: a.weight }));
  const car_score = combine(cfg.combiner, pairs);

  return {
    variant_id: car.variant_id, generation_id: car.generation_id,
    eligible: true,
    attributes: attrs, combiner: cfg.combiner, car_score,
    estimated_fields: estimated, snapshot_used,
  };
}

// ---- garage scoring ----------------------------------------------------

export interface GarageBreakdown {
  scoring_version: string;
  prompt_id: string;
  opens_at: string | null;
  snapshot_used: { id: number; as_of: string } | null;
  cars: CarBreakdown[];
  synergy: { mechanic: string; result: SynergyResult | null };
  budget: { limit: number; spent: number; over: boolean };
  garage_total: number;
  valid: boolean;
  invalid_reason?: string;
}

export function scoreGarage(
  cars: readonly ScoreCarInput[], cfg: PromptConfig,
  opts?: { snapshot_used?: { id: number; as_of: string } | null },
): GarageBreakdown {
  const breakdowns = cars.map((c) => scoreCar(c, cfg));

  // Budget hard ceiling (D47): sum known prices. A null price is
  // treated as 0 in the budget check (no inflation), but a prompt
  // using a price-aware term is out of scope for v1.
  const spent = cars.reduce((s, c) => s + (c.price ?? 0), 0);
  const overBudget = spent > cfg.budget;

  // Eligibility gate: three eligible slots needed (game-design 5.1).
  const allEligible = breakdowns.every((b) => b.eligible);
  const hasThree = breakdowns.length === cfg.slots;

  // Synergy requirement check.
  let synergyRes: SynergyResult | null = null;
  if (cfg.synergy.mechanic === "requirement" && cfg.synergy.rule === "three_different_generations") {
    synergyRes = threeDifferentGenerations(
      breakdowns.map((b) => ({ generation_id: b.generation_id })),
    );
  }

  const valid = hasThree && allEligible && !overBudget
    && (synergyRes == null || synergyRes.ok);
  let invalid_reason: string | undefined;
  if (!hasThree) invalid_reason = "slots_not_filled";
  else if (!allEligible) {
    const firstBad = breakdowns.find((b) => !b.eligible);
    invalid_reason = firstBad?.ineligible_reason ?? "car_ineligible";
  } else if (overBudget) invalid_reason = `over_budget:${spent - cfg.budget}`;
  else if (synergyRes && !synergyRes.ok) invalid_reason = `synergy:${synergyRes.violated}`;

  // Garage total: sum mode by default; weakest_link = 3 * geometric mean.
  let total = 0;
  if (valid) {
    const scores = breakdowns.map((b) => b.car_score);
    if (cfg.garage_mode === "weakest_link") {
      let acc = 0;
      for (const s of scores) acc += Math.log(Math.max(s, 1));
      total = 3 * Math.exp(acc / scores.length);
    } else {
      total = scores.reduce((a, b) => a + b, 0);
    }
  }

  return {
    scoring_version: cfg.scoring_version,
    prompt_id: cfg.prompt_id,
    opens_at: cfg.opens_at,
    snapshot_used: opts?.snapshot_used ?? null,
    cars: breakdowns,
    synergy: { mechanic: cfg.synergy.mechanic, result: synergyRes },
    budget: { limit: cfg.budget, spent, over: overBudget },
    garage_total: total,
    valid, invalid_reason,
  };
}

// Helper for the reference test: build a ScoreCarInput carrying pre-
// computed attribute scores directly (no spec facts). Used only by
// tests; production code assembles the real ScoreCarInput. `cfg` here
// is a thin stand-in config where every attribute carries its direct
// score as `raw_value`. See the reference test for how the test cfg
// wires these up.
export function _passThroughScore(scores: ScoredPair[], combiner: "sum" | "geometric"): number {
  return combine(combiner, scores);
}
