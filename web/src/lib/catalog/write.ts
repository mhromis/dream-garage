// Catalog write path (v0.2 commit 3).
//
// For a VIN that catalogLookup returned `miss`:
//   1. Pick model_family via modelFamily table (M340i -> 3 Series).
//   2. Find or insert the generation (normalized-family comparison
//      against existing rows; insert then re-read; AI call if miss).
//   3. Find or insert the variant (normalized-trim comparison against
//      the generation's variants; insert then re-read; AI estimate
//      call for HP / curb weight / engine_configuration / aspiration
//      whenever we're inserting).
//   4. Insert the VIN pattern pointing at the variant.
//
// Every INSERT is ON CONFLICT DO NOTHING; the re-read after each
// insert means a curated row (hand-edited by Max) survives untouched.

import "server-only";
import type { CatalogRead, CatalogGeneration, CatalogVariant } from "./types";
import { vinPatternOf } from "./types";
import type { CatalogStore, NewVariantRow } from "./store";
import type { AiGenResult } from "./aiGen";
import type { AiEstimateResult, AiEstimateInput } from "./aiEstimate";
import { modelFamilyOf, findGenerationFor, normalizeFamily } from "./modelFamily";
import { pickTrim, normalizeTrim } from "./trimKey";
import { pickHorsepower, type HpProvenance } from "./hpPick";
import { mapBody, type CanonicalBody } from "./body";

export interface VpicDecode {
  trim: string | null;
  bodyClass: string | null;
  drivetrain: string | null;
  fuelType: string | null;                   // vPIC FuelTypePrimary
  fuelTypeSecondary: string | null;          // vPIC FuelTypeSecondary ("Electric" on PHEV)
  cylinders: number | null;
  displacementL: number | null;
  horsepower: number | null;
  engine: string | null;
  engineConfigurationRaw: string | null;    // vPIC EngineConfiguration ("V-Shaped")
  turboRaw: string | null;                   // vPIC Turbo ("Yes" / "")
  transmissionRaw: string | null;            // vPIC TransmissionStyle (+ speeds)
  doors: number | null;
  vpicMakeId?: number | null;
  vpicModelId?: number | null;
  plantCountry?: string | null;
}

export interface EpaBest {
  curbWeightLb: number | null;
  transmissionsAvailable: string[];        // D43-normalized codes (M6, A6, SA6, AV, ...)
  transmissionsSource?: "epa" | "none";
  transmissionsProbed?: string[];          // raw EPA trany strings seen (for provenance)
  // D57: engine signature of the EPA vehicle the matcher picked, so
  // the AI estimate can be prompted on an actual engine instead of
  // vPIC's label. `pickedUncertain` reflects EpaMatch.uncertain: when
  // true, treat the pick as "likely" only — the conflict rule does
  // NOT override vPIC on uncertain picks.
  pickedCylinders?: number | null;
  pickedDisplacementL?: number | null;
  pickedUncertain?: boolean;
}

// D57: tolerance for calling a vPIC/EPA displacement a conflict. The
// 0.2L band covers rounding and badge differences (3.0 vs 3.1) that
// are not meaningful engine swaps.
export const ENGINE_DISPL_TOLERANCE_L = 0.2;

// D57: build a short engine label from catalog fields (never an RPO
// code — those only come from a provider that returned one). Used
// when EPA's engine overrode vPIC's, so a row like G8 GT stores
// "6.0L V8" instead of vPIC's bogus "LD8 V-Shaped".
export function buildEngineLabel(
  displL: number | null,
  cyl: number | null,
  cfg: string | null,
): string | null {
  if (displL == null && cyl == null) return null;
  const disp = displL != null ? `${displL.toFixed(1)}L` : "";
  if (cfg === "rotary") {
    const cylPart = cyl != null ? `${cyl}-rotor` : "rotary";
    return [disp, cylPart].filter(Boolean).join(" ").trim();
  }
  const abbr =
    cfg === "v" ? "V" :
    cfg === "inline" ? "I" :
    cfg === "flat" ? "flat-" :
    cfg === "w" ? "W" :
    "";
  const cylPart = cyl != null ? (abbr ? `${abbr}${cyl}` : `${cyl}cyl`) : "";
  return [disp, cylPart].filter(Boolean).join(" ").trim() || null;
}

export interface EngineSignature {
  cylinders: number | null;
  displacementL: number | null;
}

export function engineConflict(vpic: EngineSignature, epa: EngineSignature): boolean {
  if (vpic.cylinders == null || vpic.displacementL == null) return false;
  if (epa.cylinders == null || epa.displacementL == null) return false;
  if (vpic.cylinders !== epa.cylinders) return true;
  if (Math.abs(vpic.displacementL - epa.displacementL) > ENGINE_DISPL_TOLERANCE_L) return true;
  return false;
}

export interface ResolvedEngine {
  cylinders: number | null;
  displacementL: number | null;
  source: "vpic" | "epa_override";
  conflict: boolean;
}

// variants.displacement_l is numeric(4,2). Round to that precision so the
// value used for identity (sibling lookup, insert re-read) is the value
// Postgres stores: vPIC reports the W8 as 3.999, stored as 4.00, and an
// unrounded 3.999 made the re-read miss its own row
// (supabase_variant_insert_vanished).
export function toStoredDisplacement(l: number | null): number | null {
  return l == null ? null : Math.round(l * 100) / 100;
}

// EPA overrides vPIC only on a confident conflict. An uncertain EPA
// pick keeps vPIC's values for identity and storage; the conflict
// flag is still useful to the caller for a check_me on the trim.
export function resolveEngine(
  vpic: EngineSignature, epa: EngineSignature | null, epaConfident: boolean,
): ResolvedEngine {
  const conflict = epa != null ? engineConflict(vpic, epa) : false;
  if (conflict && epaConfident && epa) {
    return {
      cylinders: epa.cylinders,
      displacementL: toStoredDisplacement(epa.displacementL),
      source: "epa_override",
      conflict: true,
    };
  }
  return {
    cylinders: vpic.cylinders,
    displacementL: toStoredDisplacement(vpic.displacementL),
    source: "vpic",
    conflict,
  };
}

export interface WritePathInput {
  vin: string;
  year: number;
  make: string;        // UPPERCASE, as stored in generations.make
  model: string;       // vPIC Model (pre-family-mapping)
  listingTrim?: string | null;
  listingDrivetrain?: string | null;       // D55: from the listing page (post-assemble EPA fallback included)
  vpic: VpicDecode;
  epa?: EpaBest;
  // Injected for tests. The pipeline version passes real callers.
  aiGen: (args: { year: number; make: string; model: string; trim?: string | null; engine?: string | null }) => Promise<AiGenResult>;
  aiEstimate: (args: AiEstimateInput) => Promise<AiEstimateResult>;
}

// vPIC TransmissionStyle fallback: normalize "Manual/Standard 6",
// "Automatic 8", "Continuously Variable Transmission (CVT)" to one
// D43 code (M6, A8, AV). Speeds optional.
export function normalizeVpicTransmission(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (/cvt|continuously\s+variable/i.test(t)) return "AV";
  if (/automated\s+manual|\bAMT\b/i.test(t)) {
    const m = /(\d+)/.exec(t);
    return m ? `SA${m[1]}` : "SA";
  }
  if (/manual/i.test(t)) {
    const m = /(\d+)/.exec(t);
    return m ? `M${m[1]}` : "M";
  }
  if (/automatic|auto\b/i.test(t)) {
    const m = /(\d+)/.exec(t);
    return m ? `A${m[1]}` : "A";
  }
  return null;
}

// D55: normalize any drivetrain string (vPIC "RWD/Rear-Wheel Drive",
// listing "2 wheel drive - rear", AI "rwd") to the canonical enum
// {rwd, fwd, awd, 4wd, null}.
//
// Body context splits awd from 4wd when the raw value says "4WD" or
// "4-Wheel Drive" without specifying which: a truck or SUV gets '4wd'
// (selectable part-time 4WD is the overwhelming default there), a
// passenger body (coupe, sedan, hatchback, wagon, minivan, convertible)
// gets 'awd'. Plain "AWD" / "All-Wheel Drive" always maps to awd
// regardless of body.
export type CanonicalDrivetrain = "rwd" | "fwd" | "awd" | "4wd";

export function normalizeDrivetrain(
  s: string | null | undefined,
  body?: string | null,
): CanonicalDrivetrain | null {
  if (!s) return null;
  const t = s.toLowerCase();
  // All-wheel: explicit AWD / all-wheel. Body doesn't change this.
  if (/(^|[^a-z])(awd|all[-\s]?wheel)/.test(t)) return "awd";
  // 4WD / 4-wheel / 4x4 / part-time: body decides between 4wd and awd.
  if (/(^|[^a-z])(4wd|4[-\s]?wheel|4x4|part.?time)/.test(t)) {
    const b = (body || "").toLowerCase();
    return b === "truck" || b === "suv" ? "4wd" : "awd";
  }
  // Front.
  if (/(^|[^a-z])(fwd|front[-\s]?wheel|2\s*wheel\s*drive\s*-\s*front)/.test(t)) return "fwd";
  // Rear.
  if (/(^|[^a-z])(rwd|rear[-\s]?wheel|2\s*wheel\s*drive\s*-\s*rear|2wd|2[-\s]?wheel)/.test(t)) return "rwd";
  return null;
}

export interface WritePathResult {
  read: CatalogRead;             // kind='hit' after a successful create
  wrote: {
    generation: boolean;
    variant: boolean;
    vin_pattern: boolean;
  };
  errors: string[];
}

export function mapEngineConfigRaw(raw: string | null): string {
  if (!raw) return "unknown";
  const r = raw.toLowerCase();
  if (/opposed|boxer|flat/.test(r)) return "flat";
  if (/rotary/.test(r)) return "rotary";
  if (/^w-?shaped$|^w$/.test(r)) return "w";
  if (/in-?line/.test(r)) return "inline";
  if (/v-?shaped/.test(r)) return "v";
  return "unknown";
}

export function isPureElectric(vpic: VpicDecode): boolean {
  const primary = (vpic.fuelType || "").toLowerCase();
  const secondary = (vpic.fuelTypeSecondary || "").toLowerCase();
  // PHEV has FuelTypePrimary=Electric AND FuelTypeSecondary=Gasoline (or
  // Primary=Gasoline AND Secondary=Electric on a BMW i8). Require pure
  // EV: Electric primary and no ICE secondary.
  return primary === "electric" && secondary === "";
}

export async function catalogWrite(
  store: CatalogStore,
  input: WritePathInput,
): Promise<WritePathResult> {
  const errors: string[] = [];
  const wrote = { generation: false, variant: false, vin_pattern: false };

  const family = modelFamilyOf(input.make, input.model);

  // 1. Generation
  const existingGens = await store.listGenerationsByMake(input.make);
  let generation = findGenerationFor(input.make, family, input.year, existingGens);
  let generationWasCreated = false;
  let newGenPhase: string | null = null;

  if (!generation) {
    const gen = await input.aiGen({
      year: input.year, make: input.make, model: family,
      trim: input.listingTrim ?? input.vpic.trim ?? null,
      engine: input.vpic.engine ?? null,
    });
    if (!gen.parsed) {
      errors.push(`ai_gen_failed: ${gen.error ?? "unknown"}`);
      return { read: { kind: "miss", vin_pattern: vinPatternOf(input.vin) }, wrote, errors };
    }
    const p = gen.parsed;
    generation = await store.insertGenerationIgnore({
      make: input.make,
      model_family: family,
      generation_code: p.generation_code,
      generation_name: p.generation_name,
      year_start: p.year_start,
      year_end: p.year_end,
      provenance: {
        generation_code: {
          source: "ai_web_estimate",
          confidence: p.confidence,
          check_me: p.check_me,
          urls: gen.cited_urls.slice(0, 3),
          notes: p.notes,
          fetched_at: new Date().toISOString(),
        },
      },
    });
    // insertGenerationIgnore re-reads, so if a curated row with the
    // same natural key already existed, that one is returned.
    wrote.generation = normalizeFamily(generation.model_family) === normalizeFamily(family)
      && generation.generation_code === p.generation_code;
    generationWasCreated = wrote.generation;
    newGenPhase = p.phase;
  }

  // 2. Variant
  const trim = pickTrim(input.vpic.trim, input.listingTrim ?? null);
  const canonicalBody = mapBody(
    input.vpic.bodyClass, input.make, generation.model_family, generation.generation_code,
  );

  // D55 drivetrain chain, resolved BEFORE the variant key is formed:
  //   vPIC DriveType -> listing -> (AI, filled in later if we insert).
  // The pre-AI resolution is enough to key the lookup for a non-blank
  // row; if both vPIC and listing are blank, we still key on null and
  // let the AI estimate step add the drivetrain for the insert path.
  const vpicDriveCode = normalizeDrivetrain(input.vpic.drivetrain, canonicalBody);
  const listingDriveCode = normalizeDrivetrain(input.listingDrivetrain ?? null, canonicalBody);
  const preAiDrivetrain: string | null = vpicDriveCode ?? listingDriveCode ?? null;

  // D57: resolve the engine (cylinders + displacement) BEFORE lookup.
  // When vPIC and EPA disagree on cylinders or displacement beyond
  // 0.2L, and the EPA pick is confident (not uncertain), the EPA
  // engine wins for both identity and storage. On an uncertain EPA
  // pick we keep vPIC's values; the conflict flag still rides on the
  // trim provenance so a reviewer can see it.
  const epaEngine: EngineSignature | null =
    input.epa && (input.epa.pickedCylinders != null || input.epa.pickedDisplacementL != null)
      ? { cylinders: input.epa.pickedCylinders ?? null, displacementL: input.epa.pickedDisplacementL ?? null }
      : null;
  const epaConfident = !(input.epa?.pickedUncertain === true);
  const resolvedEngine = resolveEngine(
    { cylinders: input.vpic.cylinders, displacementL: input.vpic.displacementL },
    epaEngine, epaConfident,
  );

  // Look up existing variant by normalized trim comparison + the rest
  // of the unique-key tuple (year, body, drivetrain, displacement_l).
  // Uses the resolved displacement so lookup and storage agree; the
  // trim column stays vPIC's for deterministic identity.
  const siblings = await store.listVariantsByGeneration(generation.id);
  const existingVariant = siblings.find((v) =>
    v.year === input.year &&
    normalizeTrim(v.trim) === trim.normalized &&
    (v.body ?? null) === (canonicalBody as CanonicalBody | null) &&
    (v.drivetrain ?? null) === preAiDrivetrain &&
    (v.displacement_l ?? null) === (resolvedEngine.displacementL ?? null)
  );

  let variant: CatalogVariant;
  if (existingVariant) {
    variant = existingVariant;
  } else {
    // Collect the AI estimate once (covers HP, curb weight, engine
    // configuration, aspiration per D54). Pure EVs still need AI for HP
    // and curb weight; only engine_configuration and aspiration are
    // overridden to "none" without using AI for them.
    const pureEv = isPureElectric(input.vpic);
    // D57: hand the AI the EPA-matched engine and vPIC's engine, so a
    // mislabeled vPIC trim (G8 "Base" with vPIC's 4.6L V8 vs EPA's
    // 6.0L V8 for the GT) still gets horsepower for the real engine.
    const firstEpaTrans = input.epa?.transmissionsAvailable?.[0] ?? null;
    const aiResp: AiEstimateResult = await input.aiEstimate({
      year: input.year, make: input.make, model: family,
      trim: trim.value ?? input.listingTrim ?? null,
      engine_hint: epaEngine ? {
        cylinders: epaEngine.cylinders,
        displacementL: epaEngine.displacementL,
        transmission_code: firstEpaTrans,
        confidence: epaConfident ? "confident" : "likely",
      } : undefined,
      vpic_engine: (input.vpic.cylinders != null || input.vpic.displacementL != null)
        ? { cylinders: input.vpic.cylinders, displacementL: input.vpic.displacementL, engineModel: input.vpic.engine ?? null }
        : undefined,
    });
    const aiError: string | null = aiResp.parsed ? null : (aiResp.error ?? "parse_failure");

    const hp: HpProvenance = pickHorsepower({
      vpic: input.vpic.horsepower,
      ai: aiResp.parsed?.horsepower ?? null,
      aiConfidence: aiResp.parsed?.confidence,
      aiCitations: aiResp.cited_urls ?? [],
      aiFetchedAt: aiResp.fetched_at,
      aiError: aiError ?? undefined,
    });

    // Curb weight: EPA (ETW-300) first, then AI estimate. D43: AI-sourced
    // is always confidence "low"; AI's own self-rating moves to
    // ai_self_confidence.
    const curbEpa = input.epa?.curbWeightLb ?? null;
    const curbAi = aiResp.parsed?.curb_weight_lb ?? null;
    const curbValue = curbEpa ?? curbAi ?? null;
    const curbProv: Record<string, unknown> = curbEpa != null
      ? { source: "epa_test_car_list", confidence: "medium", value: curbEpa }
      : curbAi != null
        ? { source: "ai_web_estimate", confidence: "low", check_me: true,
            ai_self_confidence: aiResp.parsed?.confidence ?? null,
            value: curbAi, citations: aiResp.cited_urls ?? [], fetched_at: aiResp.fetched_at }
        : { source: null, confidence: "low", value: null };

    // engine_configuration and aspiration (D54).
    let engineCfg: string;
    let aspiration: string;
    const cfgRaw = input.vpic.engineConfigurationRaw ?? "";
    const turboRaw = input.vpic.turboRaw ?? "";
    const aiCfg = aiResp.parsed?.engine_configuration ?? null;
    const aiAsp = aiResp.parsed?.aspiration ?? null;
    let cfgProv: Record<string, unknown>;
    let aspProv: Record<string, unknown>;

    if (pureEv) {
      // Pure EV: engine_configuration and aspiration are "none" by
      // definition; HP and curb weight still come from the usual chain.
      engineCfg = "none";
      aspiration = "none";
      cfgProv = { source: "electric", value_raw: null };
      aspProv = { source: "electric", value_raw: null };
    } else {
      const vpicMapped = cfgRaw ? mapEngineConfigRaw(cfgRaw) : "unknown";
      if (cfgRaw && vpicMapped !== "unknown") {
        engineCfg = vpicMapped;
        cfgProv = { source: "vpic", value_raw: cfgRaw };
      } else if (aiCfg) {
        // vPIC blank OR vPIC present but unmapped: fall back to AI
        // (D43: stored confidence low, AI self-rating preserved).
        engineCfg = aiCfg;
        cfgProv = {
          source: "ai_web_estimate",
          value_raw: cfgRaw || null,
          vpic_unmapped: cfgRaw ? true : undefined,
          confidence: "low",
          ai_self_confidence: aiResp.parsed?.confidence ?? null,
          check_me: true,
          citations: aiResp.cited_urls,
        };
      } else {
        engineCfg = "unknown";
        cfgProv = { source: null, value_raw: cfgRaw || null };
      }

      if (turboRaw === "Yes") {
        aspiration = "turbo";
        aspProv = { source: "vpic", value_raw: turboRaw };
      } else if (aiAsp) {
        aspiration = aiAsp;
        aspProv = {
          source: "ai_web_estimate",
          value_raw: turboRaw || null,
          confidence: "low",
          ai_self_confidence: aiResp.parsed?.confidence ?? null,
          check_me: true,
          citations: aiResp.cited_urls,
        };
      } else {
        aspiration = "unknown";
        aspProv = { source: null, value_raw: turboRaw || null };
      }
    }

    // Transmissions (D43): EPA fuel-economy codes first, then vPIC
    // TransmissionStyle as a single-code fallback.
    const epaCodes = input.epa?.transmissionsAvailable ?? [];
    const vpicTransCode = normalizeVpicTransmission(input.vpic.transmissionRaw);
    const transmissions = epaCodes.length > 0
      ? epaCodes
      : (vpicTransCode ? [vpicTransCode] : []);
    const transmissionsProv: Record<string, unknown> = epaCodes.length > 0
      ? {
          source: "epa_fueleconomy",
          probed: input.epa?.transmissionsProbed ?? [],
          codes: epaCodes,
        }
      : vpicTransCode
        ? { source: "vpic", value_raw: input.vpic.transmissionRaw, codes: [vpicTransCode] }
        : { source: "none", codes: [] };

    // D55 drivetrain: vPIC -> listing -> AI. Pre-AI result already
    // folded vPIC and listing; add AI as the final tier.
    const aiDriveCode = normalizeDrivetrain(aiResp.parsed?.drivetrain ?? null, canonicalBody);
    let drivetrainValue: string | null;
    let drivetrainProv: Record<string, unknown>;
    if (vpicDriveCode) {
      drivetrainValue = vpicDriveCode;
      drivetrainProv = { source: "vpic", value_raw: input.vpic.drivetrain, value: vpicDriveCode };
    } else if (listingDriveCode) {
      drivetrainValue = listingDriveCode;
      drivetrainProv = {
        source: "listing", value_raw: input.listingDrivetrain ?? null,
        value: listingDriveCode,
      };
    } else if (aiDriveCode) {
      drivetrainValue = aiDriveCode;
      drivetrainProv = {
        source: "ai_web_estimate",
        value: aiDriveCode,
        confidence: "low",
        ai_self_confidence: aiResp.parsed?.confidence ?? null,
        check_me: true,
        citations: aiResp.cited_urls,
      };
    } else {
      drivetrainValue = null;
      drivetrainProv = { source: null, value: null };
    }

    const bodyProv = {
      source: canonicalBody && canonicalBody !== mapBody(input.vpic.bodyClass, "none", "none", "none")
        ? "override"
        : (input.vpic.bodyClass ? "vpic" : null),
      value_raw: input.vpic.bodyClass,
    };

    const trimProv: Record<string, unknown> = {
      source: trim.source,
      value_raw: trim.value_raw,
      listing_raw: trim.listing_raw,
      check_me: trim.check_me,
    };
    // D57: on a vPIC/EPA engine conflict, record the conflict + the
    // AI's trim-for-this-engine as a display label. Identity trim
    // stays trim.value (vPIC's); readers call effectiveTrim() to pick
    // the display name.
    if (resolvedEngine.conflict) {
      trimProv.check_me = true;
      trimProv.reason = "vpic_engine_conflict";
      trimProv.ai_trim_for_engine = aiResp.parsed?.trim_for_engine ?? null;
      // Keep vPIC's full engine signature, including its raw engine
      // model string (e.g. "LD8 V-Shaped"), so the audit sees what
      // we overrode.
      trimProv.vpic_engine = {
        cylinders: input.vpic.cylinders,
        displacementL: input.vpic.displacementL,
        engineModel: input.vpic.engine ?? null,
      };
      trimProv.epa_engine = epaEngine;
      trimProv.engine_source = resolvedEngine.source;
    }

    // Phase: when the generation was just created by this call, carry
    // the facelift split from the ai_gen result onto the variant. For
    // variants of an already-existing generation this is a known gap:
    // we don't re-call ai_gen just to get the phase, and the listing
    // itself doesn't tell us. Max fills those in via curation.
    const phaseValue = generationWasCreated ? newGenPhase : null;
    const phaseProv = generationWasCreated
      ? (newGenPhase != null
          ? { source: "ai_web_estimate", value: newGenPhase }
          : { source: "none", value: null })
      : { source: "none", value: null, gap: "phase_from_existing_generation" };

    const newRow: NewVariantRow = {
      generation_id: generation.id,
      year: input.year,
      trim: trim.value,
      phase: phaseValue,
      body: canonicalBody,
      doors: input.vpic.doors,
      drivetrain: drivetrainValue,
      fuel_type: input.vpic.fuelType,
      // D57: on an EPA override, rebuild the engine label from
      // resolved fields so vPIC's wrong string ("LD8 V-Shaped") does
      // not persist on the stored row. The vPIC original is kept in
      // provenance.trim.vpic_engine.engineModel.
      engine: resolvedEngine.source === "epa_override"
        ? (buildEngineLabel(resolvedEngine.displacementL, resolvedEngine.cylinders, engineCfg) ?? input.vpic.engine)
        : input.vpic.engine,
      cylinders: resolvedEngine.cylinders,
      displacement_l: resolvedEngine.displacementL,
      horsepower: hp.value,
      curb_weight_lb: curbValue,
      chassis_code: null,
      transmissions_available: transmissions,
      engine_configuration: engineCfg,
      aspiration: aspiration,
      provenance: {
        horsepower: hp,
        curb_weight_lb: curbProv,
        engine_configuration: cfgProv,
        aspiration: aspProv,
        body: bodyProv,
        trim: trimProv,
        phase: phaseProv,
        drivetrain: drivetrainProv,
        transmissions_available: transmissionsProv,
      },
    };

    variant = await store.insertVariantIgnore(newRow);
    wrote.variant = variant.horsepower === hp.value
      && normalizeTrim(variant.trim) === trim.normalized;
  }

  // 3. VIN pattern.
  const pattern = vinPatternOf(input.vin);
  const existingVp = await store.getVinPattern(pattern);
  if (!existingVp) {
    await store.insertVinPatternIgnore({
      vin_pattern: pattern,
      variant_id: variant.id,
      candidate_variant_ids: [],
      match_confidence: "high",
      plant_country: input.vpic.plantCountry ?? null,
      vpic_make_id: input.vpic.vpicMakeId ?? null,
      vpic_model_id: input.vpic.vpicModelId ?? null,
      provenance: { vin_pattern: { source: "vpic", fetched_at: new Date().toISOString() } },
    });
    wrote.vin_pattern = true;
  }

  return {
    read: { kind: "hit", variant, generation },
    wrote, errors,
  };
}
