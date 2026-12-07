import { describe, expect, it } from "vitest";
import { catalogWrite, type VpicDecode } from "../write";
import type {
  CatalogStore, VinPatternRow, NewGenerationRow,
  NewVariantRow, NewVinPatternRow,
  CommonnessSnapshotRow, NewCommonnessSnapshotRow,
} from "../store";
import type { CatalogGeneration, CatalogVariant } from "../types";
import type { AiGenResult } from "../aiGen";
import type { AiEstimateResult } from "../aiEstimate";

// --- In-memory CatalogStore stub ------------------------------------------
function memStore(seed?: {
  generations?: CatalogGeneration[];
  variants?: CatalogVariant[];
  vinPatterns?: VinPatternRow[];
}): CatalogStore & { _generations: CatalogGeneration[]; _variants: CatalogVariant[]; _vinPatterns: VinPatternRow[] } {
  const generations: CatalogGeneration[] = (seed?.generations ?? []).map((g) => ({ ...g }));
  const variants: CatalogVariant[] = (seed?.variants ?? []).map((v) => ({ ...v }));
  const vinPatterns: VinPatternRow[] = (seed?.vinPatterns ?? []).map((v) => ({ ...v }));
  let nextGen = Math.max(0, ...generations.map((g) => g.id)) + 1;
  let nextVar = Math.max(0, ...variants.map((v) => v.id)) + 1;

  const matchGen = (row: NewGenerationRow) => generations.find(
    (g) => g.make === row.make && g.model_family === row.model_family && g.generation_code === row.generation_code,
  );
  const matchVar = (row: NewVariantRow) => variants.find(
    (v) =>
      v.generation_id === row.generation_id &&
      v.year === row.year &&
      (v.trim ?? null) === (row.trim ?? null) &&
      (v.body ?? null) === (row.body ?? null) &&
      (v.drivetrain ?? null) === (row.drivetrain ?? null) &&
      (v.displacement_l ?? null) === (row.displacement_l ?? null),
  );

  return {
    _generations: generations,
    _variants: variants,
    _vinPatterns: vinPatterns,
    async getVinPattern(p) { return vinPatterns.find((r) => r.vin_pattern === p) ?? null; },
    async getVariants(ids) { return variants.filter((v) => ids.includes(v.id)); },
    async getGeneration(id) { return generations.find((g) => g.id === id) ?? null; },
    async listGenerationsByMake(make) { return generations.filter((g) => g.make === make); },
    async listVariantsByGeneration(gid) { return variants.filter((v) => v.generation_id === gid); },
    async insertGenerationIgnore(row) {
      const existing = matchGen(row);
      if (existing) return existing;
      const newRow: CatalogGeneration = { id: nextGen++, ...row };
      generations.push(newRow);
      return newRow;
    },
    async insertVariantIgnore(row) {
      const existing = matchVar(row);
      if (existing) return existing;
      const newRow: CatalogVariant = { id: nextVar++, ...row };
      variants.push(newRow);
      return newRow;
    },
    async insertVinPatternIgnore(row: NewVinPatternRow) {
      const existing = vinPatterns.find((r) => r.vin_pattern === row.vin_pattern);
      if (existing) return existing;
      const newRow: VinPatternRow = {
        vin_pattern: row.vin_pattern,
        variant_id: row.variant_id,
        candidate_variant_ids: row.candidate_variant_ids,
      };
      vinPatterns.push(newRow);
      return newRow;
    },
    async findLatestCommonnessByGeneration() { return null; },
    async findLatestCommonnessByQuery() { return null; },
    async findCommonnessByQueryAndDate() { return null; },
    async listCommonnessSnapshotsByGeneration() { return []; },
    async insertCommonnessIgnore(row: NewCommonnessSnapshotRow): Promise<CommonnessSnapshotRow> {
      return { id: 1, ...row };
    },
  };
}

// --- AI stubs --------------------------------------------------------------
function aiGenStub(parsed: AiGenResult["parsed"]): AiGenResult {
  return {
    parsed, cited_urls: ["https://x.example/gen"], raw_text: "",
    model: "m", stop_reason: "end_turn", web_search_error: null, error: parsed ? null : "parse_failure",
  };
}
function aiEstimateStub(parsed: AiEstimateResult["parsed"]): AiEstimateResult {
  return {
    parsed, cited_urls: ["https://x.example/est"], raw_text: "",
    model: "m", stop_reason: "end_turn", web_search_error: null,
    error: parsed ? null : "parse_failure", fetched_at: "2026-11-15T12:00:00.000Z",
  };
}

// --- Fixtures --------------------------------------------------------------
const CAYMAN_VIN = "WP0AB298X6U484859";
const CAYMAN_VPIC: VpicDecode = {
  trim: "S", bodyClass: "Coupe", drivetrain: "RWD/Rear-Wheel Drive",
  fuelType: "Gasoline", fuelTypeSecondary: null,
  cylinders: 6, displacementL: 3.4, horsepower: 258,
  engine: null, engineConfigurationRaw: "", turboRaw: "",
  transmissionRaw: "Manual 6", doors: 2,
};
const CAYMAN_GEN = {
  generation_code: "987", generation_name: "987 Cayman", year_start: 2006,
  year_end: 2012, phase: "987.1", confidence: "high" as const,
  check_me: false, sources: [{ url: "x", note: "n" }], notes: null,
};

// --- Tests -----------------------------------------------------------------
describe("catalogWrite", () => {
  it("cold path: creates generation, variant, vin_pattern; D52 picks AI on 258 vs 295", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium",
        sources: [{ url: "https://cars.com/porsche", field: "horsepower" }],
        notes: null,
      }),
    });
    expect(r.read.kind).toBe("hit");
    if (r.read.kind === "hit") {
      expect(r.read.generation.generation_code).toBe("987");
      expect(r.read.variant.horsepower).toBe(295);
      expect(r.read.variant.body).toBe("coupe");
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.horsepower.source).toBe("ai_web_estimate");
      expect(prov.horsepower.vpic_value).toBe(258);
      expect(prov.horsepower.check_me).toBe(true);
    }
    expect(r.wrote).toEqual({ generation: true, variant: true, vin_pattern: true });
    expect(store._generations).toHaveLength(1);
    expect(store._variants).toHaveLength(1);
    expect(store._vinPatterns).toHaveLength(1);
  });

  it("cached generation: AI gen is NOT called", async () => {
    const store = memStore({ generations: [{
      id: 10, make: "PORSCHE", model_family: "Cayman", generation_code: "987",
      generation_name: "987 Cayman", year_start: 2006, year_end: 2012, provenance: {},
    }] });
    let aiGenCalled = 0;
    await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,
      aiGen: async () => { aiGenCalled++; return aiGenStub(CAYMAN_GEN); },
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    expect(aiGenCalled).toBe(0);
  });

  it("cached variant: AI estimate is NOT called", async () => {
    const gid = 10;
    const store = memStore({
      generations: [{
        id: gid, make: "PORSCHE", model_family: "Cayman", generation_code: "987",
        generation_name: "987 Cayman", year_start: 2006, year_end: 2012, provenance: {},
      }],
      variants: [{
        id: 100, generation_id: gid, year: 2006, trim: "S", phase: null, body: "coupe",
        doors: 2, drivetrain: "rwd", fuel_type: "Gasoline",
        engine: null, cylinders: 6, displacement_l: 3.4, horsepower: 295,
        curb_weight_lb: 2954, chassis_code: null, transmissions_available: [],
        engine_configuration: "flat", aspiration: "na", provenance: {},
      }],
    });
    let aiEstCalled = 0;
    const r = await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => { aiEstCalled++; return aiEstimateStub(null); },
    });
    expect(aiEstCalled).toBe(0);
    if (r.read.kind === "hit") expect(r.read.variant.id).toBe(100);
  });

  it("curated row survives: hand-set horsepower not overwritten by paste", async () => {
    const gid = 10;
    const store = memStore({
      generations: [{
        id: gid, make: "PORSCHE", model_family: "Cayman", generation_code: "987",
        generation_name: "HAND CURATED NAME", year_start: 2006, year_end: 2012, provenance: {},
      }],
      variants: [{
        id: 100, generation_id: gid, year: 2006, trim: "S", phase: null, body: "coupe",
        doors: 2, drivetrain: "rwd", fuel_type: "Gasoline",
        engine: null, cylinders: 6, displacement_l: 3.4, horsepower: 999,  // curated value
        curb_weight_lb: 2954, chassis_code: null, transmissions_available: [],
        engine_configuration: "flat", aspiration: "na", provenance: {},
      }],
    });
    const r = await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.horsepower).toBe(999);     // curated value still there
      expect(r.read.generation.generation_name).toBe("HAND CURATED NAME");
    }
  });

  it("HP agreement (<10%): vPIC wins, confidence high, delta recorded", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: "1FTFW1RG3KFA52883", year: 2019, make: "FORD", model: "F-150",
      listingTrim: "Raptor",
      vpic: {
        trim: "Raptor", bodyClass: "Pickup", drivetrain: "4WD/4-Wheel Drive/4x4",
        fuelType: "Gasoline", fuelTypeSecondary: null,
        cylinders: 6, displacementL: 3.5, horsepower: 450,
        engine: null, engineConfigurationRaw: "V-Shaped", turboRaw: "Yes",
        transmissionRaw: "Automatic 10", doors: 4,
      },
      aiGen: async () => aiGenStub({
        generation_code: "P552", generation_name: "P552 F-150", year_start: 2015,
        year_end: 2020, phase: null, confidence: "high", check_me: false,
        sources: [], notes: null,
      }),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 460, curb_weight_lb: 5700,  // 2.2% higher than vpic 450
        engine_configuration: "v", aspiration: "turbo", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.horsepower).toBe(450);
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.horsepower.source).toBe("vpic");
      expect(prov.horsepower.confidence).toBe("high");
      expect(prov.horsepower.vpic_value).toBe(450);   // always recorded
      expect(prov.horsepower.ai_value).toBe(460);
    }
  });

  it("pure BEV: engine/aspiration 'none', but AI still runs for HP and curb weight", async () => {
    const store = memStore();
    let aiEstCalled = 0;
    const r = await catalogWrite(store, {
      vin: "WVG5WVEB2SH609456", year: 2025, make: "VOLKSWAGEN", model: "ID. Buzz",
      listingTrim: "1st Edition",
      vpic: {
        trim: "1st Edition", bodyClass: "Minivan", drivetrain: "RWD/Rear-Wheel Drive",
        fuelType: "Electric", fuelTypeSecondary: null,
        cylinders: null, displacementL: null, horsepower: null,
        engine: null, engineConfigurationRaw: "", turboRaw: "",
        transmissionRaw: null, doors: 4,
      },
      aiGen: async () => aiGenStub({
        generation_code: "1st gen", generation_name: "1st gen ID. Buzz", year_start: 2024,
        year_end: null, phase: null, confidence: "medium", check_me: false,
        sources: [], notes: null,
      }),
      aiEstimate: async () => {
        aiEstCalled++;
        return aiEstimateStub({
          horsepower: 282, curb_weight_lb: 6197,
          engine_configuration: "unknown", aspiration: "unknown", drivetrain: "rwd",
          confidence: "medium", sources: [], notes: null,
        });
      },
    });
    expect(aiEstCalled).toBe(1);               // AI DID run
    if (r.read.kind === "hit") {
      expect(r.read.variant.engine_configuration).toBe("none");
      expect(r.read.variant.aspiration).toBe("none");
      expect(r.read.variant.horsepower).toBe(282);        // from AI
      expect(r.read.variant.curb_weight_lb).toBe(6197);   // from AI
    }
  });

  it("PHEV (i8) is treated as ICE, not pure electric", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: "WBY2Z4C51FV688476", year: 2015, make: "BMW", model: "i8",
      listingTrim: null,
      vpic: {
        trim: null, bodyClass: "Coupe", drivetrain: "AWD/All-Wheel Drive",
        // vPIC on an i8: Primary Gasoline, Secondary Electric. Either way
        // it's not pure electric.
        fuelType: "Gasoline", fuelTypeSecondary: "Electric",
        cylinders: 3, displacementL: 1.5, horsepower: 357,
        engine: null, engineConfigurationRaw: "In-Line", turboRaw: "Yes",
        transmissionRaw: "Automatic 6", doors: 2,
      },
      aiGen: async () => aiGenStub({
        generation_code: "I12", generation_name: "I12 i8", year_start: 2014,
        year_end: 2020, phase: null, confidence: "high", check_me: false,
        sources: [], notes: null,
      }),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 357, curb_weight_lb: 3455,
        engine_configuration: "inline", aspiration: "turbo", drivetrain: "rwd",
        confidence: "high", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      // PHEV: real ICE engine config, not "none".
      expect(r.read.variant.engine_configuration).toBe("inline");
      expect(r.read.variant.aspiration).toBe("turbo");
    }
  });

  it("phase: when generation is newly created, variant stores ai_gen.phase", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,
      aiGen: async () => aiGenStub(CAYMAN_GEN),   // CAYMAN_GEN.phase = "987.1"
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.phase).toBe("987.1");
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.phase.source).toBe("ai_web_estimate");
    }
  });

  it("phase: variant of an existing generation stores null with a gap note", async () => {
    const gid = 10;
    const store = memStore({
      generations: [{
        id: gid, make: "PORSCHE", model_family: "Cayman", generation_code: "987",
        generation_name: "987 Cayman", year_start: 2006, year_end: 2012, provenance: {},
      }],
    });
    const r = await catalogWrite(store, {
      // Different-tuple VIN so it inserts a new variant under the
      // already-existing generation: horsepower differs from CAYMAN_VPIC.
      vin: "WP0AB29847U700001", year: 2007, make: "PORSCHE", model: "Cayman",
      listingTrim: "S",
      vpic: { ...CAYMAN_VPIC, displacementL: 3.4, horsepower: 295 },
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.phase).toBeNull();
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.phase.source).toBe("none");
      expect(prov.phase.gap).toBe("phase_from_existing_generation");
    }
  });

  it("two different VINs of the same variant resolve to ONE variant row with ONE insert", async () => {
    const store = memStore();
    // First paste: link mode with listing trim.
    const r1 = await catalogWrite(store, {
      vin: "WP0AB298X6U484859", year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: "S", vpic: CAYMAN_VPIC,
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    // Second paste: VIN-only, different VIN but same variant tuple.
    // (Serial differs from CAYMAN_VIN; VIN pattern
    // still matches, so this also tests that the write path does the
    // right thing when another VIN already saved this variant.)
    const otherVin = "WP0AB29846U781999";
    const r2 = await catalogWrite(store, {
      vin: otherVin, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "medium", sources: [], notes: null,
      }),
    });
    expect(store._generations).toHaveLength(1);
    expect(store._variants).toHaveLength(1);
    if (r1.read.kind === "hit" && r2.read.kind === "hit") {
      expect(r1.read.variant.id).toBe(r2.read.variant.id);
    }
  });

  it("vPIC 3-Series matches an existing '3 Series' generation (no duplicate)", async () => {
    const store = memStore({
      generations: [{
        id: 1, make: "BMW", model_family: "3 Series", generation_code: "G20",
        generation_name: "G20 3 Series", year_start: 2019, year_end: null, provenance: {},
      }],
    });
    const r = await catalogWrite(store, {
      vin: "3MW5U7J05M8B33699", year: 2021, make: "BMW", model: "3-Series",  // hyphenated
      listingTrim: null,
      vpic: {
        trim: "M340i", bodyClass: "Sedan/Saloon", drivetrain: null,
        fuelType: "Gasoline", fuelTypeSecondary: null,
        cylinders: 6, displacementL: 3.0, horsepower: 382,
        engine: null, engineConfigurationRaw: "", turboRaw: "Yes",
        transmissionRaw: "Automatic 8", doors: 4,
      },
      aiGen: async () => aiGenStub({
        generation_code: "G20", generation_name: "G20 3 Series", year_start: 2019,
        year_end: null, phase: null, confidence: "high", check_me: false,
        sources: [], notes: null,
      }),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 382, curb_weight_lb: 3850,
        engine_configuration: "inline", aspiration: "turbo", drivetrain: "rwd",
        confidence: "high", sources: [], notes: null,
      }),
    });
    expect(store._generations).toHaveLength(1);   // did not duplicate
    if (r.read.kind === "hit") expect(r.read.generation.id).toBe(1);
  });

  it("D55 drivetrain: vPIC blank + listing 'RWD' -> rwd from listing, confidence not AI", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: "6G2EP57W59L310351", year: 2009, make: "PONTIAC", model: "G8",
      listingTrim: "GXP",
      listingDrivetrain: "RWD",
      vpic: {
        trim: "GXP", bodyClass: "Sedan/Saloon", drivetrain: null,
        fuelType: "Gasoline", fuelTypeSecondary: null,
        cylinders: 8, displacementL: 6.2, horsepower: null,
        engine: null, engineConfigurationRaw: "V-Shaped", turboRaw: "",
        transmissionRaw: "Manual 6", doors: 4,
      },
      aiGen: async () => aiGenStub({
        generation_code: "VE", generation_name: "VE G8 GXP",
        year_start: 2008, year_end: 2009, phase: null,
        confidence: "high", check_me: false, sources: [], notes: null,
      }),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 415, curb_weight_lb: 4050,
        engine_configuration: "v", aspiration: "na", drivetrain: "awd",  // AI says awd (wrong)
        confidence: "high", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.drivetrain).toBe("rwd");   // listing beat the AI
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.drivetrain.source).toBe("listing");
      expect(prov.drivetrain.value).toBe("rwd");
    }
  });

  it("D55 drivetrain: all blank -> AI estimate used, stored LOW (D43), check_me", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: "6G2EP57W99L300001", year: 2009, make: "PONTIAC", model: "G8",
      listingTrim: null,
      vpic: {
        trim: "GT", bodyClass: "Sedan/Saloon", drivetrain: null,
        fuelType: "Gasoline", fuelTypeSecondary: null,
        cylinders: 8, displacementL: 6.0, horsepower: 361,
        engine: null, engineConfigurationRaw: "V-Shaped", turboRaw: "",
        transmissionRaw: "Automatic 6", doors: 4,
      },
      aiGen: async () => aiGenStub({
        generation_code: "VE", generation_name: "VE G8",
        year_start: 2008, year_end: 2009, phase: null,
        confidence: "high", check_me: false, sources: [], notes: null,
      }),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 361, curb_weight_lb: 3922,
        engine_configuration: "v", aspiration: "na", drivetrain: "rwd",
        confidence: "high", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.drivetrain).toBe("rwd");
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.drivetrain.source).toBe("ai_web_estimate");
      expect(prov.drivetrain.confidence).toBe("low");
      expect(prov.drivetrain.ai_self_confidence).toBe("high");
      expect(prov.drivetrain.check_me).toBe(true);
    }
  });

  it("D43: AI-sourced curb weight and engine_configuration stored LOW with ai_self_confidence", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: "S",
      vpic: { ...CAYMAN_VPIC, engineConfigurationRaw: "" },  // force engine_config to AI
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "high", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.curb_weight_lb.source).toBe("ai_web_estimate");
      expect(prov.curb_weight_lb.confidence).toBe("low");
      expect(prov.curb_weight_lb.ai_self_confidence).toBe("high");
      expect(prov.engine_configuration.source).toBe("ai_web_estimate");
      expect(prov.engine_configuration.confidence).toBe("low");
      expect(prov.engine_configuration.ai_self_confidence).toBe("high");
    }
  });

  it("transmissions: EPA codes stored when supplied, source=epa_fueleconomy", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: "6G2EP57W59L310351", year: 2009, make: "PONTIAC", model: "G8",
      listingTrim: "GXP", listingDrivetrain: "RWD",
      vpic: {
        trim: "GXP", bodyClass: "Sedan/Saloon", drivetrain: null,
        fuelType: "Gasoline", fuelTypeSecondary: null,
        cylinders: 8, displacementL: 6.2, horsepower: null,
        engine: null, engineConfigurationRaw: "V-Shaped", turboRaw: "",
        transmissionRaw: "Manual 6", doors: 4,
      },
      epa: {
        curbWeightLb: null,
        transmissionsAvailable: ["M6", "A6"],
        transmissionsSource: "epa",
        transmissionsProbed: ["Manual 6-spd", "Automatic 6-spd"],
      },
      aiGen: async () => aiGenStub({
        generation_code: "VE", generation_name: "VE G8 GXP",
        year_start: 2008, year_end: 2009, phase: null,
        confidence: "high", check_me: false, sources: [], notes: null,
      }),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 415, curb_weight_lb: 4050,
        engine_configuration: "v", aspiration: "na", drivetrain: "rwd",
        confidence: "high", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.transmissions_available).toEqual(["M6", "A6"]);
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.transmissions_available.source).toBe("epa_fueleconomy");
    }
  });

  it("transmissions: EPA empty -> fall back to vPIC TransmissionStyle (single code)", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: CAYMAN_VIN, year: 2006, make: "PORSCHE", model: "Cayman",
      listingTrim: null, vpic: CAYMAN_VPIC,   // transmissionRaw: "Manual 6"
      epa: { curbWeightLb: null, transmissionsAvailable: [] },
      aiGen: async () => aiGenStub(CAYMAN_GEN),
      aiEstimate: async () => aiEstimateStub({
        horsepower: 295, curb_weight_lb: 2954,
        engine_configuration: "flat", aspiration: "na", drivetrain: "rwd",
        confidence: "high", sources: [], notes: null,
      }),
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.transmissions_available).toEqual(["M6"]);
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.transmissions_available.source).toBe("vpic");
    }
  });

  // D57: vPIC reports 4.6L V8, EPA matches 6.0L V8 (confident). The
  // resolved engine wins for storage and identity-lookup; trim stays
  // "Base" (vPIC); provenance records the conflict with the AI's
  // trim_for_engine as a display label.
  const G8_VIN = "6G2EC57Y38L540191";
  const G8_VPIC_WRONG_ENGINE: VpicDecode = {
    trim: "Base", bodyClass: "Sedan/Saloon", drivetrain: "Rear-Wheel Drive",
    fuelType: "Gasoline", fuelTypeSecondary: null,
    cylinders: 8, displacementL: 4.6, horsepower: null,
    engine: "LD8 V-Shaped", engineConfigurationRaw: "V-Shaped", turboRaw: "",
    transmissionRaw: "Automatic 6", doors: 4,
  };
  const G8_GEN = {
    generation_code: "VE", generation_name: "VE Holden Commodore (Pontiac G8)", year_start: 2008,
    year_end: 2009, phase: null, confidence: "high" as const,
    check_me: false, sources: [{ url: "x", note: "n" }], notes: null,
  };
  const G8_AI_GT = {
    horsepower: 361, curb_weight_lb: 3944,
    engine_configuration: "v" as const, aspiration: "na" as const, drivetrain: "rwd" as const,
    trim_for_engine: "GT",
    confidence: "medium" as const,
    sources: [{ url: "https://x.example/g8gt", field: "horsepower" }],
    notes: null,
  };

  it("D57: vPIC/EPA engine conflict -> EPA engine stored, identity trim stays vPIC, " +
     "provenance.trim carries check_me + reason + ai_trim_for_engine", async () => {
    const store = memStore();
    let promptSawEngine6L = false;
    const r = await catalogWrite(store, {
      vin: G8_VIN, year: 2008, make: "PONTIAC", model: "G8",
      listingTrim: null, vpic: G8_VPIC_WRONG_ENGINE,
      epa: {
        curbWeightLb: null, transmissionsAvailable: ["A6"],
        pickedCylinders: 8, pickedDisplacementL: 6.0, pickedUncertain: false,
      },
      aiGen: async () => aiGenStub(G8_GEN),
      aiEstimate: async (args) => {
        if (args.engine_hint?.cylinders === 8 && args.engine_hint?.displacementL === 6.0
            && args.engine_hint?.confidence === "confident") {
          promptSawEngine6L = true;
        }
        return aiEstimateStub(G8_AI_GT);
      },
    });
    expect(promptSawEngine6L).toBe(true);
    expect(r.read.kind).toBe("hit");
    if (r.read.kind === "hit") {
      // Storage uses resolved engine (EPA on confident conflict).
      expect(r.read.variant.displacement_l).toBe(6.0);
      expect(r.read.variant.cylinders).toBe(8);
      expect(r.read.variant.horsepower).toBe(361);
      // Engine string is rebuilt from the resolved fields; vPIC's
      // wrong "LD8 V-Shaped" does NOT persist on the row.
      expect(r.read.variant.engine).toBe("6.0L V8");
      // Identity trim stays vPIC's.
      expect(r.read.variant.trim).toBe("Base");
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.trim.check_me).toBe(true);
      expect(prov.trim.reason).toBe("vpic_engine_conflict");
      expect(prov.trim.ai_trim_for_engine).toBe("GT");
      const vpicEng = prov.trim.vpic_engine as { displacementL: number; engineModel: string };
      expect(vpicEng.displacementL).toBe(4.6);
      // vPIC's original engine string is preserved for the audit.
      expect(vpicEng.engineModel).toBe("LD8 V-Shaped");
      expect((prov.trim.epa_engine as { displacementL: number }).displacementL).toBe(6.0);
    }
  });

  it("D57: a second paste of the same conflicted VIN pattern hits the SAME variant row " +
     "(lookup keyed by resolved displacement, not vPIC's)", async () => {
    const store = memStore();
    // First paste creates the row.
    const r1 = await catalogWrite(store, {
      vin: G8_VIN, year: 2008, make: "PONTIAC", model: "G8",
      listingTrim: null, vpic: G8_VPIC_WRONG_ENGINE,
      epa: {
        curbWeightLb: null, transmissionsAvailable: ["A6"],
        pickedCylinders: 8, pickedDisplacementL: 6.0, pickedUncertain: false,
      },
      aiGen: async () => aiGenStub(G8_GEN),
      aiEstimate: async () => aiEstimateStub(G8_AI_GT),
    });
    expect(r1.wrote.variant).toBe(true);
    const firstId = r1.read.kind === "hit" ? r1.read.variant.id : null;
    expect(firstId).not.toBeNull();

    // Second paste: same vPIC + same confident EPA pick -> no new AI call,
    // no new variant row.
    let aiEstCalls = 0;
    const r2 = await catalogWrite(store, {
      vin: "6G2EC57Y58L999999",   // different serial, same pattern-relevant head
      year: 2008, make: "PONTIAC", model: "G8",
      listingTrim: null, vpic: G8_VPIC_WRONG_ENGINE,
      epa: {
        curbWeightLb: null, transmissionsAvailable: ["A6"],
        pickedCylinders: 8, pickedDisplacementL: 6.0, pickedUncertain: false,
      },
      aiGen: async () => aiGenStub(G8_GEN),
      aiEstimate: async () => { aiEstCalls++; return aiEstimateStub(G8_AI_GT); },
    });
    expect(r2.wrote.variant).toBe(false);
    expect(aiEstCalls).toBe(0);
    if (r2.read.kind === "hit") {
      expect(r2.read.variant.id).toBe(firstId);
    }
  });

  it("D57: uncertain EPA pick does NOT override vPIC; identity + storage keep vPIC values; " +
     "conflict flag still set on provenance.trim", async () => {
    const store = memStore();
    const r = await catalogWrite(store, {
      vin: G8_VIN, year: 2008, make: "PONTIAC", model: "G8",
      listingTrim: null, vpic: G8_VPIC_WRONG_ENGINE,
      epa: {
        curbWeightLb: null, transmissionsAvailable: ["A6"],
        pickedCylinders: 8, pickedDisplacementL: 6.0, pickedUncertain: true,
      },
      aiGen: async () => aiGenStub(G8_GEN),
      aiEstimate: async (args) => {
        // "likely" confidence propagates on uncertain pick.
        expect(args.engine_hint?.confidence).toBe("likely");
        return aiEstimateStub(G8_AI_GT);
      },
    });
    if (r.read.kind === "hit") {
      expect(r.read.variant.displacement_l).toBe(4.6);
      expect(r.read.variant.cylinders).toBe(8);
      const prov = r.read.variant.provenance as Record<string, Record<string, unknown>>;
      expect(prov.trim.check_me).toBe(true);
      expect(prov.trim.reason).toBe("vpic_engine_conflict");
    }
  });
});

// --- displacement_l precision (numeric(4,2)) -------------------------------
// vPIC reports the VW W8 as 3.999 L; Postgres stores 4.00. Before the fix
// the insert re-read (by the unrounded value) missed its own row and threw
// supabase_variant_insert_vanished, and a re-run missed the existing
// variant and paid for the AI estimate again. Made-up VIN, real W8 pattern.
const W8_VIN = "WVWZK63BX3E571620";
const W8_VPIC: VpicDecode = {
  trim: "W8 4Motion", bodyClass: "Wagon", drivetrain: "AWD/All-Wheel Drive",
  fuelType: "Gasoline", fuelTypeSecondary: null,
  cylinders: 8, displacementL: 3.999, horsepower: 270,
  engine: null, engineConfigurationRaw: "", turboRaw: "",
  transmissionRaw: "", doors: 4,
};
const W8_GEN = {
  generation_code: "B5", generation_name: "B5 Passat", year_start: 1996,
  year_end: 2005, phase: "B5.5", confidence: "high" as const,
  check_me: false, sources: [{ url: "x", note: "n" }], notes: null,
};
const W8_AI = {
  horsepower: 270, curb_weight_lb: 3847,
  engine_configuration: "w" as const, aspiration: "na" as const, drivetrain: "awd" as const,
  confidence: "medium" as const, sources: [{ url: "https://x.example/w8", field: "horsepower" }], notes: null,
};

// Postgres-like variant insert: stores displacement rounded to 2 decimals,
// then re-reads by the caller's exact values (as supabase.ts does).
function pgLikeStore() {
  const s = memStore();
  s.insertVariantIgnore = async (row) => {
    const stored = row.displacement_l == null ? null : Math.round(row.displacement_l * 100) / 100;
    const same = (v: CatalogVariant) => v.generation_id === row.generation_id && v.year === row.year &&
      (v.trim ?? null) === (row.trim ?? null) && (v.body ?? null) === (row.body ?? null) &&
      (v.drivetrain ?? null) === (row.drivetrain ?? null);
    if (!s._variants.some((v) => same(v) && v.displacement_l === stored)) {
      s._variants.push({ id: 100 + s._variants.length, ...row, displacement_l: stored });
    }
    const got = s._variants.find((v) => same(v) && (v.displacement_l ?? null) === (row.displacement_l ?? null));
    if (!got) throw new Error("supabase_variant_insert_vanished");
    return got;
  };
  return s;
}

describe("catalogWrite: displacement precision", () => {
  it("vPIC 3.999 L: variant stored at 4, re-read finds it, vin_pattern written", async () => {
    const store = pgLikeStore();
    const r = await catalogWrite(store, {
      vin: W8_VIN, year: 2003, make: "VOLKSWAGEN", model: "Passat",
      listingTrim: "W8 4Motion", vpic: W8_VPIC,
      aiGen: async () => aiGenStub(W8_GEN),
      aiEstimate: async () => aiEstimateStub(W8_AI),
    });
    expect(r.read.kind).toBe("hit");
    if (r.read.kind === "hit") {
      expect(r.read.variant.displacement_l).toBe(4);
      expect(r.read.variant.body).toBe("wagon");
    }
    expect(store._vinPatterns).toHaveLength(1);
  });

  it("re-run with the variant already stored at 4 and no vin_pattern: reuses it, no AI estimate", async () => {
    const store = pgLikeStore();
    await catalogWrite(store, {
      vin: W8_VIN, year: 2003, make: "VOLKSWAGEN", model: "Passat",
      listingTrim: "W8 4Motion", vpic: W8_VPIC,
      aiGen: async () => aiGenStub(W8_GEN),
      aiEstimate: async () => aiEstimateStub(W8_AI),
    });
    store._vinPatterns.length = 0;   // the state the failed paste left behind
    const variantsBefore = store._variants.length;
    const r = await catalogWrite(store, {
      vin: W8_VIN, year: 2003, make: "VOLKSWAGEN", model: "Passat",
      listingTrim: "W8 4Motion", vpic: W8_VPIC,
      aiGen: async () => { throw new Error("aiGen must not be called"); },
      aiEstimate: async () => { throw new Error("aiEstimate must not be called"); },
    });
    expect(r.read.kind).toBe("hit");
    expect(store._variants.length).toBe(variantsBefore);
    expect(store._vinPatterns).toHaveLength(1);
  });
});
