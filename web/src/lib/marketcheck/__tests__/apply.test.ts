// buildPricePatch applies the verify rule: last_seen within 7d AND
// price within 5%. VIN-only cars take the Marketcheck price;
// mismatches do not overwrite the page price.

import { describe, expect, it } from "vitest";
import { applyPatch, buildPricePatch, FRESH_DAYS, PRICE_TOLERANCE } from "../apply";
import type { Car, Field } from "../../car/types";
import type { VerifyResult } from "../types";

const NOW = new Date("2026-11-03T00:00:00Z");

function f<T>(value: T | null, source = "s"): Field<T> { return { value, source, verified: false }; }

function baseCar(overrides: Partial<Car> = {}): Car {
  const defaults: Car = {
    vin: "1ZVHT88S985136623",
    intakeMode: "link",
    originalInput: "u",
    finalLink: "u",
    year: f(2008), make: f("FORD"), model: f("Mustang"), trim: f(""), bodyStyle: f(""),
    engine: f(""), horsepower: f(500), drivetrain: f(""), transmission: f(""),
    displacementL: f(5.4), cylinders: f(8),
    fuelEconomyCity: f(0), fuelEconomyHwy: f(0), fuelEconomyCombined: f(0),
    price: f(47000, "intake_autotrader"),
    miles: f(9589, "intake_page"),
    color: f("Black"), title: f(""), sourceSite: f("autotrader"),
    priceVerified: false,
    verifiedPrice: f<number>(null, "marketcheck_pending"),
    verifiedBy: f<string>(null, "marketcheck_pending"),
    lastSeen: f<string>(null, "marketcheck_pending"),
    recallCount: f(0), recallCampaigns: [], recallsByName: [],
    crashRating: f<string>(null, "nhtsa_safety_pending"),
    errors: [],
  };
  return { ...defaults, ...overrides };
}

function verify(partial: Partial<VerifyResult["record"] & object> & { endpoint: "active" | "history"; listingInactive?: boolean }): VerifyResult {
  const rec = partial ? {
    vin: "V", price: null, miles: null, firstSeen: null, lastSeen: null,
    dealerName: null, listingUrl: null, sourceHost: null,
    ...partial,
  } : null;
  return {
    vin: "V", endpoint: partial.endpoint,
    record: rec,
    // Default: active -> active listing, history -> inactive listing.
    listingInactive: partial.listingInactive ?? partial.endpoint === "history",
    cached: false,
  };
}

describe("buildPricePatch", () => {
  it("verifies when price within 5% and last_seen within 7 days", () => {
    const car = baseCar();
    const r = buildPricePatch(car, verify({ endpoint: "active", price: 46800, lastSeen: "2026-10-30", listingInactive: false }), NOW);
    expect(r.priceVerified).toBe(true);
    expect(r.verifiedPrice.value).toBe(46800);
    expect(r.verifiedBy.value).toBe("active");
    expect(r.errorsToAdd).toEqual([]);
  });

  it("flags mismatch when price differs by more than 5% and does NOT overwrite page price", () => {
    const car = baseCar();
    const r = buildPricePatch(car, verify({ endpoint: "active", price: 52000, lastSeen: "2026-10-30", listingInactive: false }), NOW);
    expect(r.priceVerified).toBe(false);
    expect(r.verifiedPrice.value).toBe(52000);
    expect(r.errorsToAdd).toContain("price_mismatch");
  });

  it("verifies at exactly the 5% boundary", () => {
    const car = baseCar({ price: f(1000, "intake") });
    const atBoundary = 1000 * (1 + PRICE_TOLERANCE);
    const r = buildPricePatch(car, verify({ endpoint: "active", price: atBoundary, lastSeen: "2026-10-30", listingInactive: false }), NOW);
    expect(r.priceVerified).toBe(true);
    expect(r.errorsToAdd).toEqual([]);
  });

  it("does not verify when last_seen is older than 7 days", () => {
    const car = baseCar();
    // Force active+not-inactive to isolate the freshness rule.
    const v = verify({ endpoint: "active", price: 47000, lastSeen: "2026-09-01", listingInactive: false });
    const r = buildPricePatch(car, v, NOW);
    expect(r.priceVerified).toBe(false);
    expect(r.errorsToAdd).toEqual([]);   // staleness alone is not a mismatch
  });

  it("inactive listing can never verify, even when fresh and price matches", () => {
    const car = baseCar();
    const r = buildPricePatch(car, verify({ endpoint: "history", price: 47000, lastSeen: "2026-11-02" }), NOW);
    expect(r.priceVerified).toBe(false);
    expect(r.verifiedPrice.value).toBe(47000);
    expect(r.verifiedBy.value).toBe("history");
    expect(r.lastSeen.value).toBe("2026-11-02");
    // Inactive is informational, not a mismatch.
    expect(r.errorsToAdd).toEqual([]);
  });

  it("clears a stale price_mismatch when the new check agrees", () => {
    const car = baseCar({ errors: ["price_mismatch", "other"] });
    const r = buildPricePatch(car, verify({ endpoint: "active", price: 47000, lastSeen: "2026-10-30", listingInactive: false }), NOW);
    expect(r.errorsToRemove).toContain("price_mismatch");
    expect(r.errorsToAdd).toEqual([]);
  });

  it("VIN-only car (no page price) takes the Marketcheck price and verifies by freshness", () => {
    const car = baseCar({ price: f<number>(null, "none"), intakeMode: "vin" });
    const r = buildPricePatch(car, verify({ endpoint: "active", price: 47000, lastSeen: "2026-10-30", listingInactive: false }), NOW);
    expect(r.priceVerified).toBe(true);
    expect(r.verifiedPrice.value).toBe(47000);
  });

  it("VIN-only car with stale last_seen stays unverified even when a price is present", () => {
    const car = baseCar({ price: f<number>(null, "none"), intakeMode: "vin" });
    const r = buildPricePatch(car, verify({ endpoint: "history", price: 47000, lastSeen: "2026-01-01" }), NOW);
    expect(r.priceVerified).toBe(false);
    expect(r.verifiedPrice.value).toBe(47000);
  });

  it("no record at all leaves priceVerified false and clears nothing", () => {
    const car = baseCar({ errors: ["price_mismatch"] });
    const empty: VerifyResult = {
      vin: "V", endpoint: null, record: null, listingInactive: false, cached: false,
    };
    const r = buildPricePatch(car, empty, NOW);
    expect(r.priceVerified).toBe(false);
    expect(r.errorsToRemove).toEqual([]);
  });

  it("FRESH_DAYS=7 and PRICE_TOLERANCE=0.05", () => {
    // Guards against silent tuning.
    expect(FRESH_DAYS).toBe(7);
    expect(PRICE_TOLERANCE).toBeCloseTo(0.05, 10);
  });
});

describe("buildPricePatch exterior color", () => {
  it("fills car.color from the Verify listing when the page had no color", () => {
    const car = baseCar({ color: f<string>(null, "none") });
    const p = buildPricePatch(car, verify({ endpoint: "active", exteriorColor: "Liquid Red Metallic" }), NOW);
    expect(p.color).toEqual({ value: "Liquid Red Metallic", source: "marketcheck_active", verified: false });
    expect(applyPatch(car, p).color.value).toBe("Liquid Red Metallic");
  });
  it("page color wins", () => {
    const car = baseCar();   // color "Black"
    const p = buildPricePatch(car, verify({ endpoint: "active", exteriorColor: "Red" }), NOW);
    expect(p.color).toBeUndefined();
    expect(applyPatch(car, p).color.value).toBe("Black");
  });
  it("no Verify color -> no change (records cached before colors were kept)", () => {
    const car = baseCar({ color: f<string>(null, "none") });
    expect(buildPricePatch(car, verify({ endpoint: "history" }), NOW).color).toBeUndefined();
  });
});
