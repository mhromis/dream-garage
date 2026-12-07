// Catalog types for the v0.2 read path (D45).
//
// A CatalogVariant is a row in `variants` joined with the parent
// `generations` row. CatalogRead is the three-shaped return from a
// VIN lookup: hit, ambiguous, miss.

import type { CanonicalBody } from "./body";

export interface CatalogGeneration {
  id: number;
  make: string;
  model_family: string;
  generation_code: string;       // model's own chassis code (987, E46, G20)
  generation_name: string | null;
  year_start: number;
  year_end: number | null;
  provenance: Record<string, unknown>;
}

export interface CatalogVariant {
  id: number;
  generation_id: number;
  year: number;
  trim: string | null;
  phase: string | null;          // 987.1, B9.5, pre-LCI, LCI, CBA
  body: CanonicalBody | null;
  doors: number | null;
  drivetrain: string | null;
  fuel_type: string | null;
  engine: string | null;
  cylinders: number | null;
  displacement_l: number | null;
  horsepower: number | null;
  curb_weight_lb: number | null;
  chassis_code: string | null;
  transmissions_available: string[];
  engine_configuration: string | null;
  aspiration: string | null;
  provenance: Record<string, unknown>;
}

export type CatalogRead =
  | {
      kind: "hit";
      variant: CatalogVariant;
      generation: CatalogGeneration;
      ambiguous_resolved_by?: "listing_trim";
      other_candidates?: CatalogVariant[];
    }
  | {
      kind: "ambiguous";
      candidates: CatalogVariant[];     // first candidate is the picked-by-default
      generation: CatalogGeneration | null;
    }
  | {
      kind: "miss";
      vin_pattern: string;
    };

// positions 1-8 + position 10 (D45; skip check digit).
export function vinPatternOf(vin: string): string {
  if (vin.length !== 17) {
    throw new Error(`vin_pattern_requires_17_char_vin: got ${vin.length}`);
  }
  return (vin.slice(0, 8) + vin[9]).toUpperCase();
}
