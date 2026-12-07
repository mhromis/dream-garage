import { summarize } from "../format";
import { describe, expect, it } from "vitest";
import { orchestrateGarageScore } from "../scoreGarage";
import type { PromptConfig } from "../../scoring/config";
import type { CatalogStore, CommonnessSnapshotRow } from "../../catalog/store";
import type { Car } from "../../car/types";
import type { CatalogBlock } from "../../car/types";
import type { Slot } from "../types";
import type { CatalogVariant, CatalogGeneration } from "../../catalog/types";

const NOW = new Date("2026-11-16T00:00:00Z");

// Minimal fake prompt config for the orchestrator -- the combiner and
// anchors need to exist but we only care about ordering + slot-index
// alignment here.
const CFG: PromptConfig = {
  prompt_id: "test", scoring_version: "v1", budget: 1_000_000, slots: 3,
  opens_at: null,
  combiner: "sum",
  rarity_grain: "generation",
  log_bounds: { N_min: 30, N_max: 32119, N_max_source: "test" },
  universal_overrides: {},
  attributes: [
    { id: "performance", method: "curve", curve: "power_to_weight", weight: 45, direction: "normal", role: "core" },
    { id: "rarity", method: "log_rarity", weight: 20, direction: "normal", role: "core" },
  ],
  anchors: {
    power_to_weight: [[0.03, 0], [0.15, 100]],
    miles_per_year: [[0, 100], [50000, 0]],
  },
  eligibility: {
    catalog_body_in: ["coupe", "sedan"],
    year_min: null, year_max: null, required_tags: [], fuel_type_in: null,
  },
  synergy: { mechanic: "requirement", rule: "three_different_generations", applied: true },
} as unknown as PromptConfig;

function variant(id: number, gid: number): CatalogVariant {
  return {
    id, generation_id: gid, year: 2015, trim: "S", phase: null,
    body: "coupe", doors: 2, drivetrain: "rwd", fuel_type: "gasoline",
    engine: "", cylinders: 6, displacement_l: 3.4, horsepower: 300, curb_weight_lb: 3000,
    chassis_code: null, transmissions_available: ["M6"],
    engine_configuration: "flat", aspiration: "na",
    provenance: {
      horsepower: { source: "epa_test_car_list", confidence: "medium" },
      curb_weight_lb: { source: "epa_test_car_list", confidence: "medium" },
    },
  };
}

function gen(id: number): CatalogGeneration {
  return { id, make: "", model_family: "", generation_code: `G${id}`, generation_name: null,
           year_start: 2010, year_end: 2020, provenance: {} };
}

function filled(gid: number, variantId: number, price = 25000): Slot {
  const catalog: CatalogBlock = {
    read_at: "2026-11-16T00:00:00Z",
    variant_id: variantId,
    read: { kind: "hit", variant: variant(variantId, gid), generation: gen(gid) },
  } as unknown as CatalogBlock;
  const f = <T>(v: T | null) => ({ value: v, source: "", verified: false });
  const car: Car = {
    vin: "1".repeat(17),
    intakeMode: "link", originalInput: "", finalLink: "",
    year: f(2015), make: f("X"), model: f("Y"), trim: f("S"), bodyStyle: f("Coupe"),
    engine: f(""), horsepower: f(300), drivetrain: f("rwd"), transmission: f("Manual"),
    displacementL: f(3.4), cylinders: f(6),
    fuelEconomyCity: f(20), fuelEconomyHwy: f(28), fuelEconomyCombined: f(23),
    price: f(price), miles: f(50000), color: f("Red"), title: f(""), sourceSite: f(""),
    priceVerified: true, verifiedPrice: f(price), verifiedBy: f("active"), lastSeen: f("2026-11-16"),
    recallCount: f(0), recallCampaigns: [], recallsByName: [], crashRating: f(""),
    catalog, errors: [],
  };
  return { kind: "filled", originalInput: "", car };
}

function snapshot(gid: number, n: number, as_of: string, id: number): CommonnessSnapshotRow {
  return {
    id, query_make: "", query_model: "", query_trim: null, year_min: null, year_max: null,
    generation_id: gid, variant_id: null, active_count: n, status: "ok",
    source: "marketcheck", as_of,
  };
}

function storeOf(snaps: Record<number, CommonnessSnapshotRow[]>): CatalogStore {
  return {
    async getVinPattern() { throw new Error("u"); },
    async getVariants() { throw new Error("u"); },
    async getGeneration() { throw new Error("u"); },
    async listGenerationsByMake() { throw new Error("u"); },
    async listVariantsByGeneration() { throw new Error("u"); },
    async insertGenerationIgnore() { throw new Error("u"); },
    async insertVariantIgnore() { throw new Error("u"); },
    async insertVinPatternIgnore() { throw new Error("u"); },
    async findLatestCommonnessByGeneration() { return null; },
    async findLatestCommonnessByQuery() { return null; },
    async findCommonnessByQueryAndDate() { return null; },
    async listCommonnessSnapshotsByGeneration(gid: number) {
      return snaps[gid] ?? [];
    },
    async insertCommonnessIgnore() { throw new Error("u"); },
  };
}

describe("orchestrateGarageScore", () => {
  it("aligns cars[] to slot indices (empty / no-catalog slots -> null)", async () => {
    const slots: Slot[] = [null, filled(1, 100), filled(2, 101)];
    const store = storeOf({
      1: [snapshot(1, 500, "2026-11-01", 1)],
      2: [snapshot(2, 1000, "2026-11-01", 2)],
    });
    const r = await orchestrateGarageScore(slots, "2026-11-16", store, () => CFG, "test", NOW);
    expect(r.cars[0]).toBeNull();
    expect(r.cars[1]).not.toBeNull();
    expect(r.cars[2]).not.toBeNull();
  });

  it("populates per-car snapshot_used and respects opens_at per slot", async () => {
    // Three slots, three generations, three different snapshots.
    const slots: Slot[] = [filled(1, 100), filled(2, 200), filled(3, 300)];
    const store = storeOf({
      1: [snapshot(1, 500, "2026-10-01", 10)],
      2: [snapshot(2, 800, "2026-11-01", 20)],
      3: [snapshot(3, 1200, "2026-11-10", 30)],
    });
    const r = await orchestrateGarageScore(slots, "2026-11-16", store, () => CFG, "test", NOW);
    expect(r.cars[0]?.snapshot_used?.id).toBe(10);
    expect(r.cars[1]?.snapshot_used?.id).toBe(20);
    expect(r.cars[2]?.snapshot_used?.id).toBe(30);
    // Garage-level field is deprecated and always null.
    expect(r.snapshot_used).toBeNull();
  });

  it("per-slot pickSnapshot respects opens_at (latest <= opens_at wins over a future row)", async () => {
    const slots: Slot[] = [filled(1, 100), null, null];
    const old = snapshot(1, 500, "2026-10-01", 10);
    const future = snapshot(1, 700, "2026-12-01", 11);
    const store = storeOf({ 1: [old, future] });
    const r = await orchestrateGarageScore(slots, "2026-11-16", store, () => CFG, "test", NOW);
    expect(r.cars[0]?.snapshot_used?.id).toBe(10);
  });

  // D51: a filled slot without a catalog hit is not a dropped slot.
  // It becomes a scoring input so its price counts toward the budget,
  // and the car is ineligible with reason "not_in_catalog".
  function missSlot(price: number): Slot {
    const f = <T>(v: T | null) => ({ value: v, source: "", verified: false });
    const miss: CatalogBlock = {
      read_at: "2026-11-16T00:00:00Z", variant_id: null,
      read: { kind: "miss" },
    } as unknown as CatalogBlock;
    const car: Car = {
      vin: "2".repeat(17),
      intakeMode: "vin", originalInput: "", finalLink: "",
      year: f(2015), make: f(""), model: f(""), trim: f(""), bodyStyle: f(""),
      engine: f(""), horsepower: f(null), drivetrain: f(null), transmission: f(""),
      displacementL: f(null), cylinders: f(null),
      fuelEconomyCity: f(null), fuelEconomyHwy: f(null), fuelEconomyCombined: f(null),
      price: f(price), miles: f(60000), color: f(null), title: f(""), sourceSite: f(""),
      priceVerified: false, verifiedPrice: f(price), verifiedBy: f("active"), lastSeen: f("2026-11-16"),
      recallCount: f(null), recallCampaigns: [], recallsByName: [], crashRating: f(""),
      catalog: miss, errors: [],
    };
    return { kind: "filled", originalInput: "", car };
  }

  it("miss slot: ineligible with reason 'not_in_catalog' and price counts toward budget", async () => {
    const slots: Slot[] = [missSlot(12000), null, null];
    const r = await orchestrateGarageScore(slots, "2026-11-16", storeOf({}), () => CFG, "test", NOW);
    expect(r.cars[0]).not.toBeNull();
    expect(r.cars[0]?.eligible).toBe(false);
    expect(r.cars[0]?.ineligible_reason).toBe("not_in_catalog");
    expect(r.cars[0]?.car_score).toBe(0);
    expect(r.cars[0]?.snapshot_used).toBeNull();
    expect(r.budget.spent).toBe(12000);
  });

  it("two hits + one miss over budget: spent sums all three, budget.over true, " +
     "valid false, invalid_reason bubbles from the miss (ineligible is checked before budget)", async () => {
    const smallBudgetCfg: PromptConfig = { ...CFG, budget: 35000 } as PromptConfig;
    const slots: Slot[] = [filled(1, 100, 15000), filled(2, 200, 15000), missSlot(10000)];
    const store = storeOf({
      1: [snapshot(1, 500, "2026-11-01", 1)],
      2: [snapshot(2, 1000, "2026-11-01", 2)],
    });
    const r = await orchestrateGarageScore(slots, "2026-11-16", store, () => smallBudgetCfg, "test", NOW);
    expect(r.budget.spent).toBe(40000);
    expect(r.budget.over).toBe(true);
    expect(r.valid).toBe(false);
    // scoreGarageCore checks !allEligible before overBudget, so the
    // garage-level reason is the miss car's "not_in_catalog", not
    // "over_budget". The budget.over flag drives the header's
    // over-budget warning independently.
    expect(r.invalid_reason).toBe("not_in_catalog");
  });

  it("three misses: spent includes all three; invalid_reason is 'not_in_catalog'", async () => {
    const slots: Slot[] = [missSlot(10000), missSlot(12000), missSlot(15000)];
    const r = await orchestrateGarageScore(slots, "2026-11-16", storeOf({}), () => CFG, "test", NOW);
    expect(r.budget.spent).toBe(37000);
    expect(r.cars.filter((c) => c != null && c.ineligible_reason === "not_in_catalog").length).toBe(3);
    expect(r.valid).toBe(false);
    expect(r.invalid_reason).toBe("not_in_catalog");
  });
});

describe("orchestrateGarageScore: budget sums the price each card shows", () => {
  // Today's garage: three catalog hits, no page price, Verify prices
  // only (one of them stale, so not priceVerified). Was $0.
  function verifyOnly(gid: number, vid: number, verified: number, fresh: boolean): Slot {
    const s = filled(gid, vid) as Extract<Slot, { kind: "filled" }>;
    s.car = {
      ...s.car,
      price: { value: null, source: "none", verified: false },
      verifiedPrice: { value: verified, source: "marketcheck_active", verified: false },
      priceVerified: fresh,
    };
    return s;
  }

  it("verified-only hits count their Verify price; spent matches summarize()", async () => {
    const slots: Slot[] = [verifyOnly(1, 11, 11990, true), verifyOnly(2, 21, 38171, true), verifyOnly(3, 31, 12540, false)];
    const r = await orchestrateGarageScore(slots, "2026-11-16", storeOf({}), () => CFG, "test", NOW);
    expect(r.budget.spent).toBe(11990 + 38171 + 12540);
    expect(r.budget.spent).toBe(summarize({ budget: null, slots }).overallTotal);
  });

  it("a page price wins over a Verify price, for hits and misses alike", async () => {
    const hit = filled(1, 11, 20000) as Extract<Slot, { kind: "filled" }>;
    hit.car = { ...hit.car, verifiedPrice: { value: 19000, source: "marketcheck_active", verified: false } };
    const r = await orchestrateGarageScore([hit, null, null], "2026-11-16", storeOf({}), () => CFG, "test", NOW);
    expect(r.budget.spent).toBe(20000);
  });
});
