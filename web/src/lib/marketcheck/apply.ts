// Apply a VerifyResult to a Car. Pure — no I/O. The route handler
// returns this patch to the client, which then PUTs the updated
// garage through /api/garage.
//
// Rule:
//   verified = (last_seen within 7 days of `now`) AND
//              (|mcPrice - pagePrice| / pagePrice <= 5%)
//   For a VIN-only car (no page price), use mcPrice; verified iff
//   last_seen within 7 days.
//   On a mismatch >5%, add "price_mismatch" to errors and leave the
//   page price unchanged.

import type { Car, Field } from "../car/types";
import type { VerifyResult } from "./types";

export const PRICE_TOLERANCE = 0.05;
export const FRESH_DAYS = 7;

function daysBetween(aIso: string, nowMs: number): number {
  const t = Date.parse(aIso + (aIso.length === 10 ? "T00:00:00Z" : ""));
  if (!Number.isFinite(t)) return Infinity;
  return (nowMs - t) / (1000 * 60 * 60 * 24);
}

export interface PricePatch {
  priceVerified: boolean;
  verifiedPrice: Field<number>;
  verifiedBy: Field<string>;
  lastSeen: Field<string>;
  errorsToAdd: string[];
  errorsToRemove: string[];     // clear a stale "price_mismatch" if the new check agrees
  // The listing's exterior color from Verify, set only when the page gave
  // no color (page color wins). Drives the render color via the
  // existing color map (carimage/colorMap).
  color?: Field<string>;
}

export function buildPricePatch(
  car: Car,
  verify: VerifyResult,
  now: Date = new Date(),
): PricePatch {
  const patch = buildPriceOnly(car, verify, now);
  const rec = verify.record;
  const pageColor = car.color?.value;
  if (rec?.exteriorColor && (pageColor === null || pageColor === undefined || pageColor === "")) {
    const source = rec.endpoint === "active" ? "marketcheck_active" : "marketcheck_history";
    patch.color = { value: rec.exteriorColor, source, verified: false };
  }
  return patch;
}

function buildPriceOnly(
  car: Car,
  verify: VerifyResult,
  now: Date,
): PricePatch {
  const base: PricePatch = {
    priceVerified: car.priceVerified,
    verifiedPrice: car.verifiedPrice,
    verifiedBy: car.verifiedBy,
    lastSeen: car.lastSeen,
    errorsToAdd: [],
    errorsToRemove: ["price_mismatch"],
  };

  // An inactive listing (only Marketcheck's history endpoint has it)
  // can never be "verified". Keep the record visible, but priceVerified
  // stays false.
  if (verify.listingInactive && verify.record) {
    const rec = verify.record;
    const endpointSource = rec.endpoint === "active" ? "marketcheck_active" : "marketcheck_history";
    return {
      ...base,
      priceVerified: false,
      verifiedPrice: { value: rec.price, source: endpointSource, verified: false },
      verifiedBy: { value: rec.endpoint, source: endpointSource, verified: false },
      lastSeen: { value: rec.lastSeen, source: endpointSource, verified: false },
      errorsToAdd: [],
      errorsToRemove: [],
    };
  }

  const rec = verify.record;
  if (!rec) {
    // No Marketcheck record at all.
    return {
      ...base,
      priceVerified: false,
      verifiedPrice: { value: null, source: "marketcheck_no_match", verified: false },
      verifiedBy: { value: null, source: "marketcheck_no_match", verified: false },
      lastSeen: { value: null, source: "marketcheck_no_match", verified: false },
      errorsToRemove: [],   // keep whatever errors were there; we didn't get a new answer
    };
  }

  const nowMs = now.getTime();
  const fresh = rec.lastSeen != null && daysBetween(rec.lastSeen, nowMs) <= FRESH_DAYS;
  const mcPrice = rec.price;
  const pagePrice = car.price.value;

  const endpointSource = rec.endpoint === "active" ? "marketcheck_active" : "marketcheck_history";
  const verifiedBy: Field<string> = { value: rec.endpoint, source: endpointSource, verified: false };
  const lastSeen: Field<string> = { value: rec.lastSeen, source: endpointSource, verified: false };
  const verifiedPrice: Field<number> = { value: mcPrice, source: endpointSource, verified: false };

  if (pagePrice == null) {
    // VIN-only car: Marketcheck IS the price. Verified iff fresh.
    return {
      ...base,
      priceVerified: fresh && mcPrice != null,
      verifiedPrice,
      verifiedBy,
      lastSeen,
      errorsToAdd: [],
    };
  }

  if (mcPrice == null) {
    return {
      ...base,
      priceVerified: false,
      verifiedPrice,
      verifiedBy,
      lastSeen,
      errorsToAdd: [],
    };
  }

  const diffRatio = Math.abs(mcPrice - pagePrice) / Math.max(1, pagePrice);
  const withinTolerance = diffRatio <= PRICE_TOLERANCE;

  if (!withinTolerance) {
    return {
      ...base,
      priceVerified: false,
      verifiedPrice,
      verifiedBy,
      lastSeen,
      errorsToAdd: ["price_mismatch"],
      errorsToRemove: [],
    };
  }

  return {
    ...base,
    priceVerified: fresh,
    verifiedPrice,
    verifiedBy,
    lastSeen,
    errorsToAdd: [],
  };
}

export function applyPatch(car: Car, patch: PricePatch): Car {
  const nextErrors = car.errors.filter((e) => !patch.errorsToRemove.includes(e));
  for (const e of patch.errorsToAdd) if (!nextErrors.includes(e)) nextErrors.push(e);
  return {
    ...car,
    priceVerified: patch.priceVerified,
    verifiedPrice: patch.verifiedPrice,
    verifiedBy: patch.verifiedBy,
    lastSeen: patch.lastSeen,
    ...(patch.color ? { color: patch.color } : {}),
    errors: nextErrors,
  };
}
