import { describe, expect, it } from "vitest";
import { verifyMiles, milesPerYear, vehicleAge, fillSupporting } from "../dataGates";

// Pin "today" for determinism. The real callers pass `new Date()`.
const TODAY = new Date("2026-11-16T00:00:00Z");

describe("vehicleAge (default: max(1, current_year - model_year + 1))", () => {
  it("current model year -> age 1", () => {
    expect(vehicleAge(2026, TODAY)).toBe(1);
  });
  it("2020 car in 2026 -> age 7", () => {
    expect(vehicleAge(2020, TODAY)).toBe(7);
  });
  it("2015 car in 2026 -> age 12", () => {
    expect(vehicleAge(2015, TODAY)).toBe(12);
  });
  it("future model year clamps at age 1 (never 0 or negative)", () => {
    expect(vehicleAge(2027, TODAY)).toBe(1);
  });
});

describe("milesPerYear", () => {
  it("miles / age", () => {
    expect(milesPerYear(60_000, 2018, TODAY)).toBeCloseTo(60_000 / 9, 6);
  });
  it("null miles or null model_year -> null", () => {
    expect(milesPerYear(null, 2020, TODAY)).toBeNull();
    expect(milesPerYear(60_000, null, TODAY)).toBeNull();
  });
});

describe("verifyMiles (game-design 6.5, mpy now uses vehicle age)", () => {
  it("null miles -> unverified implausible_miles", () => {
    expect(verifyMiles({ miles: null, model_year: 2010 }, TODAY).verified).toBe(false);
  });
  it("pre-1990 car with miles < 100k -> unverified mod_rollover", () => {
    const r = verifyMiles({ miles: 45_000, model_year: 1987 }, TODAY);
    expect(r.verified).toBe(false);
    expect(r.reason).toBe("mod_rollover");
  });
  it("pre-1990 car with miles >= 100k -> ok", () => {
    expect(verifyMiles({ miles: 180_000, model_year: 1987 }, TODAY).verified).toBe(true);
  });
  it("2020 car with 1 mile -> unverified mpy_low (mpy ~= 1/7)", () => {
    const r = verifyMiles({ miles: 1, model_year: 2020 }, TODAY);
    expect(r.verified).toBe(false);
    expect(r.reason).toBe("mpy_low");
  });
  it("2015 car with 999,999 miles -> unverified mpy_high (mpy ~83k)", () => {
    const r = verifyMiles({ miles: 999_999, model_year: 2015 }, TODAY);
    expect(r.verified).toBe(false);
    expect(r.reason).toBe("mpy_high");
  });
  it("2015 car with 100,000 miles -> verified (mpy ~8.3k)", () => {
    expect(verifyMiles({ miles: 100_000, model_year: 2015 }, TODAY).verified).toBe(true);
  });
  it("plausible modern car -> ok", () => {
    expect(verifyMiles({ miles: 60_000, model_year: 2018 }, TODAY).verified).toBe(true);
  });
  it("null model_year: cannot compute age -> mpy rule does not fire; passes if miles present", () => {
    expect(verifyMiles({ miles: 60_000, model_year: null }, TODAY).verified).toBe(true);
  });
});

describe("fillSupporting (listing -> variant -> generation)", () => {
  it("prefers listing", () => {
    const r = fillSupporting<number>({ listing: 5, variant: 10, generation: 15 });
    expect(r).toEqual({ value: 5, source: "listing", missing: false });
  });
  it("falls through to variant", () => {
    const r = fillSupporting<number>({ listing: null, variant: 10, generation: 15 });
    expect(r).toEqual({ value: 10, source: "variant", missing: false });
  });
  it("falls through to generation", () => {
    const r = fillSupporting<number>({ listing: null, variant: null, generation: 15 });
    expect(r).toEqual({ value: 15, source: "generation", missing: false });
  });
  it("all null -> missing", () => {
    const r = fillSupporting<number>({});
    expect(r).toEqual({ value: null, source: "none", missing: true });
  });
});
