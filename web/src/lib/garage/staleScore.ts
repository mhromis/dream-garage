// A saved breakdown is stale when it was scored against a different
// budget than the active prompt's (e.g. scored at $45k before D67
// raised the budget to $65k). GET /api/garage re-scores then, so the
// header and the scoring always use the prompt's current budget.

import type { GarageState } from "./types";

export function breakdownBudgetStale(state: GarageState, promptBudget: number): boolean {
  if (!state.challenge?.opens_at) return false;
  const limit = (state.breakdown as { budget?: { limit?: unknown } } | null | undefined)?.budget?.limit;
  if (state.breakdown == null) return false;
  return limit !== promptBudget;
}
