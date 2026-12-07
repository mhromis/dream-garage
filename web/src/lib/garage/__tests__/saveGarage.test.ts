import { describe, expect, it } from "vitest";
import { saveGarage } from "../saveGarage";
import { makeHistoryStub } from "../../history/__tests__/stub";
import type { GarageState, Slot } from "../types";
import type { SlotScoredBreakdown } from "../scoreGarage";
import type { Car, CatalogBlock } from "../../car/types";

function f<T>(v: T | null, source = "vpic") {
  return { value: v, source, verified: false };
}

function filledSlot(vin: string, variantId: number, gid: number, price: number): Slot {
  const catalog: CatalogBlock = {
    read_at: "2026-11-16T00:00:00Z",
    variant_id: variantId,
    read: {
      kind: "hit",
      variant: {
        id: variantId, generation_id: gid, year: 2015, trim: "S", phase: null,
        body: "coupe", doors: 2, drivetrain: "rwd", fuel_type: "gasoline",
        engine: "", cylinders: 6, displacement_l: 3.4, horsepower: 300, curb_weight_lb: 3000,
        chassis_code: null, transmissions_available: ["M6"],
        engine_configuration: "flat", aspiration: "na",
        provenance: { horsepower: { source: "epa_test_car_list", confidence: "medium" } },
      },
      generation: {
        id: gid, make: "Porsche", model_family: "Cayman",
        generation_code: "987.1", generation_name: null,
        year_start: 2006, year_end: 2008, provenance: {},
      },
    },
  } as unknown as CatalogBlock;
  const car: Car = {
    vin, intakeMode: "link", originalInput: "https://example.com/" + vin, finalLink: "https://example.com/" + vin,
    year: f(2015), make: f("Porsche"), model: f("Cayman"), trim: f("S"), bodyStyle: f("Coupe"),
    engine: f(""), horsepower: f(300), drivetrain: f("rwd"), transmission: f("Manual"),
    displacementL: f(3.4), cylinders: f(6),
    fuelEconomyCity: f(20), fuelEconomyHwy: f(28), fuelEconomyCombined: f(23),
    price: f(price), miles: f(50000), color: f("Red"), title: f(""), sourceSite: f(""),
    priceVerified: true, verifiedPrice: f(price), verifiedBy: f("active"), lastSeen: f("2026-11-16"),
    recallCount: f(0), recallCampaigns: [], recallsByName: [], crashRating: f(""),
    catalog, errors: [],
  };
  return { kind: "filled", originalInput: car.originalInput, car };
}

// Fake breakdown: pretend saveGarage's computeBreakdown always returns
// a 3-slot valid garage with per-car snapshot_used, so the test can
// focus on store writes, not scoring math.
function fakeBreakdown(slots: Slot[]): SlotScoredBreakdown {
  return {
    scoring_version: "v1",
    prompt_id: "sleeper-agents",
    opens_at: "2026-11-16",
    snapshot_used: null,
    valid: slots.every((s) => s && s.kind === "filled"),
    invalid_reason: slots.every((s) => s && s.kind === "filled") ? undefined : "slots_not_filled",
    cars: slots.map((s, i) =>
      s && s.kind === "filled"
        ? {
          variant_id: s.car.catalog!.variant_id!, generation_id: (s.car.catalog!.read as { generation: { id: number } }).generation.id,
          eligible: true, attributes: [
            { id: "performance", role: "core", method: "curve", raw_value: 0.1, source: "epa",
              estimated: false, weight: 45, direction: "normal", attr_score: 75, missing: false },
          ],
          combiner: "sum", car_score: 75, estimated_fields: [],
          snapshot_used: { id: 10 + i, as_of: "2026-11-10" },
        }
        : null,
    ),
    synergy: { mechanic: "requirement", result: { ok: true, violated: null } },
    budget: { limit: 35000, spent: slots.reduce((t, s) => t + (s?.kind === "filled" ? (s.car.price.value ?? 0) : 0), 0), over: false },
    garage_total: slots.every((s) => s && s.kind === "filled") ? 72.3 : 0,
  } as unknown as SlotScoredBreakdown;
}

function stateOf(slots: Slot[], challengeId?: string): GarageState {
  return {
    budget: null, slots,
    challenge: { id: challengeId, prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
    breakdown: null,
  };
}

describe("saveGarage", () => {
  it("first save: writes challenge + submission + score + one car-score per filled slot", async () => {
    const store = makeHistoryStub();
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots, "11111111-1111-1111-1111-111111111111");
    const r = await saveGarage({
      state, label: "Attempt 1", note: null,
      persistChallengeId: async () => {},
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store);

    const d = store._dump();
    expect(d.challenges.length).toBe(1);
    expect(d.submissions.length).toBe(1);
    expect(d.scores.length).toBe(1);
    expect(d.carScores.length).toBe(3);
    expect(r.submission_id).toBe(d.submissions[0].id);
    // The score_id links the car scores.
    expect(d.carScores.every((c) => c.score_id === d.scores[0].id)).toBe(true);
    // scorable + garage_total match the breakdown.
    expect(d.scores[0].scorable).toBe(true);
    expect(d.scores[0].garage_total).toBe(72.3);
    // Per-car snapshot ids landed on the car-score rows.
    expect(d.carScores.map((c) => c.snapshot_id).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([10, 11, 12]);
  });

  it("second save of the same challenge: adds a submission, not a challenge", async () => {
    const store = makeHistoryStub();
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots, "11111111-1111-1111-1111-111111111111");
    const breakdown = fakeBreakdown(slots);
    for (let i = 0; i < 2; i++) {
      await saveGarage({
        state, label: `Attempt ${i + 1}`, note: null,
        persistChallengeId: async () => {},
        computeBreakdown: async () => breakdown,
      }, store);
    }
    const d = store._dump();
    expect(d.challenges.length).toBe(1);
    expect(d.submissions.length).toBe(2);
    expect(d.scores.length).toBe(2);
    expect(d.carScores.length).toBe(6);
  });

  it("commit-6 challenge with no id: mints one, writes it back to the state on disk", async () => {
    const store = makeHistoryStub();
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots);  // challenge.id undefined
    expect(state.challenge?.id).toBeUndefined();

    let writtenBack: GarageState | null = null;
    const r = await saveGarage({
      state, label: "Attempt 1", note: null,
      persistChallengeId: async (s) => { writtenBack = s; },
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store);

    expect(writtenBack).not.toBeNull();
    expect(writtenBack!.challenge?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.challenge_id).toBe(writtenBack!.challenge!.id!);
    // Challenge row was written with the minted id.
    expect(store._dump().challenges[0].id).toBe(r.challenge_id);
  });

  it("garage with an empty slot saves; cars[] has literal null in that position", async () => {
    const store = makeHistoryStub();
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          null,
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots, "22222222-2222-2222-2222-222222222222");
    await saveGarage({
      state, label: "Two cars", note: null,
      persistChallengeId: async () => {},
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store);
    const d = store._dump();
    expect(d.submissions[0].cars.length).toBe(3);
    expect(d.submissions[0].cars[1]).toBeNull();
    // scorable is false with slots_not_filled reason.
    expect(d.scores[0].scorable).toBe(false);
    expect(d.scores[0].reason).toBe("slots_not_filled");
    expect(d.scores[0].garage_total).toBeNull();
    // Two car-score rows, one per non-null slot.
    expect(d.carScores.length).toBe(2);
    expect(d.carScores.map((c) => c.slot).sort()).toEqual([0, 2]);
  });

  it("SubmissionCarSnapshot carries year/make/model/trim/canonical_body/image_lookup for the saved page", async () => {
    const store = makeHistoryStub();
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots, "66666666-6666-6666-6666-666666666666");
    await saveGarage({
      state, label: "Attempt 1", note: null,
      persistChallengeId: async () => {},
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store);
    const saved = store._dump().submissions[0].cars[0]!;
    expect(saved.year).toBe(2015);
    expect(saved.make).toBe("Porsche");
    expect(saved.model).toBe("Cayman");
    expect(saved.trim).toBe("S");
    expect(saved.canonical_body).toBe("coupe");
    expect(saved.image_lookup).toEqual({
      year: 2015, make: "Porsche", model: "Cayman", trim: "S", color: "Red", bodyStyle: "Coupe",
    });
  });

  it("rolls back when a write after insertSubmission fails: submission is deleted, cascade clears children", async () => {
    const store = makeHistoryStub();
    // Wrap the real insertSubmissionScore to throw on first call.
    const realInsertScore = store.insertSubmissionScore.bind(store);
    let scoreCalls = 0;
    store.insertSubmissionScore = async (row) => {
      scoreCalls += 1;
      throw new Error("db_blew_up");
      // (unreachable but keeps the reference for type inference)
      return realInsertScore(row);
    };
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots, "44444444-4444-4444-4444-444444444444");

    await expect(saveGarage({
      state, label: "will-fail", note: null,
      persistChallengeId: async () => {},
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store)).rejects.toThrow(/db_blew_up/);

    expect(scoreCalls).toBe(1);
    const d = store._dump();
    // Challenge upsert ran, so one challenge is fine; what matters is
    // that no half-saved submission (or its children) is left behind.
    expect(d.submissions.length).toBe(0);
    expect(d.scores.length).toBe(0);
    expect(d.carScores.length).toBe(0);
  });

  it("rolls back when insertSubmissionCarScores fails after the score row went in", async () => {
    const store = makeHistoryStub();
    store.insertSubmissionCarScores = async () => { throw new Error("car_score_insert_failed"); };
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    const state = stateOf(slots, "55555555-5555-5555-5555-555555555555");

    await expect(saveGarage({
      state, label: "will-fail", note: null,
      persistChallengeId: async () => {},
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store)).rejects.toThrow(/car_score_insert_failed/);

    const d = store._dump();
    // deleteSubmission cascades: submission AND its score row both gone.
    expect(d.submissions.length).toBe(0);
    expect(d.scores.length).toBe(0);
    expect(d.carScores.length).toBe(0);
  });

  it("budget is saved as {used, ceiling, unverified_amount}; unverified page prices add to unverified_amount", async () => {
    const store = makeHistoryStub();
    const slots: Slot[] = [filledSlot("A".repeat(17), 1, 10, 12000),
                          filledSlot("B".repeat(17), 2, 11, 11000),
                          filledSlot("C".repeat(17), 3, 12, 10000)];
    // Mark slot 1 as unverified.
    if (slots[1] && slots[1].kind === "filled") slots[1].car.priceVerified = false;
    const state = stateOf(slots, "33333333-3333-3333-3333-333333333333");
    await saveGarage({
      state, label: "Attempt 1", note: null,
      persistChallengeId: async () => {},
      computeBreakdown: async (s) => fakeBreakdown(s.slots),
    }, store);
    const b = store._dump().scores[0].budget as unknown as { used: number; ceiling: number; unverified_amount: number };
    expect(b.used).toBe(33000);
    expect(b.ceiling).toBe(35000);
    expect(b.unverified_amount).toBe(11000);
  });
});
