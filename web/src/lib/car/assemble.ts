// Fold the outputs of intake + NHTSA + EPA into a single Car.

import type { DecodedCar } from "../nhtsa/decode";
import type { NhtsaResult } from "../nhtsa";
import type { EpaMatch } from "../epa/fueleconomy";
import type { IntakeResult as SpikeIntakeResult } from "../intake";
import type { Car, Field, IntakeMode } from "./types";
import { emptyField } from "./types";

function fieldOf<T>(value: T | null | undefined, source: string, uncertain = false): Field<T> {
  const v = (value === undefined || value === "" ? null : value) as T | null;
  return { value: v, source, verified: false, uncertain: uncertain || undefined };
}

export interface AssembleInput {
  vin: string;
  intakeMode: IntakeMode;
  originalInput: string;
  finalLink: string;
  intake?: SpikeIntakeResult;    // undefined when VIN-only submission
  nhtsa: NhtsaResult;
  epa?: EpaMatch;
}

export function assembleCar(inp: AssembleInput): Car {
  const d: DecodedCar = inp.nhtsa.decoded;
  const intake = inp.intake;
  const epa = inp.epa;
  const epaV = epa?.best;
  const epaSrc = epaV ? (epa!.uncertain ? "epa_uncertain" : "epa") : "epa_unmatched";
  const epaUncertain = !!(epa && epa.uncertain);

  return {
    vin: inp.vin,
    intakeMode: inp.intakeMode,
    originalInput: inp.originalInput,
    finalLink: inp.finalLink,

    year: fieldOf(d.year, "nhtsa_vpic"),
    make: fieldOf(d.make, "nhtsa_vpic"),
    model: fieldOf(d.model, "nhtsa_vpic"),
    trim: fieldOf(d.trim, "nhtsa_vpic"),
    bodyStyle: fieldOf(d.bodyStyle, "nhtsa_vpic"),

    engine: fieldOf(d.engine, "nhtsa_vpic"),
    horsepower: fieldOf(d.horsepower, "nhtsa_vpic"),
    drivetrain: d.drivetrain
      ? fieldOf(d.drivetrain, "nhtsa_vpic")
      : fieldOf(epaV?.drive || null, epaV?.drive ? epaSrc : "nhtsa_vpic", epaV?.drive ? epaUncertain : false),
    transmission: d.transmission
      ? fieldOf(d.transmission, "nhtsa_vpic")
      : fieldOf(epaV?.trany || null, epaV?.trany ? epaSrc : "nhtsa_vpic", epaV?.trany ? epaUncertain : false),
    displacementL: fieldOf(d.displacementL, "nhtsa_vpic"),
    cylinders: fieldOf(d.cylinders, "nhtsa_vpic"),

    fuelEconomyCity: fieldOf(epaV?.city08 ?? null, epaSrc, epaUncertain),
    fuelEconomyHwy: fieldOf(epaV?.highway08 ?? null, epaSrc, epaUncertain),
    fuelEconomyCombined: fieldOf(epaV?.comb08 ?? null, epaSrc, epaUncertain),

    price: fieldOf(parsePrice(intake?.price), intake ? intake.site ? `intake_${intake.site}` : "intake" : "none"),
    miles: fieldOf(parseMiles(intake?.miles), intake ? "intake_page" : "none"),
    color: fieldOf(intake?.color || null, intake ? "intake_page" : "none"),
    title: fieldOf(intake?.title || null, intake ? "intake_page" : "none"),
    sourceSite: fieldOf(intake?.site || null, "intake"),

    priceVerified: false,
    verifiedPrice: emptyField<number>("marketcheck_pending"),
    verifiedBy: emptyField<string>("marketcheck_pending"),
    lastSeen: emptyField<string>("marketcheck_pending"),

    recallCount: fieldOf(inp.nhtsa.recallCount, "nhtsa_recalls"),
    recallCampaigns: [...inp.nhtsa.recallCampaigns],
    recallsByName: inp.nhtsa.recallsByName.map((r) => ({ name: r.name, campaigns: [...r.campaigns] })),
    crashRating: emptyField<string>("nhtsa_safety_pending"),

    errors: intake?.errors ? [...intake.errors] : [],
  };
}

function parsePrice(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number(String(s).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseMiles(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number(String(s).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
