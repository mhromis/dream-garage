import { describe, expect, it } from "vitest";
import { budgetLine, garageHeaderLines } from "../GarageHeader";
import type { SlotScoredBreakdown } from "@/lib/garage/scoreGarage";

function bd(over: Partial<SlotScoredBreakdown> = {}): SlotScoredBreakdown {
  return {
    valid: true,
    garage_total: 72.3,
    invalid_reason: null,
    scoring_version: "v1",
    snapshot_used: null,
    synergy: { rule: "three_different_generations", applied: true, result: { ok: true, violated: null } },
    budget: { spent: 33000, limit: 35000, over: false },
    cars: [null, null, null],
    ...over,
  } as unknown as SlotScoredBreakdown;
}

describe("garageHeaderLines", () => {
  it("no challenge yet -> synergy/budget placeholder and total '—'", () => {
    const r = garageHeaderLines({ challenge: null, breakdown: null, anyUnverifiedPrice: false });
    expect(r.synergy).toBe("no challenge yet");
    expect(r.totalLabel).toBe("—");
    expect(r.budgetOver).toBe(false);
  });

  it("challenge but no breakdown -> 'not scored yet', not 'no challenge yet'", () => {
    const r = garageHeaderLines({
      challenge: { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: null, anyUnverifiedPrice: false,
    });
    expect(r.synergy).toBe("not scored yet");
  });

  it("scoring error surfaces: 'scoring failed: <msg>' in place of the synergy line", () => {
    const r = garageHeaderLines({
      challenge: { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: null, anyUnverifiedPrice: false, scoringError: "timeout",
    });
    expect(r.synergy).toBe("scoring failed: timeout");
  });

  it("invalid_reason is rendered through reasonLabel, not raw", () => {
    const r = garageHeaderLines({
      challenge: { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: bd({
        valid: false,
        invalid_reason: "not_in_catalog",
        cars: [
          { eligible: true, car_score: 80 } as unknown as SlotScoredBreakdown["cars"][number],
          { eligible: true, car_score: 75 } as unknown as SlotScoredBreakdown["cars"][number],
          { eligible: true, car_score: 70 } as unknown as SlotScoredBreakdown["cars"][number],
        ],
      }), anyUnverifiedPrice: false,
    });
    // eligibleCount === 3 so totalReason falls through to the raw
    // reason path and should be routed through reasonLabel.
    expect(r.totalReason).toBe("Not in catalog yet");
  });

  it("valid garage -> synergy ok, numeric total, budget ok", () => {
    const r = garageHeaderLines({
      challenge: { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: bd(), anyUnverifiedPrice: false,
    });
    expect(r.synergy).toContain("three different generations");
    expect(r.totalLabel).toBe("72.3");
    expect(r.budgetOver).toBe(false);
  });

  it("budget over -> bad tone, 'over by $X' suffix", () => {
    const r = garageHeaderLines({
      challenge: { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: bd({
        valid: false,
        invalid_reason: "budget_over",
        budget: { spent: 40000, limit: 35000, over: true },
      }), anyUnverifiedPrice: false,
    });
    expect(r.budgetOver).toBe(true);
    expect(r.budget).toContain("over by");
  });

  it("fewer than three eligible cars -> total '—' with a reason; unverified prices add a note", () => {
    const r = garageHeaderLines({
      challenge: { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: bd({
        valid: false, invalid_reason: "car_not_eligible",
        cars: [
          { eligible: true, car_score: 80 } as unknown as SlotScoredBreakdown["cars"][number],
          { eligible: false } as unknown as SlotScoredBreakdown["cars"][number],
          null,
        ],
      }), anyUnverifiedPrice: true,
    });
    expect(r.totalLabel).toBe("—");
    expect(r.totalReason).toContain("1 of 3");
    expect(r.verifiedNote).toContain("price unverified");
  });
});

describe("budget meter text", () => {
  const CH = { prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-12-07" };

  it("under budget: normal tone, '$62,701 of $65,000 · $2,299 left'", () => {
    const r = garageHeaderLines({
      challenge: CH, anyUnverifiedPrice: false,
      breakdown: bd({ budget: { spent: 62701, limit: 65000, over: false } }),
    });
    expect(r.budget).toBe("$62,701 of $65,000 · $2,299 left");
    expect(r.budgetOver).toBe(false);
  });

  it("over budget: red tone, 'over by $X' with a positive X", () => {
    const r = garageHeaderLines({
      challenge: CH, anyUnverifiedPrice: false,
      breakdown: bd({ valid: false, invalid_reason: "over_budget:5000", budget: { spent: 70000, limit: 65000, over: true } }),
    });
    expect(r.budget).toBe("$70,000 of $65,000 · over by $5,000");
    expect(r.budgetOver).toBe(true);
    expect(r.budget).not.toMatch(/-$|$-/);
  });

  it("exactly at the limit is not over", () => {
    expect(budgetLine(65000, 65000, false)).toBe("$65,000 of $65,000 · $0 left");
  });
});
