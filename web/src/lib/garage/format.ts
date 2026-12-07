// Pure helpers for formatting and summary math.

import { effectivePrice } from "../car/price";
import type { GarageState, Slot } from "./types";
import { isFilled } from "./types";

export function usd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "unknown";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function nullish<T>(v: T | null | undefined, fallback = "unknown"): T | string {
  return v === null || v === undefined || v === "" ? fallback : v;
}

export { effectivePrice, type EffectivePrice } from "../car/price";

export interface GarageSummary {
  filledCount: number;
  verifiedTotal: number;          // sum of priceVerified cars
  unverifiedTotal: number;        // sum of cars with a price but not verified
  unknownPriceCount: number;      // filled cars with neither a page nor a Verify price
  overallTotal: number;           // verified + unverified
  budgetSet: boolean;
  budget: number;                 // 0 if not set
  overUnder: number | null;       // budget - overallTotal; null when budget unset
}

export function summarize(state: GarageState): GarageSummary {
  let verifiedTotal = 0;
  let unverifiedTotal = 0;
  let unknownPriceCount = 0;
  let filledCount = 0;
  for (const slot of state.slots) {
    if (!isFilled(slot)) continue;
    filledCount++;
    const p = effectivePrice(slot.car).value;
    if (p === null) { unknownPriceCount++; continue; }
    if (slot.car.priceVerified) verifiedTotal += p;
    else unverifiedTotal += p;
  }
  const overallTotal = verifiedTotal + unverifiedTotal;
  const budgetSet = state.budget !== null && Number.isFinite(state.budget);
  const budget = budgetSet ? (state.budget as number) : 0;
  const overUnder = budgetSet ? budget - overallTotal : null;
  return {
    filledCount, verifiedTotal, unverifiedTotal, unknownPriceCount,
    overallTotal, budgetSet, budget, overUnder,
  };
}

export function collectExistingVins(slots: Slot[], exceptIndex?: number): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < slots.length; i++) {
    if (i === exceptIndex) continue;
    const s = slots[i];
    if (isFilled(s) && s.car.vin) out.add(s.car.vin.toUpperCase());
  }
  return out;
}
