import { describe, expect, it } from "vitest";
import { scoreCar, scoreGarage, type ScoreCarInput } from "../breakdown";
import { parsePromptConfig, type PromptConfig } from "../config";
import { readFileSync } from "node:fs";
import path from "node:path";

const CFG: PromptConfig = parsePromptConfig(JSON.parse(readFileSync(
  path.resolve(__dirname, "..", "..", "..", "..", "..", "data", "prompts", "sleeper-agents.v1.json"),
  "utf8",
)));

function baseCar(overrides: Partial<ScoreCarInput> = {}): ScoreCarInput {
  return {
    variant_id: 100, generation_id: 1,
    price: 10000,
    body: "sedan",
    drivetrain: "rwd",
    aspiration: "na",
    engine_configuration: "v",
    cylinders: 8,
    transmissions_available: ["M6", "SA6"],
    horsepower: 400,
    horsepower_estimated: false,
    curb_weight_lb: 4000,
    curb_weight_estimated: false,
    miles: 50000, model_year: 2020, miles_per_year: 10000,
    color_raw: "Silver",
    commonness_n: 500,
    definingTrim: false,
    coolLists: 0,
    ...overrides,
  };
}

describe("scoreCar: eligibility (D51 §6.6 catalog body)", () => {
  it("coupe fails Sleeper Agents (bodies limited to sedan/wagon/hatchback/minivan)", () => {
    const r = scoreCar(baseCar({ body: "coupe" }), CFG);
    expect(r.eligible).toBe(false);
    expect(r.ineligible_reason).toMatch(/body_not_in_set/);
  });
  it("sedan passes body gate", () => {
    const r = scoreCar(baseCar({ body: "sedan" }), CFG);
    expect(r.eligible).toBe(true);
  });
});

describe("scoreCar: core missing -> ineligible (D51 §6.2)", () => {
  it("horsepower null -> core:power_to_weight missing", () => {
    const r = scoreCar(baseCar({ horsepower: null }), CFG);
    expect(r.eligible).toBe(false);
    expect(r.ineligible_reason).toBe("missing_core:power_to_weight");
  });
  it("commonness_n null -> core:rarity missing", () => {
    const r = scoreCar(baseCar({ commonness_n: null }), CFG);
    expect(r.eligible).toBe(false);
    expect(r.ineligible_reason).toBe("missing_core:rarity");
  });
  it("curb_weight null -> core:power_to_weight missing", () => {
    const r = scoreCar(baseCar({ curb_weight_lb: null }), CFG);
    expect(r.eligible).toBe(false);
  });
});

describe("scoreCar: estimates propagate to power-to-weight (D51 §6.3)", () => {
  it("horsepower_estimated -> performance attr estimated=true", () => {
    const r = scoreCar(baseCar({ horsepower_estimated: true }), CFG);
    expect(r.eligible).toBe(true);
    const perf = r.attributes.find((a) => a.id === "performance")!;
    expect(perf.estimated).toBe(true);
    expect(r.estimated_fields).toContain("performance");
  });
  it("curb_weight_estimated -> performance attr estimated=true", () => {
    const r = scoreCar(baseCar({ curb_weight_estimated: true }), CFG);
    const perf = r.attributes.find((a) => a.id === "performance")!;
    expect(perf.estimated).toBe(true);
  });
});

describe("scoreCar: supporting missing -> 40 est. (color leg of Quiet)", () => {
  it("null color -> color leg 40, quiet attr estimated=true", () => {
    const r = scoreCar(baseCar({ color_raw: null }), CFG);
    const quiet = r.attributes.find((a) => a.id === "quiet")!;
    expect(quiet.estimated).toBe(true);
  });
});

describe("scoreCar: breakdown shape", () => {
  it("every attribute has raw_value or missing+estimated=supporting-default", () => {
    const r = scoreCar(baseCar(), CFG);
    expect(r.eligible).toBe(true);
    for (const a of r.attributes) {
      expect(a.weight).toBeGreaterThanOrEqual(0);
      expect(["normal", "flipped"]).toContain(a.direction);
      expect(typeof a.attr_score).toBe("number");
      expect(a.source).toBeDefined();
      expect(typeof a.estimated).toBe("boolean");
    }
    expect(r.combiner).toBe("geometric");
    expect(r.car_score).toBeGreaterThan(0);
  });
});

describe("scoreGarage: budget hard ceiling (D47)", () => {
  it("sum of prices > fixture budget -> invalid over_budget with overage", () => {
    // Total $70k vs the Sleeper Agents $65k budget (D67) → $5k overage.
    const a = baseCar({ generation_id: 1, price: 35000 });
    const b = baseCar({ generation_id: 2, price: 25000 });
    const c = baseCar({ generation_id: 3, price: 10000 });
    const r = scoreGarage([a, b, c], CFG);
    expect(r.valid).toBe(false);
    expect(r.invalid_reason).toMatch(/over_budget:5000/);
  });

  it("under budget + distinct gens + eligible -> valid, sum=garage_total", () => {
    const a = baseCar({ generation_id: 1, price: 5000 });
    const b = baseCar({ generation_id: 2, price: 5000 });
    const c = baseCar({ generation_id: 3, price: 5000 });
    const r = scoreGarage([a, b, c], CFG);
    expect(r.valid).toBe(true);
    expect(r.budget.spent).toBe(15000);
    expect(r.garage_total).toBeCloseTo(r.cars[0].car_score + r.cars[1].car_score + r.cars[2].car_score, 6);
  });
});

describe("scoreGarage: synergy requirement", () => {
  it("two cars share generation -> synergy violated", () => {
    const a = baseCar({ generation_id: 1 });
    const b = baseCar({ generation_id: 1 });
    const c = baseCar({ generation_id: 2 });
    const r = scoreGarage([a, b, c], CFG);
    expect(r.valid).toBe(false);
    expect(r.invalid_reason).toMatch(/same_generation:1/);
  });
});
