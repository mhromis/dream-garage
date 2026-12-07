import { describe, expect, it } from "vitest";
import { catalogLookup } from "../read";
import { vinPatternOf } from "../types";
import type { CatalogStore, VinPatternRow } from "../store";
import type { CatalogGeneration, CatalogVariant } from "../types";

function v(id: number, generation_id: number, trim: string | null = null): CatalogVariant {
  return {
    id, generation_id, year: 2000, trim, phase: null, body: null,
    doors: null, drivetrain: null, fuel_type: null, engine: null,
    cylinders: null, displacement_l: null, horsepower: null,
    curb_weight_lb: null, chassis_code: null,
    transmissions_available: [], engine_configuration: null,
    aspiration: null, provenance: {},
  };
}

function g(id: number, code = "G"): CatalogGeneration {
  return {
    id, make: "ACME", model_family: "X", generation_code: code,
    generation_name: `${code} X`, year_start: 2000, year_end: null,
    provenance: {},
  };
}

function stubStore(partial: {
  vinPatterns?: Record<string, VinPatternRow>;
  variants?: Record<number, CatalogVariant>;
  generations?: Record<number, CatalogGeneration>;
}): CatalogStore {
  const vp = partial.vinPatterns ?? {};
  const vs = partial.variants ?? {};
  const gs = partial.generations ?? {};
  return {
    async getVinPattern(pat) { return vp[pat] ?? null; },
    async getVariants(ids) { return ids.map((i) => vs[i]).filter(Boolean); },
    async getGeneration(id) { return gs[id] ?? null; },
    async listGenerationsByMake() { return []; },
    async listVariantsByGeneration() { return []; },
    async insertGenerationIgnore() { throw new Error("not used in this test"); },
    async insertVariantIgnore() { throw new Error("not used in this test"); },
    async insertVinPatternIgnore() { throw new Error("not used in this test"); },
    async findLatestCommonnessByGeneration() { return null; },
    async findLatestCommonnessByQuery() { return null; },
    async findCommonnessByQueryAndDate() { return null; },
    async listCommonnessSnapshotsByGeneration() { return []; },
    async insertCommonnessIgnore() { throw new Error("not used in this test"); },
  };
}

// VIN 3MW5U7J05M8B33699 -> pattern 3MW5U7J0M
const VIN = "3MW5U7J05M8B33699";
const PAT = vinPatternOf(VIN);

describe("vinPatternOf", () => {
  it("picks positions 1-8 + 10", () => {
    expect(vinPatternOf("3MW5U7J05M8B33699")).toBe("3MW5U7J0M");
  });
  it("rejects non-17-char VINs", () => {
    expect(() => vinPatternOf("TOOSHORT")).toThrow(/17_char/);
  });
});

describe("catalogLookup", () => {
  it("hit: single variant", async () => {
    const store = stubStore({
      vinPatterns: { [PAT]: { vin_pattern: PAT, variant_id: 1, candidate_variant_ids: [] } },
      variants: { 1: v(1, 10, "M340i") },
      generations: { 10: g(10, "G20") },
    });
    const r = await catalogLookup(store, { vin: VIN });
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.variant.id).toBe(1);
      expect(r.generation.generation_code).toBe("G20");
      expect(r.ambiguous_resolved_by).toBeUndefined();
    }
  });

  it("miss: no vin_patterns row", async () => {
    const store = stubStore({ vinPatterns: {} });
    const r = await catalogLookup(store, { vin: VIN });
    expect(r.kind).toBe("miss");
    if (r.kind === "miss") expect(r.vin_pattern).toBe(PAT);
  });

  it("ambiguous: listing trim matches exactly one candidate -> hit with ambiguous_resolved_by", async () => {
    const store = stubStore({
      vinPatterns: {
        [PAT]: { vin_pattern: PAT, variant_id: null, candidate_variant_ids: [1, 2] },
      },
      variants: {
        1: v(1, 10, "Manual"),
        2: v(2, 10, "Automatic"),
      },
      generations: { 10: g(10, "E46") },
    });
    const r = await catalogLookup(store, { vin: VIN, listingTrim: "manual" });
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.variant.id).toBe(1);
      expect(r.ambiguous_resolved_by).toBe("listing_trim");
      expect(r.other_candidates?.map((c) => c.id)).toEqual([2]);
    }
  });

  it("ambiguous: no listing trim match -> first candidate, flagged ambiguous", async () => {
    const store = stubStore({
      vinPatterns: {
        [PAT]: { vin_pattern: PAT, variant_id: null, candidate_variant_ids: [2, 1] },
      },
      variants: {
        1: v(1, 10, "Manual"),
        2: v(2, 10, "Automatic"),
      },
      generations: { 10: g(10, "E46") },
    });
    const r = await catalogLookup(store, { vin: VIN, listingTrim: null });
    expect(r.kind).toBe("ambiguous");
    if (r.kind === "ambiguous") {
      // Order preserved: first candidate is the default pick.
      expect(r.candidates.map((c) => c.id)).toEqual([2, 1]);
      expect(r.generation?.generation_code).toBe("E46");
    }
  });

  it("ambiguous: trim matches 2+ candidates -> still ambiguous, no auto-pick", async () => {
    const store = stubStore({
      vinPatterns: {
        [PAT]: { vin_pattern: PAT, variant_id: null, candidate_variant_ids: [1, 2] },
      },
      variants: {
        1: v(1, 10, "Base"),
        2: v(2, 10, "Base"),
      },
      generations: { 10: g(10, "E46") },
    });
    const r = await catalogLookup(store, { vin: VIN, listingTrim: "Base" });
    expect(r.kind).toBe("ambiguous");
  });

  it("short VIN throws (wraps in vin_pattern_requires_17_char_vin)", async () => {
    const store = stubStore({});
    await expect(catalogLookup(store, { vin: "TOOSHORT" })).rejects.toThrow(/17_char/);
  });
});
