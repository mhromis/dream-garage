import { describe, expect, it } from "vitest";
import { loadSavedGarage } from "../loadSavedGarage";
import { makeHistoryStub } from "../../history/__tests__/stub";
import { emptyGarage, isFilled, type GarageState, type FilledSlot } from "../types";
import type { CatalogStore } from "../../catalog/store";
import type { CatalogVariant, CatalogGeneration } from "../../catalog/types";
import type { SubmissionCarSnapshot } from "../../history/types";

function variant(id: number, gid: number): CatalogVariant {
  return {
    id, generation_id: gid, year: 2006, trim: "S", phase: "987.1",
    body: "coupe", doors: 2, drivetrain: "rwd", fuel_type: "gasoline",
    engine: "3.4L flat-6", cylinders: 6, displacement_l: 3.4,
    horsepower: 295, curb_weight_lb: 2976, chassis_code: "987.1",
    transmissions_available: ["M6"], engine_configuration: "flat", aspiration: "na",
    provenance: { horsepower: { source: "epa_test_car_list", confidence: "medium" } },
  };
}
function gen(id: number): CatalogGeneration {
  return { id, make: "Porsche", model_family: "Cayman", generation_code: "987.1",
           generation_name: null, year_start: 2006, year_end: 2008, provenance: {} };
}

function makeCatalogStub(known: Record<number, { variant: CatalogVariant; generation: CatalogGeneration }>): CatalogStore {
  let getVariantsCalls = 0;
  const store = {
    async getVinPattern() { throw new Error("u"); },
    async getVariants(ids: number[]) {
      getVariantsCalls++;
      return ids.map((id) => known[id]?.variant).filter(Boolean) as CatalogVariant[];
    },
    async getGeneration(id: number) {
      const row = Object.values(known).find((k) => k.generation.id === id);
      return row?.generation ?? null;
    },
    async listGenerationsByMake() { return []; },
    async listVariantsByGeneration() { return []; },
    async insertGenerationIgnore() { throw new Error("u"); },
    async insertVariantIgnore() { throw new Error("u"); },
    async insertVinPatternIgnore() { throw new Error("u"); },
    async findLatestCommonnessByGeneration() { return null; },
    async findLatestCommonnessByQuery() { return null; },
    async findCommonnessByQueryAndDate() { return null; },
    async listCommonnessSnapshotsByGeneration() { return []; },
    async insertCommonnessIgnore() { throw new Error("u"); },
  } as CatalogStore & { _getVariantsCalls?: () => number };
  (store as unknown as { _getVariantsCalls: () => number })._getVariantsCalls = () => getVariantsCalls;
  return store;
}

async function seedOneSubmission(historyStub: ReturnType<typeof makeHistoryStub>) {
  await historyStub.upsertChallenge({
    id: "ch-1", prompt_id: "sleeper-agents", scoring_version_at_open: "v1",
    opens_at: "2026-11-16",
  });
  const cars: SubmissionCarSnapshot[] = [
    {
      slot: 0, vin: "A".repeat(17), link: "https://example.com/a",
      intake_method: "link",
      price: { value: 25000, verified: true, source: "marketcheck_active" },
      miles: 50000, color_raw: "Red", listing_drivetrain: "rwd",
      variant_id: 101, generation_id: 10,
      display_name: "987.1 Cayman S", phase_tag: null, image_match: null,
      year: 2006, make: "Porsche", model: "Cayman", trim: "S",
      canonical_body: "coupe",
      image_lookup: { year: 2006, make: "Porsche", model: "Cayman", trim: "S", color: "Red", bodyStyle: "Coupe" },
    },
    null,
    {
      slot: 2, vin: "C".repeat(17), link: null,
      intake_method: "vin",
      price: { value: 10000, verified: false, source: "" },
      miles: 80000, color_raw: null, listing_drivetrain: null,
      variant_id: 102, generation_id: 11,
      display_name: "VE G8 GXP", phase_tag: null, image_match: null,
      year: 2009, make: "Pontiac", model: "G8", trim: "GXP",
      canonical_body: "sedan",
      image_lookup: { year: 2009, make: "Pontiac", model: "G8", trim: "GXP", color: null, bodyStyle: "Sedan" },
    },
  ];
  const sub = await historyStub.insertSubmission({
    challenge_id: "ch-1", label: "Attempt 1", note: null, cars,
  });
  const score = await historyStub.insertSubmissionScore({
    submission_id: sub.id, scoring_version: "v1", scorable: false,
    reason: "slots_not_filled", garage_total: null, synergy: null,
    budget: { used: 35000, ceiling: 35000, unverified_amount: 10000 },
    breakdown: { prompt_id: "sleeper-agents", opens_at: "2026-11-16" },
  });
  return { submissionId: sub.id, scoreId: score.id };
}

describe("loadSavedGarage", () => {
  it("empty draft -> load replaces it; slots are rebuilt with real catalog blocks (no synthesis)", async () => {
    const h = makeHistoryStub();
    const c = makeCatalogStub({
      101: { variant: variant(101, 10), generation: gen(10) },
      102: { variant: variant(102, 11), generation: gen(11) },
    });
    const { submissionId } = await seedOneSubmission(h);
    let written: GarageState | null = null;
    const r = await loadSavedGarage({
      submissionId, force: false,
      getDraft: async () => emptyGarage(),
      writeDraft: async (s) => { written = s; },
    }, h, c);
    expect(r.kind).toBe("loaded");
    expect(written).not.toBeNull();
    const state = written!;
    expect(state.challenge?.id).toBe("ch-1");
    expect(state.challenge?.opens_at).toBe("2026-11-16");
    expect(state.breakdown).toBeNull();
    // Slot 0 filled with a real catalog hit.
    const s0 = state.slots[0] as FilledSlot;
    expect(isFilled(s0)).toBe(true);
    expect(s0.car.catalog?.read.kind).toBe("hit");
    // The real variant HP (295) is on the catalog, proving the block
    // was read-looked-up, not synthesized with blanks.
    if (s0.car.catalog && s0.car.catalog.read.kind === "hit") {
      expect(s0.car.catalog.read.variant.horsepower).toBe(295);
    }
    // Empty slot stays null.
    expect(state.slots[1]).toBeNull();
  });

  it("non-empty draft without force: returns draft_not_empty, nothing is written", async () => {
    const h = makeHistoryStub();
    const c = makeCatalogStub({
      101: { variant: variant(101, 10), generation: gen(10) },
      102: { variant: variant(102, 11), generation: gen(11) },
    });
    const { submissionId } = await seedOneSubmission(h);
    const draft: GarageState = {
      ...emptyGarage(),
      slots: [{
        kind: "filled", originalInput: "x",
        // a bare Car shape stub -- we only need isFilled true
        car: { vin: "Z".repeat(17) } as unknown as FilledSlot["car"],
      }, null, null],
    };
    let wrote = false;
    const r = await loadSavedGarage({
      submissionId, force: false,
      getDraft: async () => draft,
      writeDraft: async () => { wrote = true; },
    }, h, c);
    expect(r.kind).toBe("draft_not_empty");
    expect(wrote).toBe(false);
  });

  it("missing variant (pruned since save): that slot's Car.catalog is undefined (renders 'Not in catalog yet')", async () => {
    const h = makeHistoryStub();
    const c = makeCatalogStub({
      101: { variant: variant(101, 10), generation: gen(10) },
      // 102 pruned
    });
    const { submissionId } = await seedOneSubmission(h);
    let written: GarageState | null = null;
    await loadSavedGarage({
      submissionId, force: true,
      getDraft: async () => emptyGarage(),
      writeDraft: async (s) => { written = s; },
    }, h, c);
    const s0 = written!.slots[0] as FilledSlot;
    const s2 = written!.slots[2] as FilledSlot;
    expect(s0.car.catalog).toBeDefined();
    expect(s2.car.catalog).toBeUndefined();
  });

  it("loaded garage re-scores to the same car scores as the original draft when catalog hasn't changed", async () => {
    // Build an "original" draft from the same two filled slots the
    // save path stored, score it, then load the saved submission and
    // score the loaded state. Both must produce identical per-slot
    // car_score values -- that's the whole promise of loadSavedGarage.
    const { orchestrateGarageScore } = await import("../scoreGarage");
    const { emptyField } = await import("../../car/types");
    const h = makeHistoryStub();
    const c = makeCatalogStub({
      101: { variant: variant(101, 10), generation: gen(10) },
      102: { variant: variant(102, 11), generation: gen(11) },
    });
    const { submissionId } = await seedOneSubmission(h);

    // "Original" draft: same two filled slots, with catalog hits
    // attached manually -- mirrors the state that existed just
    // before the Save that produced submissionId.
    function originalSlot(variantId: number, generationId: number, miles: number, year: number): FilledSlot {
      const f = <T>(v: T | null, s = "") => ({ value: v, source: s, verified: false });
      return {
        kind: "filled",
        originalInput: "",
        car: {
          vin: "V".repeat(17), intakeMode: "link", originalInput: "", finalLink: "",
          year: f(year), make: emptyField<string>(), model: emptyField<string>(),
          trim: emptyField<string>(), bodyStyle: emptyField<string>(),
          engine: emptyField<string>(), horsepower: emptyField<number>(),
          drivetrain: f("rwd"), transmission: emptyField<string>(),
          displacementL: emptyField<number>(), cylinders: emptyField<number>(),
          fuelEconomyCity: emptyField<number>(), fuelEconomyHwy: emptyField<number>(),
          fuelEconomyCombined: emptyField<number>(),
          price: f(10000), miles: f(miles), color: f("Red"), title: emptyField<string>(), sourceSite: emptyField<string>(),
          priceVerified: true, verifiedPrice: f(10000), verifiedBy: f("active"), lastSeen: emptyField<string>(),
          recallCount: emptyField<number>(), recallCampaigns: [], recallsByName: [], crashRating: emptyField<string>(),
          catalog: {
            read_at: "x", variant_id: variantId,
            read: { kind: "hit", variant: variant(variantId, generationId), generation: gen(generationId) },
            commonness: null,
          } as unknown as FilledSlot["car"]["catalog"],
          errors: [],
        },
      };
    }
    const originalSlots: GarageState["slots"] = [
      originalSlot(101, 10, 50000, 2006),
      null,
      originalSlot(102, 11, 80000, 2009),
    ];

    const cfg = {
      prompt_id: "test", scoring_version: "v1", budget: 1_000_000, slots: 3,
      opens_at: null, combiner: "sum", rarity_grain: "generation",
      log_bounds: { N_min: 30, N_max: 32119, N_max_source: "t" },
      universal_overrides: {},
      attributes: [
        { id: "performance", method: "curve", curve: "power_to_weight", weight: 45, direction: "normal", role: "core" },
      ],
      anchors: { power_to_weight: [[0.03, 0], [0.15, 100]], miles_per_year: [[0, 100], [50000, 0]] },
      eligibility: {
        catalog_body_in: ["coupe", "sedan"],
        year_min: null, year_max: null, required_tags: [], fuel_type_in: null,
      },
      synergy: { mechanic: "requirement", rule: "three_different_generations", applied: true },
    } as unknown as import("../../scoring/config").PromptConfig;

    const originalScored = await orchestrateGarageScore(
      originalSlots, "2026-11-16", c, () => cfg, "test",
      new Date("2026-11-16T00:00:00Z"),
    );

    let written: GarageState | null = null;
    await loadSavedGarage({
      submissionId, force: true,
      getDraft: async () => emptyGarage(),
      writeDraft: async (s) => { written = s; },
    }, h, c);
    const loadedScored = await orchestrateGarageScore(
      written!.slots, "2026-11-16", c, () => cfg, "test",
      new Date("2026-11-16T00:00:00Z"),
    );

    expect(loadedScored.cars[0]?.car_score).toBe(originalScored.cars[0]?.car_score);
    expect(loadedScored.cars[2]?.car_score).toBe(originalScored.cars[2]?.car_score);
  });

  it("opens_at comes from the challenges row, not the breakdown JSON", async () => {
    // Seed a challenge with a real opens_at and a breakdown JSON that
    // disagrees (prompts with opens_at: null in the config end up with
    // an empty breakdown.opens_at). The loaded draft must carry the
    // challenge-row value.
    const h = makeHistoryStub();
    const c = makeCatalogStub({ 101: { variant: variant(101, 10), generation: gen(10) } });
    await h.upsertChallenge({
      id: "ch-opens", prompt_id: "sleeper-agents", scoring_version_at_open: "v1",
      opens_at: "2026-11-16",
    });
    const sub = await h.insertSubmission({
      challenge_id: "ch-opens", label: "L", note: null,
      cars: [
        {
          slot: 0, vin: "A".repeat(17), link: null, intake_method: "vin",
          price: { value: 1000, verified: false, source: "" },
          miles: 10, color_raw: null, listing_drivetrain: null,
          variant_id: 101, generation_id: 10,
          display_name: "x", phase_tag: null, image_match: null,
          year: 2006, make: "P", model: "C", trim: "S", canonical_body: "coupe",
          image_lookup: { year: 2006, make: "P", model: "C", trim: "S", color: null, bodyStyle: "Coupe" },
        },
        null, null,
      ],
    });
    await h.insertSubmissionScore({
      submission_id: sub.id, scoring_version: "v1", scorable: false,
      reason: null, garage_total: null, synergy: null,
      budget: { used: 1000, ceiling: 35000, unverified_amount: 0 },
      // Deliberate disagreement: breakdown JSON says 2099-01-01, but
      // the challenges row above says 2026-11-16. The row must win.
      breakdown: { prompt_id: "sleeper-agents", opens_at: "2099-01-01" },
    });
    let written: GarageState | null = null;
    await loadSavedGarage({
      submissionId: sub.id, force: true,
      getDraft: async () => emptyGarage(),
      writeDraft: async (s) => { written = s as GarageState; },
    }, h, c);
    expect(written).not.toBeNull();
    expect((written as unknown as GarageState).challenge?.opens_at).toBe("2026-11-16");
  });

  it("not_found: unknown submission id returns not_found", async () => {
    const h = makeHistoryStub();
    const c = makeCatalogStub({});
    const r = await loadSavedGarage({
      submissionId: "no-such-id", force: true,
      getDraft: async () => emptyGarage(),
      writeDraft: async () => {},
    }, h, c);
    expect(r.kind).toBe("not_found");
  });
});
