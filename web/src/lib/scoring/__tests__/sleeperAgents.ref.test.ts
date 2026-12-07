// Reference test for Sleeper Agents v1. Uses the illustrative Perf /
// Quiet / Rarity scores from docs/game-design.md section 8.1 directly
// as attribute scores (no spec facts invented). Verifies:
//   - combiner (geometric) at Sleeper Agents weights
//   - synergy requirement (three different generations)
//   - budget hard ceiling
//   - rankings: hunter garage beats obvious garage (ratio reported, not
//     asserted to a magnitude)
// (The $35k-era Tesla-blocking example no longer holds at the $45k
// budget; it was removed with D58.)
//
// Universals are zeroed here per game-design 8.1 ("universals
// omitted"); the shipped config keeps the defaults. We achieve this
// by bypassing the full scoreCar() method and running the pure
// combiner on the three illustrative attribute scores at Sleeper
// Agents weights (performance 45, quiet 35, rarity 20).
//
// The real end-to-end verification against pasted listings is commit 6.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parsePromptConfig, type PromptConfig } from "../config";
import { weightedGeometric, type ScoredPair } from "../combiners";
import { threeDifferentGenerations } from "../synergy";

const REPO = path.resolve(__dirname, "..", "..", "..", "..", "..");
const CFG: PromptConfig = parsePromptConfig(JSON.parse(readFileSync(
  path.join(REPO, "data", "prompts", "sleeper-agents.v1.json"), "utf8",
)));

interface FixtureCar {
  car: string;
  generation_id: number;
  price: number;
  perf_score: number;
  quiet_score: number;
  rarity_score: number;
}
const FIXTURE: FixtureCar[] = JSON.parse(readFileSync(
  path.join(__dirname, "fixtures", "sleeper-agents-8.json"), "utf8",
));

// Weights come from the shipped config; universals omitted.
function weightsFromCfg(cfg: PromptConfig): Record<string, number> {
  const w: Record<string, number> = {};
  for (const a of cfg.attributes) w[a.id] = a.weight;
  return w;
}
const W = weightsFromCfg(CFG);

function carScoreFromFixture(c: FixtureCar): number {
  const pairs: ScoredPair[] = [
    { score: c.perf_score,   weight: W.performance },
    { score: c.quiet_score,  weight: W.quiet },
    { score: c.rarity_score, weight: W.rarity },
  ];
  return weightedGeometric(pairs);
}

function find(name: string): FixtureCar {
  const c = FIXTURE.find((f) => f.car.includes(name));
  if (!c) throw new Error(`fixture missing: ${name}`);
  return c;
}

describe("Sleeper Agents reference test (illustrative scores, universals omitted)", () => {
  it("fixture is intact: 8 cars with distinct generation_ids", () => {
    expect(FIXTURE.length).toBe(8);
    expect(new Set(FIXTURE.map((c) => c.generation_id)).size).toBe(8);
  });

  const G8  = find("G8 GT");
  const SHO = find("Taurus SHO");
  const GS  = find("GS 350");
  const V60 = find("V60 Polestar");
  const V70 = find("V70 R");
  const CHR = find("Charger R/T");
  const CAM = find("Camry XSE V6");

  const hunter  = [G8, SHO, V70];
  const obvious = [CHR, CAM, GS];

  it("hunter and obvious garages each pass the synergy requirement", () => {
    expect(threeDifferentGenerations(hunter).ok).toBe(true);
    expect(threeDifferentGenerations(obvious).ok).toBe(true);
  });

  it("hunter and obvious garages sit inside the Sleeper Agents budget", () => {
    const hs = hunter.reduce((s, c) => s + c.price, 0);
    const os = obvious.reduce((s, c) => s + c.price, 0);
    expect(hs).toBeLessThanOrEqual(CFG.budget);
    expect(os).toBeLessThanOrEqual(CFG.budget);
  });

  it("hunter garage beats obvious garage (combiner: geometric, universals omitted)", () => {
    const hs = hunter.map(carScoreFromFixture).reduce((a, b) => a + b, 0);
    const os = obvious.map(carScoreFromFixture).reduce((a, b) => a + b, 0);
    const ratio = hs / os;
    // Print the measured gap, do not tune to it.
    console.log(`[sleeper-agents-ref] hunter=${hs.toFixed(2)}  obvious=${os.toFixed(2)}  ratio=${ratio.toFixed(4)}`);
    expect(hs).toBeGreaterThan(os);
  });

  it("if Model 3 Perf were scored at TRIM grain, it would win: config pins generation grain", () => {
    expect(CFG.rarity_grain).toBe("generation");
  });
});
