// Coolness classification (game-design 3.4, D50, D54).
//
// Spec facts counted ONLY for passenger-car bodies (coupe, convertible,
// sedan, hatchback, wagon). Four spec facts for v1:
//   - rwd
//   - manual_offered
//   - naturally_aspirated
//   - special_engine
//
// Unknown-tier rule (D54): compute the tier twice -- once treating
// every unknown spec fact as absent, once as present. If the two
// tiers disagree, the car's tier is "unknown" and scores 40 "est."
// (D51 supporting-missing default).

import { isPassengerBody, type Body } from "./tables";

export type Tier = "Icon" | "Enthusiast" | "Interesting" | "Ordinary";

export interface SpecFacts {
  rwd: boolean | null;
  manual_offered: boolean | null;
  naturally_aspirated: boolean | null;
  special_engine: boolean | null;
}

export interface CoolnessInput {
  body: Body | null;
  specs: SpecFacts;
  coolLists: number;               // count of cool-list memberships
  definingTrim: boolean;           // D45 "defining trim"
}

function tierForCounts(coolLists: number, specFactCount: number, definingTrim: boolean): Tier {
  if (coolLists >= 2 || (coolLists >= 1 && definingTrim)) return "Icon";
  if (coolLists >= 1 || specFactCount >= 3) return "Enthusiast";
  if (specFactCount >= 1) return "Interesting";
  return "Ordinary";
}

// Count spec facts treating unknowns either as absent (false) or present
// (true). Non-passenger bodies get 0 from spec facts under both views.
function countSpecFacts(specs: SpecFacts, unknownsAsPresent: boolean, body: Body | null): number {
  if (!isPassengerBody(body)) return 0;
  const vals = [specs.rwd, specs.manual_offered, specs.naturally_aspirated, specs.special_engine];
  let n = 0;
  for (const v of vals) {
    if (v === true) n++;
    else if (v === null && unknownsAsPresent) n++;
  }
  return n;
}

export function computeCoolTier(input: CoolnessInput): { tier: Tier; unknown: boolean } {
  const low  = tierForCounts(input.coolLists, countSpecFacts(input.specs, false, input.body), input.definingTrim);
  const high = tierForCounts(input.coolLists, countSpecFacts(input.specs, true,  input.body), input.definingTrim);
  if (low === high) return { tier: low, unknown: false };
  // High tier is the "with unknowns" view; pick it as the nominal value,
  // but flag as unknown so the scoring layer applies the est. default.
  return { tier: high, unknown: true };
}

export function tierScore(
  tier: Tier, unknown: boolean,
  tierPoints: Record<Tier, number>,
): { score: number; estimated: boolean } {
  if (unknown) return { score: 40, estimated: true };
  const score = tierPoints[tier];
  return { score, estimated: false };
}
