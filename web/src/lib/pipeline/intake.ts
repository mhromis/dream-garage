// Pipeline: link-or-VIN input -> Car. Orchestrates Spike 1 intake,
// NHTSA, EPA, and assembly. Listing-page fetches are cached by URL
// for 24 hours to avoid repeated hits against sites that tier up
// anti-bot defenses after a few requests (CarMax behavior from
// Spike 1 results).

import "server-only";
import { isVinFormat, validateVinCheckDigit } from "../intake/vin";
import { runLinkDetailed, type IntakeResult as SpikeIntakeResult } from "../intake";
import { cachedJson, TTL_24H_SEC } from "../http/cachedFetch";
import { getNhtsa } from "../nhtsa";
import { decodeVin } from "../nhtsa/decode";
import { pickBestVehicle, collectTransmissions } from "../epa/fueleconomy";
import { assembleCar } from "../car/assemble";
import type { IntakeRouteResult, IntakeMode, CatalogBlock } from "../car/types";
import { catalogLookup } from "../catalog/read";
import { supabaseCatalogStore } from "../catalog/supabase";
import { catalogWrite, type VpicDecode } from "../catalog/write";
import { identifyGeneration } from "../catalog/aiGen";
import { estimate as aiEstimateCall } from "../catalog/aiEstimate";
import { lookupCommonness, effectiveYearMax } from "../catalog/commonness";

export interface RunIntakeInput {
  input: string;                // either a URL or a 17-char VIN
  vinOverride?: string;         // when the user supplies a VIN after a block
}

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

function looksLikeVin(s: string): boolean {
  const u = s.trim().toUpperCase();
  return VIN_RE.test(u) && validateVinCheckDigit(u);
}

async function runLinkCached(url: string): Promise<SpikeIntakeResult> {
  return cachedJson<SpikeIntakeResult>({
    provider: "intake-link",
    key: url,
    ttlSec: TTL_24H_SEC,
    fetchFn: async () => {
      const { result } = await runLinkDetailed(url);
      return result;
    },
  });
}

export async function runIntake(input: RunIntakeInput): Promise<IntakeRouteResult> {
  const raw = (input.input ?? "").trim();
  const override = (input.vinOverride ?? "").trim().toUpperCase();

  // VIN-only entry: user typed a 17-char VIN (or supplied one via vinOverride
  // without a URL). Skip intake entirely.
  if (looksLikeVin(raw) && !override) {
    return assembleFromVin({
      vin: raw.toUpperCase(),
      intakeMode: "vin",
      originalInput: raw,
      finalLink: "",
    });
  }
  if (override) {
    if (!looksLikeVin(override)) {
      return { errors: ["vin_override_invalid"] };
    }
    // Still run the intake so we can keep the final link and any
    // page scalars that happen to be readable, but the override wins
    // as the car's VIN.
    let intake: SpikeIntakeResult | undefined;
    try {
      intake = await runLinkCached(raw);
    } catch {
      intake = undefined;
    }
    return assembleFromVin({
      vin: override,
      intakeMode: "link+vin",
      originalInput: raw,
      finalLink: intake?.finalUrl || raw,
      intake,
    });
  }

  // Link path.
  let intake: SpikeIntakeResult;
  try {
    intake = await runLinkCached(raw);
  } catch (e) {
    return { errors: [`intake_fetch_failed: ${(e as Error).message}`] };
  }

  if (intake.manualOnly) {
    return { needsVin: true, link: intake.finalUrl || raw, errors: ["manual_only"] };
  }
  if (intake.blocked && !intake.vin) {
    return { needsVin: true, link: intake.finalUrl || raw, errors: ["site_blocked"] };
  }
  if (!intake.vin) {
    return { needsVin: true, link: intake.finalUrl || raw, errors: ["no_vin_on_page"] };
  }

  return assembleFromVin({
    vin: intake.vin.toUpperCase(),
    intakeMode: "link",
    originalInput: raw,
    finalLink: intake.finalUrl || raw,
    intake,
  });
}

interface AssembleArgs {
  vin: string;
  intakeMode: IntakeMode;
  originalInput: string;
  finalLink: string;
  intake?: SpikeIntakeResult;
}

async function assembleFromVin(args: AssembleArgs): Promise<IntakeRouteResult> {
  if (!isVinFormat(args.vin) || !validateVinCheckDigit(args.vin)) {
    return { errors: ["vin_invalid"] };
  }
  const nhtsa = await getNhtsa(args.vin, args.intake?.title);
  const d = nhtsa.decoded;

  // EPA only if NHTSA gave us year + make + model.
  let epa;
  if (d.year && d.make && d.model) {
    try {
      epa = await pickBestVehicle(d.year, d.make, d.model, {
        displacementL: d.displacementL,
        cylinders: d.cylinders,
        transmission: d.transmission,
        drivetrain: d.drivetrain,
      });
    } catch {
      // EPA failure is non-fatal; fuel-economy fields stay empty.
    }
  }

  const car = assembleCar({
    vin: args.vin,
    intakeMode: args.intakeMode,
    originalInput: args.originalInput,
    finalLink: args.finalLink,
    intake: args.intake,
    nhtsa,
    epa,
  });

  // v0.2: catalog read. Failures log a short reason and leave the card
  // in the vPIC fallback state; request details are never logged.
  try {
    let read = await catalogLookup(supabaseCatalogStore, {
      vin: args.vin,
      listingTrim: car.trim.value,
    });

    // Write path on miss, only with live calls explicitly enabled.
    if (read.kind === "miss" && process.env.LIVE_CALLS === "1") {
      // decodeVin is cached indefinitely by VIN; this re-read is free.
      const raw = await decodeVin(args.vin);
      const vpicRaw = raw.Results?.[0] as unknown as Record<string, unknown> | undefined;
      const vpicIn: VpicDecode = {
        trim: d.trim || null,
        bodyClass: d.bodyStyle || null,
        drivetrain: d.drivetrain || null,
        fuelType: (vpicRaw?.FuelTypePrimary as string) || null,
        fuelTypeSecondary: (vpicRaw?.FuelTypeSecondary as string) || null,
        cylinders: d.cylinders,
        displacementL: d.displacementL,
        horsepower: d.horsepower,
        engine: d.engine || null,
        engineConfigurationRaw: (vpicRaw?.EngineConfiguration as string) || null,
        turboRaw: (vpicRaw?.Turbo as string) || null,
        transmissionRaw: d.transmission || null,
        doors: Number((vpicRaw?.Doors as string) || "") || null,
        vpicMakeId: Number((vpicRaw?.MakeID as string) || "") || null,
        vpicModelId: Number((vpicRaw?.ModelID as string) || "") || null,
        plantCountry: (vpicRaw?.PlantCountry as string) || null,
      };
      // EPA transmission collection: separate from pickBestVehicle so
      // it uses the engine hints from vPIC. Falls back to vPIC
      // TransmissionStyle inside catalogWrite when EPA yields nothing.
      let epaTrans: { codes: string[]; probed: string[] } = { codes: [], probed: [] };
      if (d.year && d.make && d.model) {
        try {
          const tc = await collectTransmissions(d.year, d.make, d.model, {
            displacementL: d.displacementL,
            cylinders: d.cylinders,
            transmission: d.transmission,
            drivetrain: d.drivetrain,
          }, car.trim.value || d.trim || null);
          epaTrans = { codes: tc.codes, probed: tc.probedTrany };
        } catch {
          // non-fatal
        }
      }
      try {
        const wr = await catalogWrite(supabaseCatalogStore, {
          vin: args.vin, year: d.year as number, make: d.make.toUpperCase(),
          model: d.model, listingTrim: car.trim.value,
          listingDrivetrain: car.drivetrain?.value || null,
          vpic: vpicIn,
          epa: {
            curbWeightLb: null,
            transmissionsAvailable: epaTrans.codes,
            transmissionsSource: epaTrans.codes.length > 0 ? "epa" : "none",
            transmissionsProbed: epaTrans.probed,
            // D57: pass the EPA-matched engine (cyl/displ) and the
            // match's uncertain flag so the catalog write path can
            // conflict-check vPIC against it and hint the AI estimate.
            pickedCylinders: epa?.best?.cylinders ?? null,
            pickedDisplacementL: epa?.best?.displ ?? null,
            pickedUncertain: epa?.uncertain === true,
          },
          aiGen: identifyGeneration,
          aiEstimate: aiEstimateCall,
        });
        read = wr.read;
      } catch (e) {
        console.warn("catalog_write_failed:", (e as Error).message);
      }
    }

    const block: CatalogBlock = {
      read_at: new Date().toISOString(),
      variant_id: read.kind === "hit" ? read.variant.id : null,
      generation_id:
        read.kind === "hit" ? read.generation.id :
        read.kind === "ambiguous" ? (read.generation?.id ?? null) : null,
      read,
      commonness: null,
    };

    // On a catalog hit, attach the latest ok commonness snapshot for
    // the generation (D53). Read-only; nothing fires a Marketcheck
    // call here.
    if (read.kind === "hit") {
      try {
        const gen = read.generation;
        const yearMax = effectiveYearMax(gen.year_end ?? null);
        const common = await lookupCommonness(supabaseCatalogStore, {
          generationId: gen.id,
          queryMake: gen.make,
          queryModel: gen.model_family,
          yearMin: gen.year_start ?? null,
          yearMax,
        });
        block.commonness = common;
      } catch (e) {
        console.warn("commonness_lookup_failed:", (e as Error).message);
      }
    }

    car.catalog = block;
  } catch (e) {
    console.warn("catalog_lookup_failed:", (e as Error).message);
  }

  return { car, errors: [...car.errors] };
}
