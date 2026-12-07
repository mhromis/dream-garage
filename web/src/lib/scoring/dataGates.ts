// Data rules (game-design 6, D51). Pure helpers used by car scoring
// and by the dev score page.

export interface MilesFacts {
  miles: number | null;
  model_year: number | null;
}

export interface MilesVerdict {
  verified: boolean;                // false = "unverified"; caller may treat as missing
  reason?: "mod_rollover" | "implausible_miles" | "mpy_low" | "mpy_high" | "ok";
}

// Vehicle age [Default]: max(1, current_year - model_year + 1). We
// treat the model year itself as "year 1" so a brand-new car isn't
// divided by zero and a one-mile listing still counts as a low-mpy
// outlier. Listings don't carry how long the current owner kept the
// car, so owned_years isn't used.
export function vehicleAge(model_year: number, now: Date = new Date()): number {
  const y = now.getUTCFullYear();
  return Math.max(1, y - model_year + 1);
}

// Miles per year: the canonical formula used by both verifyMiles below
// and by the miles_per_year universal attribute (populated in commit
// 6's adapter). Returns null when the inputs needed to compute it are
// missing.
export function milesPerYear(
  miles: number | null, model_year: number | null, now: Date = new Date(),
): number | null {
  if (miles == null || model_year == null) return null;
  return miles / vehicleAge(model_year, now);
}

// Game-design 6.5 rules. Returned "verified=false" is advisory; a
// prompt where miles is core treats unverified miles as missing.
// `now` is injected for deterministic tests.
export function verifyMiles(f: MilesFacts, now: Date = new Date()): MilesVerdict {
  const { miles, model_year } = f;
  if (miles == null) return { verified: false, reason: "implausible_miles" };
  // 5-digit odometer rollover: pre-1990 cars with miles < 100k.
  if (model_year != null && model_year < 1990 && miles < 100_000) {
    return { verified: false, reason: "mod_rollover" };
  }
  // Implausible miles-per-year, using the shared age formula so this
  // rule and the miles_per_year universal attribute never disagree on
  // what a car's mpy is.
  const mpy = milesPerYear(miles, model_year, now);
  if (mpy != null) {
    if (mpy < 1_000) return { verified: false, reason: "mpy_low" };
    if (mpy > 50_000) return { verified: false, reason: "mpy_high" };
  }
  return { verified: true, reason: "ok" };
}

// Fill chain for a supporting value: listing -> variant -> generation.
// Returns the first non-null layer and a source tag. If every layer is
// null, returns the default (40) with "est" source per D51.
export interface Layered<T> {
  listing?: T | null;
  variant?: T | null;
  generation?: T | null;
}

export interface FillResult<T> {
  value: T | null;
  source: "listing" | "variant" | "generation" | "none";
  missing: boolean;
}

export function fillSupporting<T>(l: Layered<T>): FillResult<T> {
  if (l.listing  != null) return { value: l.listing,    source: "listing",    missing: false };
  if (l.variant  != null) return { value: l.variant,    source: "variant",    missing: false };
  if (l.generation != null) return { value: l.generation, source: "generation", missing: false };
  return { value: null, source: "none", missing: true };
}
