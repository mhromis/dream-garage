// effectivePrice: the one price rule for a car. The listing page's price
// when there is one, otherwise the price Verify got from the provider.
// The card, the budget meter and the scoring budget check (D47) all
// use it, so the meter sums exactly the prices the cards show.

import type { Car } from "./types";

export interface EffectivePrice {
  value: number | null;
  from: "page" | "verified" | null;
}

export function effectivePrice(car: Pick<Car, "price" | "verifiedPrice">): EffectivePrice {
  const page = car.price?.value;
  if (page !== null && page !== undefined && Number.isFinite(page)) return { value: page, from: "page" };
  const ver = car.verifiedPrice?.value;
  if (ver !== null && ver !== undefined && Number.isFinite(ver)) return { value: ver, from: "verified" };
  return { value: null, from: null };
}

