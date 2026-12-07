// Car model and the IntakeResult the pipeline returns.
// Every surface value is a Field<T> so scoring can later read a value's
// origin and confidence, not just the value. "source" is a short tag
// identifying where the value came from; "verified" means a
// second source confirmed it (filled by the verify step in commit 4).

import type { CatalogRead } from "../catalog/types";

export interface Field<T> {
  value: T | null;
  source: string;
  verified: boolean;
  uncertain?: boolean;
}

export type IntakeMode = "link" | "link+vin" | "vin";

export interface Car {
  vin: string;
  intakeMode: IntakeMode;
  originalInput: string;
  finalLink: string;

  // Identity
  year: Field<number>;
  make: Field<string>;
  model: Field<string>;
  trim: Field<string>;
  bodyStyle: Field<string>;

  // Specs
  engine: Field<string>;
  horsepower: Field<number>;
  drivetrain: Field<string>;
  transmission: Field<string>;
  displacementL: Field<number>;
  cylinders: Field<number>;
  fuelEconomyCity: Field<number>;
  fuelEconomyHwy: Field<number>;
  fuelEconomyCombined: Field<number>;

  // Listing (page-sourced; kept as-is on verify)
  price: Field<number>;
  miles: Field<number>;
  color: Field<string>;
  title: Field<string>;
  sourceSite: Field<string>;

  // Trust
  priceVerified: boolean;
  // Marketcheck's price for this VIN, kept alongside the page price so
  // a mismatch is visible instead of overwriting either one.
  verifiedPrice: Field<number>;
  // Which Marketcheck endpoint answered on the last verify: "active"
  // or "history". Empty until verified.
  verifiedBy: Field<string>;
  lastSeen: Field<string>;

  // Safety
  recallCount: Field<number>;
  recallCampaigns: string[];
  recallsByName: { name: string; campaigns: string[] }[];
  crashRating: Field<string>;

  // v0.2 catalog read result. Optional for legacy garage.json files
  // saved before v0.2; a missing block means "no catalog read attempted".
  catalog?: CatalogBlock;

  errors: string[];
}

// Persisted alongside the Car; mirrors CatalogRead plus a timestamp.
export interface CatalogBlock {
  read_at: string;       // UTC ISO8601
  variant_id: number | null;
  generation_id: number | null;
  read: CatalogRead;
  // Latest ok commonness snapshot for this car's generation at read
  // time (null when no snapshot exists yet). Read-only; the Count
  // listings button is what writes new snapshots. Spec: Commonness /
  // D53. The persisted shape mirrors CommonnessView from
  // lib/catalog/commonness.
  commonness?: {
    snapshotId: number;
    activeCount: number;
    asOf: string;
    source: string;
    status: "ok" | "suspect_zero";
    matchedBy: "generation_id" | "query_fields";
  } | null;
}

export interface IntakeRouteResult {
  car?: Car;
  needsVin?: boolean;
  link?: string;
  errors: string[];
}

export function emptyField<T>(source = ""): Field<T> {
  return { value: null, source, verified: false };
}
