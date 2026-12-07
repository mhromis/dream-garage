import { describe, expect, it } from "vitest";
import { weightedSum, weightedGeometric, combine } from "../combiners";

// Reference numbers from game-design 4 line 182.
// Tesla Model 3 Perf: (85, 10, 90) at (50, 20, 30)
// Taurus SHO:        (70, 65, 90) at (50, 20, 30)
describe("combiners: worked example from game-design 4", () => {
  const tesla = [
    { score: 85, weight: 50 },
    { score: 10, weight: 20 },
    { score: 90, weight: 30 },
  ];
  const sho = [
    { score: 70, weight: 50 },
    { score: 65, weight: 20 },
    { score: 90, weight: 30 },
  ];

  it("weightedSum: Tesla ~71.5, SHO ~75", () => {
    expect(weightedSum(tesla)).toBeCloseTo(71.5, 1);
    expect(weightedSum(sho)).toBeCloseTo(75.0, 1);
  });
  it("weightedGeometric: Tesla ~56, SHO ~74 (hunted car wins)", () => {
    expect(weightedGeometric(tesla)).toBeCloseTo(56, 0);
    expect(weightedGeometric(sho)).toBeCloseTo(74, 0);
    expect(weightedGeometric(sho)).toBeGreaterThan(weightedGeometric(tesla));
  });
});

describe("combiner floor-of-1", () => {
  it("one zero + two 100s geometric is not zero (floor-1 inside log)", () => {
    const pairs = [
      { score: 0,   weight: 1 },
      { score: 100, weight: 1 },
      { score: 100, weight: 1 },
    ];
    const g = weightedGeometric(pairs);
    expect(g).toBeGreaterThan(1);
    expect(g).toBeLessThan(100);
  });
  it("all zeros geometric clamps at 1, not NaN", () => {
    const g = weightedGeometric([{ score: 0, weight: 1 }]);
    expect(Number.isFinite(g)).toBe(true);
    expect(g).toBe(1);
  });
});

describe("combine(kind, pairs)", () => {
  it("dispatches to sum/geometric", () => {
    const pairs = [{ score: 50, weight: 1 }, { score: 100, weight: 1 }];
    expect(combine("sum", pairs)).toBeCloseTo(75, 6);
    expect(combine("geometric", pairs)).toBeCloseTo(Math.exp((Math.log(50) + Math.log(100)) / 2), 6);
  });
  it("zero weights -> zero", () => {
    expect(weightedSum([{ score: 50, weight: 0 }])).toBe(0);
    expect(weightedGeometric([{ score: 50, weight: 0 }])).toBe(0);
  });
});
