import { describe, expect, it } from "vitest";
import { collectExistingVins, summarize, usd } from "../format";
import type { GarageState, FilledSlot } from "../types";
import type { Car, Field } from "../../car/types";

function makeCar(vin: string, price: number | null, verified: boolean): Car {
  const f = <T>(value: T | null, source = "s"): Field<T> => ({ value, source, verified: false });
  return {
    vin, intakeMode: "link", originalInput: "u", finalLink: "u",
    year: f(2020), make: f("Honda"), model: f("Civic"), trim: f("Type R"), bodyStyle: f("Hatch"),
    engine: f("K20C1"), horsepower: f(306), drivetrain: f("FWD"), transmission: f("Manual 6"),
    displacementL: f(2.0), cylinders: f(4),
    fuelEconomyCity: f(22), fuelEconomyHwy: f(28), fuelEconomyCombined: f(24),
    price: f(price), miles: f(10000), color: f("White"), title: f("x"), sourceSite: f("x"),
    priceVerified: verified,
    verifiedPrice: f<number>(null, "marketcheck_pending"),
    verifiedBy: f<string>(null, "marketcheck_pending"),
    lastSeen: f<string>(null, "marketcheck_pending"),
    recallCount: f(0), recallCampaigns: [], recallsByName: [],
    crashRating: f<string>(null, "nhtsa_safety_pending"),
    errors: [],
  };
}

function filled(car: Car): FilledSlot {
  return { kind: "filled", originalInput: "u", car };
}

describe("usd", () => {
  it("formats positive integers", () => {
    expect(usd(1234)).toBe("$1,234");
    expect(usd(47030)).toBe("$47,030");
  });
  it("returns 'unknown' for null/undefined/NaN", () => {
    expect(usd(null)).toBe("unknown");
    expect(usd(undefined)).toBe("unknown");
    expect(usd(Number.NaN)).toBe("unknown");
  });
});

describe("summarize", () => {
  it("returns zeros on an empty garage, no over/under", () => {
    const s = summarize({ budget: null, slots: [null, null, null] });
    expect(s).toEqual({
      filledCount: 0, verifiedTotal: 0, unverifiedTotal: 0, unknownPriceCount: 0,
      overallTotal: 0, budgetSet: false, budget: 0, overUnder: null,
    });
  });

  it("splits verified and unverified, omits unknown-price cars from totals", () => {
    const state: GarageState = {
      budget: 60000,
      slots: [
        filled(makeCar("A".repeat(17), 20000, true)),
        filled(makeCar("B".repeat(17), 30000, false)),
        filled(makeCar("C".repeat(17), null, false)),
      ],
    };
    const s = summarize(state);
    expect(s.verifiedTotal).toBe(20000);
    expect(s.unverifiedTotal).toBe(30000);
    expect(s.unknownPriceCount).toBe(1);
    expect(s.overallTotal).toBe(50000);
    expect(s.overUnder).toBe(10000);     // under by 10k
  });

  it("flags over-budget", () => {
    const state: GarageState = {
      budget: 10000,
      slots: [filled(makeCar("A".repeat(17), 20000, true)), null, null],
    };
    const s = summarize(state);
    expect(s.overUnder).toBe(-10000);
  });

  it("hides over/under when budget is null", () => {
    const state: GarageState = {
      budget: null,
      slots: [filled(makeCar("A".repeat(17), 20000, true)), null, null],
    };
    const s = summarize(state);
    expect(s.budgetSet).toBe(false);
    expect(s.overUnder).toBeNull();
  });
});

describe("collectExistingVins", () => {
  it("returns VINs from filled slots, excluding the given index", () => {
    const state: GarageState = {
      budget: null,
      slots: [
        filled(makeCar("1111111111111111A", 1, false)),
        filled(makeCar("2222222222222222B", 2, false)),
        null,
      ],
    };
    expect(collectExistingVins(state.slots, 1)).toEqual(new Set(["1111111111111111A"]));
    expect(collectExistingVins(state.slots, 0)).toEqual(new Set(["2222222222222222B"]));
    expect(collectExistingVins(state.slots)).toEqual(new Set(["1111111111111111A", "2222222222222222B"]));
  });
});

describe("summarize with Verify-only prices", () => {
  it("counts a Verify price when the page had none (G8: VERIFIED but $0 before)", () => {
    const g8 = makeCar("A".repeat(17), null, true);
    g8.verifiedPrice = { value: 38171, source: "marketcheck_active", verified: false };
    const state: GarageState = { budget: 45000, slots: [filled(g8), filled(makeCar("B".repeat(17), null, false)), null] };
    const s = summarize(state);
    expect(s.verifiedTotal).toBe(38171);
    expect(s.overallTotal).toBe(38171);
    expect(s.unknownPriceCount).toBe(1);
    expect(s.overUnder).toBe(45000 - 38171);
  });

  it("page price still wins over a Verify price", () => {
    const car = makeCar("A".repeat(17), 20000, false);
    car.verifiedPrice = { value: 19000, source: "marketcheck_active", verified: false };
    expect(summarize({ budget: null, slots: [filled(car), null, null] }).overallTotal).toBe(20000);
  });
});
