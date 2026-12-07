// Adapter: Car + catalog hit + commonness snapshot -> ScoreCarInput.
//
// All HP / curb-weight / spec-fact values come from the variant row
// (the D52 / D54 / D55-resolved catalog values), never from v0.1's
// raw-vPIC car.horsepower / car.curbWeight. A vPIC "258 hp" for the
// 2006 Cayman S is still on the Car object; the catalog fix moved it
// to 295 hp via the D52 cross-check, and the adapter reads 295.
//
// "est." comes from the variant's provenance: a field whose entry has
// source === "ai_web_estimate" is estimated. Falling back to EPA or
// vPIC is not estimated.

import type { Car } from "../car/types";
import { effectivePrice } from "../car/price";
import type { CatalogVariant } from "../catalog/types";
import type { ScoreCarInput } from "./breakdown";
import { milesPerYear } from "./dataGates";
import type { Body, EngineLayout, Aspiration } from "./tables";

type Drivetrain = "rwd" | "fwd" | "awd" | "4wd";
const DRIVETRAIN_SET = new Set(["rwd", "fwd", "awd", "4wd"]);

type Prov = Record<string, { source?: unknown } | undefined>;

function provSourceOf(p: unknown, key: string): string | null {
  if (!p || typeof p !== "object") return null;
  const row = (p as Prov)[key];
  if (!row || typeof row !== "object") return null;
  const s = (row as { source?: unknown }).source;
  return typeof s === "string" ? s : null;
}

function isEstimated(variant: CatalogVariant, key: string): boolean {
  return provSourceOf(variant.provenance, key) === "ai_web_estimate";
}

function normalizeLayout(s: string | null): EngineLayout | null {
  if (!s) return null;
  const t = s.toLowerCase();
  if (t === "inline" || t === "v" || t === "flat" || t === "rotary"
      || t === "w" || t === "none" || t === "unknown") return t;
  return null;
}
function normalizeAspiration(s: string | null): Aspiration | null {
  if (!s) return null;
  const t = s.toLowerCase();
  if (t === "na" || t === "turbo" || t === "supercharged" || t === "twincharged"
      || t === "none" || t === "unknown") return t;
  return null;
}
function normalizeDrivetrainOut(s: string | null): Drivetrain | null {
  if (!s) return null;
  const t = s.toLowerCase();
  return DRIVETRAIN_SET.has(t) ? (t as Drivetrain) : null;
}

export interface CommonnessLike {
  activeCount: number;
  status: "ok" | "suspect_zero";
}

export interface AdapterInput {
  car: Car;
  variant: CatalogVariant;
  generationId: number | null;
  commonness: CommonnessLike | null;
  now?: Date;
}

export function toScoreCarInput(a: AdapterInput): ScoreCarInput {
  const { car, variant, commonness } = a;
  const now = a.now ?? new Date();

  // commonness: suspect_zero -> treated as missing (game-design 6.5).
  const n = commonness && commonness.status === "ok" ? commonness.activeCount : null;

  // Color comes from the listing; VIN-only submissions have no listing
  // color, so it may be null (supporting -> 40 est. inside scoreCar).
  const color = car.color?.value ?? null;

  // Model year from the listing side -- the catalog variant's `year`
  // is the model year, so prefer the variant's.
  const modelYear = variant.year ?? car.year?.value ?? null;

  const miles = car.miles?.value ?? null;
  const mpy = milesPerYear(miles, modelYear, now);

  return {
    variant_id: variant.id,
    generation_id: a.generationId,
    price: effectivePrice(car).value,   // page price, else Verify price
    body: (variant.body as Body | null) ?? null,
    drivetrain: normalizeDrivetrainOut(variant.drivetrain),
    aspiration: normalizeAspiration(variant.aspiration),
    engine_configuration: normalizeLayout(variant.engine_configuration),
    cylinders: variant.cylinders,
    transmissions_available: variant.transmissions_available,
    horsepower: variant.horsepower,
    horsepower_estimated: isEstimated(variant, "horsepower"),
    curb_weight_lb: variant.curb_weight_lb,
    curb_weight_estimated: isEstimated(variant, "curb_weight_lb"),
    miles, model_year: modelYear, miles_per_year: mpy,
    color_raw: color,
    commonness_n: n,
    // v1: no defining-trim lookup, no cool-list ingestion.
    definingTrim: false,
    coolLists: 0,
  };
}
