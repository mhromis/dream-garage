// Scoring config loader + hand-rolled validator (no new deps). Keeps
// the config schema close to game-design section 7.

import type { Anchor } from "./curves";
import type { CombinerKind } from "./combiners";
import type { Tier } from "./coolness";

export type AttributeMethod = "curve" | "log_rarity" | "composite_quiet";
export type RarityGrain = "generation" | "trim";
export type GarageMode = "sum" | "weakest_link";
export type Direction = "normal" | "flipped";
export type Role = "core" | "supporting";

export interface PromptAttribute {
  id: string;
  method: AttributeMethod;
  curve?: string;              // only for method='curve'
  weight: number;
  direction: Direction;
  role: Role;
}

export interface UniversalOverrides {
  power_to_weight?: number;
  miles_per_year?: number;
  reliability?: number;
}

export interface Eligibility {
  catalog_body_in: string[] | null;
  year_min: number | null;
  year_max: number | null;
  required_tags: string[];
  fuel_type_in: string[] | null;
}

export interface Synergy {
  mechanic: "requirement" | "none";
  rule?: string;
}

export interface CoolnessConfig {
  tier_points: Record<Tier, number>;
  list_mix: "cool_only" | "quality_only" | "weighted_blend";
}

export interface LogBounds {
  N_min: number;
  N_max: number | null;              // null until calibrate-n-max fills it
  N_max_source: string;              // human/machine-readable source tag
}

export interface PromptConfig {
  prompt_id: string;
  title: string;
  blurb: string;
  scoring_version: string;
  scoring_version_created_at: string;
  budget: number;
  slots: number;
  opens_at: string | null;           // null in the shipped file; filled per challenge
  eligibility: Eligibility;
  attributes: PromptAttribute[];
  universal_overrides: UniversalOverrides;
  combiner: CombinerKind;
  rarity_grain: RarityGrain;
  coolness: CoolnessConfig;
  synergy: Synergy;
  garage_mode: GarageMode;
  log_bounds: LogBounds;
  anchors: Record<string, Anchor[]>;
  color_family_table: Record<string, number>;
}

function fail(path: string, msg: string): never {
  throw new Error(`prompt_config_invalid: ${path} ${msg}`);
}
function obj(v: unknown, path: string): Record<string, unknown> {
  if (v == null || typeof v !== "object" || Array.isArray(v)) fail(path, "must be object");
  return v as Record<string, unknown>;
}
function str(v: unknown, path: string): string {
  if (typeof v !== "string") fail(path, "must be string");
  return v;
}
function strOrNull(v: unknown, path: string): string | null {
  if (v === null) return null;
  if (typeof v === "string") return v;
  fail(path, "must be string or null");
}
function num(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(path, "must be number");
  return v;
}
function numOrNull(v: unknown, path: string): number | null {
  if (v === null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  fail(path, "must be number or null");
}
function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, "must be array");
  return v;
}
function arrOrNull(v: unknown, path: string): unknown[] | null {
  if (v === null) return null;
  return arr(v, path);
}

function parseAnchors(v: unknown, path: string): Anchor[] {
  const a = arr(v, path);
  const out: Anchor[] = [];
  for (let i = 0; i < a.length; i++) {
    const row = arr(a[i], `${path}[${i}]`);
    if (row.length !== 2) fail(`${path}[${i}]`, "must be [raw, score]");
    out.push([num(row[0], `${path}[${i}][0]`), num(row[1], `${path}[${i}][1]`)]);
  }
  // Anchors must be strictly monotonic in raw value (either direction).
  // That lets lower-is-better curves like power-to-weight be written in
  // their natural order (big-to-small raw).
  let dir: "asc" | "desc" | null = null;
  for (let i = 1; i < out.length; i++) {
    const d = out[i][0] - out[i - 1][0];
    if (d === 0) fail(path, `anchors must be strictly monotonic at index ${i}`);
    const step = d > 0 ? "asc" : "desc";
    if (dir == null) dir = step;
    else if (dir !== step) fail(path, `anchors must be strictly monotonic (change of direction) at index ${i}`);
  }
  return out;
}

export function parsePromptConfig(raw: unknown): PromptConfig {
  const r = obj(raw, "root");

  const attrs = arr(r.attributes, "attributes").map((a, i): PromptAttribute => {
    const o = obj(a, `attributes[${i}]`);
    const method = str(o.method, `attributes[${i}].method`) as AttributeMethod;
    if (method !== "curve" && method !== "log_rarity" && method !== "composite_quiet") {
      fail(`attributes[${i}].method`, `unknown method ${method}`);
    }
    const dir = str(o.direction, `attributes[${i}].direction`) as Direction;
    if (dir !== "normal" && dir !== "flipped") fail(`attributes[${i}].direction`, "normal|flipped");
    const role = str(o.role, `attributes[${i}].role`) as Role;
    if (role !== "core" && role !== "supporting") fail(`attributes[${i}].role`, "core|supporting");
    return {
      id: str(o.id, `attributes[${i}].id`),
      method,
      curve: typeof o.curve === "string" ? o.curve : undefined,
      weight: num(o.weight, `attributes[${i}].weight`),
      direction: dir, role,
    };
  });

  const elig = obj(r.eligibility, "eligibility");
  const eligibility: Eligibility = {
    catalog_body_in: (arrOrNull(elig.catalog_body_in, "eligibility.catalog_body_in") as string[] | null),
    year_min: numOrNull(elig.year_min, "eligibility.year_min"),
    year_max: numOrNull(elig.year_max, "eligibility.year_max"),
    required_tags: (arr(elig.required_tags, "eligibility.required_tags") as string[]),
    fuel_type_in: (arrOrNull(elig.fuel_type_in, "eligibility.fuel_type_in") as string[] | null),
  };

  const over = obj(r.universal_overrides, "universal_overrides");
  const universal: UniversalOverrides = {};
  for (const k of ["power_to_weight", "miles_per_year", "reliability"] as const) {
    if (over[k] !== undefined) universal[k] = num(over[k], `universal_overrides.${k}`);
  }

  const cb = str(r.combiner, "combiner") as CombinerKind;
  if (cb !== "sum" && cb !== "geometric") fail("combiner", "sum|geometric");
  const rg = str(r.rarity_grain, "rarity_grain") as RarityGrain;
  if (rg !== "generation" && rg !== "trim") fail("rarity_grain", "generation|trim");
  const gm = str(r.garage_mode, "garage_mode") as GarageMode;
  if (gm !== "sum" && gm !== "weakest_link") fail("garage_mode", "sum|weakest_link");

  const coolnessRaw = obj(r.coolness, "coolness");
  const tps = obj(coolnessRaw.tier_points, "coolness.tier_points");
  const tierPoints = {
    Icon: num(tps.Icon, "coolness.tier_points.Icon"),
    Enthusiast: num(tps.Enthusiast, "coolness.tier_points.Enthusiast"),
    Interesting: num(tps.Interesting, "coolness.tier_points.Interesting"),
    Ordinary: num(tps.Ordinary, "coolness.tier_points.Ordinary"),
  };
  const lm = str(coolnessRaw.list_mix, "coolness.list_mix");
  if (lm !== "cool_only" && lm !== "quality_only" && lm !== "weighted_blend") {
    fail("coolness.list_mix", "unknown");
  }
  const coolness: CoolnessConfig = { tier_points: tierPoints, list_mix: lm };

  const syn = obj(r.synergy, "synergy");
  const mech = str(syn.mechanic, "synergy.mechanic");
  if (mech !== "requirement" && mech !== "none") fail("synergy.mechanic", "requirement|none");
  const synergy: Synergy = { mechanic: mech, rule: typeof syn.rule === "string" ? syn.rule : undefined };

  const lb = obj(r.log_bounds, "log_bounds");
  const log_bounds: LogBounds = {
    N_min: num(lb.N_min, "log_bounds.N_min"),
    N_max: numOrNull(lb.N_max, "log_bounds.N_max"),
    N_max_source: str(lb.N_max_source, "log_bounds.N_max_source"),
  };

  const anchorsRaw = obj(r.anchors, "anchors");
  const anchors: Record<string, Anchor[]> = {};
  for (const k of Object.keys(anchorsRaw)) anchors[k] = parseAnchors(anchorsRaw[k], `anchors.${k}`);

  const colorTblRaw = obj(r.color_family_table, "color_family_table");
  const color_family_table: Record<string, number> = {};
  for (const k of Object.keys(colorTblRaw)) color_family_table[k] = num(colorTblRaw[k], `color_family_table.${k}`);

  return {
    prompt_id: str(r.prompt_id, "prompt_id"),
    title: str(r.title, "title"),
    blurb: str(r.blurb, "blurb"),
    scoring_version: str(r.scoring_version, "scoring_version"),
    scoring_version_created_at: str(r.scoring_version_created_at, "scoring_version_created_at"),
    budget: num(r.budget, "budget"),
    slots: num(r.slots, "slots"),
    opens_at: strOrNull(r.opens_at, "opens_at"),
    eligibility,
    attributes: attrs,
    universal_overrides: universal,
    combiner: cb,
    rarity_grain: rg,
    coolness,
    synergy,
    garage_mode: gm,
    log_bounds,
    anchors,
    color_family_table,
  };
}
