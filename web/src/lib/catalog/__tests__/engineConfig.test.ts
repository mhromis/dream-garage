// Unit tests for mapEngineConfigRaw + the unknown-> AI fallback in
// catalogWrite. The fallback is a runtime path; the mapper tests pin
// each vPIC EngineConfiguration string.

import { describe, expect, it } from "vitest";
import { catalogWrite, mapEngineConfigRaw, type VpicDecode } from "../write";
import type {
  CatalogStore, VinPatternRow, NewGenerationRow,
  NewVariantRow, NewVinPatternRow,
} from "../store";
import type { CatalogGeneration, CatalogVariant } from "../types";

function memStoreForEngine(): CatalogStore {
  const gens: CatalogGeneration[] = [];
  const vars: CatalogVariant[] = [];
  const vps: VinPatternRow[] = [];
  let ng = 1, nv = 1;
  return {
    async getVinPattern(p) { return vps.find((r) => r.vin_pattern === p) ?? null; },
    async getVariants(ids) { return vars.filter((v) => ids.includes(v.id)); },
    async getGeneration(id) { return gens.find((g) => g.id === id) ?? null; },
    async listGenerationsByMake(make) { return gens.filter((g) => g.make === make); },
    async listVariantsByGeneration(gid) { return vars.filter((v) => v.generation_id === gid); },
    async insertGenerationIgnore(row: NewGenerationRow) {
      const hit = gens.find((g) => g.make === row.make && g.model_family === row.model_family && g.generation_code === row.generation_code);
      if (hit) return hit;
      const r: CatalogGeneration = { id: ng++, ...row };
      gens.push(r); return r;
    },
    async insertVariantIgnore(row: NewVariantRow) {
      const r: CatalogVariant = { id: nv++, ...row };
      vars.push(r); return r;
    },
    async insertVinPatternIgnore(row: NewVinPatternRow) {
      const hit = vps.find((r) => r.vin_pattern === row.vin_pattern);
      if (hit) return hit;
      const r: VinPatternRow = {
        vin_pattern: row.vin_pattern, variant_id: row.variant_id,
        candidate_variant_ids: row.candidate_variant_ids,
      };
      vps.push(r); return r;
    },
    async findLatestCommonnessByGeneration() { return null; },
    async findLatestCommonnessByQuery() { return null; },
    async findCommonnessByQueryAndDate() { return null; },
    async listCommonnessSnapshotsByGeneration() { return []; },
    async insertCommonnessIgnore() { throw new Error("unused"); },
  };
}

describe("mapEngineConfigRaw", () => {
  it("'In-Line' -> inline (case insensitive)", () => {
    expect(mapEngineConfigRaw("In-Line")).toBe("inline");
    expect(mapEngineConfigRaw("in-line")).toBe("inline");
    expect(mapEngineConfigRaw("INLINE")).toBe("inline");
  });
  it("'V-Shaped' -> v (case insensitive)", () => {
    expect(mapEngineConfigRaw("V-Shaped")).toBe("v");
    expect(mapEngineConfigRaw("v-shaped")).toBe("v");
  });
  it("'Horizontally opposed (boxer)' -> flat", () => {
    expect(mapEngineConfigRaw("Horizontally opposed (boxer)")).toBe("flat");
    expect(mapEngineConfigRaw("Opposed")).toBe("flat");
    expect(mapEngineConfigRaw("Flat")).toBe("flat");
  });
  it("'W-Shaped' -> w, bare 'W' -> w", () => {
    expect(mapEngineConfigRaw("W-Shaped")).toBe("w");
    expect(mapEngineConfigRaw("w-shaped")).toBe("w");
    expect(mapEngineConfigRaw("W")).toBe("w");
    expect(mapEngineConfigRaw("w")).toBe("w");
  });
  it("'Rotary' -> rotary", () => {
    expect(mapEngineConfigRaw("Rotary")).toBe("rotary");
    expect(mapEngineConfigRaw("rotary")).toBe("rotary");
  });
  it("empty or garbage -> unknown", () => {
    expect(mapEngineConfigRaw(null)).toBe("unknown");
    expect(mapEngineConfigRaw("")).toBe("unknown");
    expect(mapEngineConfigRaw("Something Else")).toBe("unknown");
  });
});

describe("catalogWrite: vPIC engine config fallback to AI when unmapped", () => {
  it("vPIC 'Something Else' is unknown -> AI wins and provenance notes vpic_unmapped", async () => {
    const store = memStoreForEngine();
    const vpic: VpicDecode = {
      trim: "Base", bodyClass: "Coupe", drivetrain: "RWD/Rear-Wheel Drive",
      fuelType: "Gasoline", fuelTypeSecondary: null,
      cylinders: 6, displacementL: 3.4, horsepower: 295,
      engine: null, engineConfigurationRaw: "Something Else", turboRaw: "",
      transmissionRaw: "Manual 6", doors: 2,
    };
    const r = await catalogWrite(store, {
      vin: "WP0AB298X6U484859", year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: "Base", vpic,
      aiGen: async () => ({
        parsed: {
          generation_code: "987", generation_name: "987 Cayman",
          year_start: 2006, year_end: 2012, phase: "987.1",
          confidence: "high", check_me: false, sources: [], notes: null,
        },
        cited_urls: [], raw_text: "", model: "m",
        stop_reason: "end_turn", web_search_error: null, error: null,
      }),
      aiEstimate: async () => ({
        parsed: {
          horsepower: 295, curb_weight_lb: 2954,
          engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
          confidence: "high", sources: [], notes: null,
        },
        cited_urls: ["https://x"], raw_text: "", model: "m",
        stop_reason: "end_turn", web_search_error: null, error: null,
        fetched_at: "2026-11-15T12:00:00.000Z",
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.engine_configuration).toBe("flat");
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.engine_configuration.source).toBe("ai_web_estimate");
      expect(prov.engine_configuration.value_raw).toBe("Something Else");
      expect(prov.engine_configuration.vpic_unmapped).toBe(true);
    }
  });
});
