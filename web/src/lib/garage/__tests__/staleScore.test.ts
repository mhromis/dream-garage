import { describe, expect, it } from "vitest";
import { breakdownBudgetStale } from "../staleScore";
import type { GarageState } from "../types";

const CH = { id: "x", prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-12-07" };
const withLimit = (limit: number) => ({
  budget: null, slots: [null, null, null], challenge: CH,
  breakdown: { budget: { limit, spent: 62701, over: limit < 62701 } },
}) as unknown as GarageState;

describe("breakdownBudgetStale", () => {
  it("a breakdown scored at $45k is stale once the prompt says $65k", () => {
    expect(breakdownBudgetStale(withLimit(45000), 65000)).toBe(true);
  });
  it("same limit -> not stale", () => {
    expect(breakdownBudgetStale(withLimit(65000), 65000)).toBe(false);
  });
  it("no challenge or no breakdown -> nothing to re-score", () => {
    expect(breakdownBudgetStale({ budget: null, slots: [null, null, null] } as GarageState, 65000)).toBe(false);
    expect(breakdownBudgetStale({ ...withLimit(45000), breakdown: null }, 65000)).toBe(false);
  });
});
