import { describe, expect, it } from "vitest";
import { computeCoolTier, tierScore } from "../coolness";

const POINTS = { Icon: 10, Enthusiast: 40, Interesting: 70, Ordinary: 100 } as const;

describe("computeCoolTier: passenger-car gate", () => {
  it("coupe with 4 spec facts -> Enthusiast (3+ spec facts)", () => {
    // 987 Cayman S style: rwd + manual + NA + flat-6
    const r = computeCoolTier({
      body: "coupe",
      specs: { rwd: true, manual_offered: true, naturally_aspirated: true, special_engine: true },
      coolLists: 0, definingTrim: false,
    });
    expect(r.tier).toBe("Enthusiast");
    expect(r.unknown).toBe(false);
  });

  it("truck with rwd+manual+V10+NA -> Ordinary (spec facts not counted for non-passenger bodies)", () => {
    const r = computeCoolTier({
      body: "truck",
      specs: { rwd: true, manual_offered: true, naturally_aspirated: true, special_engine: true },
      coolLists: 0, definingTrim: false,
    });
    expect(r.tier).toBe("Ordinary");
  });

  it("Camry-shape sedan (fwd/auto/NA/v6) -> Interesting (NA is the only spec fact)", () => {
    const r = computeCoolTier({
      body: "sedan",
      specs: { rwd: false, manual_offered: false, naturally_aspirated: true, special_engine: false },
      coolLists: 0, definingTrim: false,
    });
    expect(r.tier).toBe("Interesting");
  });

  it("cool-list 1 + no spec facts -> Enthusiast", () => {
    const r = computeCoolTier({
      body: "coupe",
      specs: { rwd: false, manual_offered: false, naturally_aspirated: false, special_engine: false },
      coolLists: 1, definingTrim: false,
    });
    expect(r.tier).toBe("Enthusiast");
  });

  it("cool-list 2 -> Icon", () => {
    const r = computeCoolTier({
      body: "sedan",
      specs: { rwd: false, manual_offered: false, naturally_aspirated: false, special_engine: false },
      coolLists: 2, definingTrim: false,
    });
    expect(r.tier).toBe("Icon");
  });

  it("cool-list 1 + defining trim -> Icon", () => {
    const r = computeCoolTier({
      body: "coupe",
      specs: { rwd: true, manual_offered: true, naturally_aspirated: true, special_engine: false },
      coolLists: 1, definingTrim: true,
    });
    expect(r.tier).toBe("Icon");
  });
});

describe("computeCoolTier: unknown-tier rule (D54)", () => {
  it("passenger sedan with unknown aspiration + 2 known spec facts -> tier unknown", () => {
    // Unknowns-absent view: 2 spec facts -> Interesting.
    // Unknowns-present view: 3 spec facts -> Enthusiast.
    const r = computeCoolTier({
      body: "sedan",
      specs: { rwd: true, manual_offered: true, naturally_aspirated: null, special_engine: false },
      coolLists: 0, definingTrim: false,
    });
    expect(r.unknown).toBe(true);
  });

  it("electric sedan (aspiration 'none', layout 'none') with rwd+manual -> Interesting, not unknown", () => {
    // naturally_aspirated('none') is deterministic false; isSpecialEngine('none', ...) is false.
    // 2 spec facts -> Interesting; both views agree.
    const r = computeCoolTier({
      body: "sedan",
      specs: { rwd: true, manual_offered: true, naturally_aspirated: false, special_engine: false },
      coolLists: 0, definingTrim: false,
    });
    expect(r.unknown).toBe(false);
    expect(r.tier).toBe("Interesting");
  });

  it("empty transmissions list makes manual_offered unknown; tier becomes unknown when it swings the count", () => {
    // Known: rwd + NA (passenger sedan, non-special engine). With manual
    // absent that's 2 spec facts -> Interesting; with manual present
    // that's 3 -> Enthusiast. Different tiers -> unknown.
    const r = computeCoolTier({
      body: "sedan",
      specs: { rwd: true, manual_offered: null, naturally_aspirated: true, special_engine: false },
      coolLists: 0, definingTrim: false,
    });
    expect(r.unknown).toBe(true);
  });

  it("all four spec facts unknown on a passenger body -> tier unknown (Ordinary vs Enthusiast)", () => {
    const r = computeCoolTier({
      body: "sedan",
      specs: { rwd: null, manual_offered: null, naturally_aspirated: null, special_engine: null },
      coolLists: 0, definingTrim: false,
    });
    expect(r.unknown).toBe(true);
  });
});

describe("tierScore", () => {
  it("unknown -> {40, estimated:true}", () => {
    expect(tierScore("Ordinary", true, POINTS)).toEqual({ score: 40, estimated: true });
  });
  it("Sleeper Agents flipped points", () => {
    expect(tierScore("Icon", false, POINTS)).toEqual({ score: 10, estimated: false });
    expect(tierScore("Ordinary", false, POINTS)).toEqual({ score: 100, estimated: false });
    expect(tierScore("Interesting", false, POINTS)).toEqual({ score: 70, estimated: false });
    expect(tierScore("Enthusiast", false, POINTS)).toEqual({ score: 40, estimated: false });
  });
});
