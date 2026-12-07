// CatalogStore interface: a thin abstraction over the three reads the
// catalog lookup needs, so tests can stub it without stubbing the
// supabase-js query builder. The Supabase-backed implementation is in
// supabase.ts (server-only); tests build their own in-memory stub.

import type { CatalogGeneration, CatalogVariant } from "./types";

export interface VinPatternRow {
  vin_pattern: string;
  variant_id: number | null;
  candidate_variant_ids: number[];
}

// Row shapes used by the writers. The DB fills id, timestamps, etc.
export type NewGenerationRow = Omit<CatalogGeneration, "id">;
export type NewVariantRow = Omit<CatalogVariant, "id">;
export type NewVinPatternRow = {
  vin_pattern: string;
  variant_id: number | null;
  candidate_variant_ids: number[];
  match_confidence?: string | null;
  plant_country?: string | null;
  vpic_make_id?: number | null;
  vpic_model_id?: number | null;
  provenance?: Record<string, unknown>;
};

// commonness_snapshots row shape (see supabase/migrations/0002). D45:
// append-only. The DB blocks UPDATE/DELETE/TRUNCATE via triggers.
export interface CommonnessSnapshotRow {
  id: number;
  query_make: string;
  query_model: string;
  query_trim: string | null;
  year_min: number | null;
  year_max: number | null;
  generation_id: number | null;
  variant_id: number | null;
  active_count: number | null;
  status: "ok" | "suspect_zero" | "error";
  source: string;
  as_of: string;      // "YYYY-MM-DD"
}
export type NewCommonnessSnapshotRow = Omit<CommonnessSnapshotRow, "id">;

export interface CatalogStore {
  // Reads.
  getVinPattern(vinPattern: string): Promise<VinPatternRow | null>;
  getVariants(ids: number[]): Promise<CatalogVariant[]>;
  getGeneration(id: number): Promise<CatalogGeneration | null>;
  // Writers (used only by the write path). INSERT ... ON CONFLICT DO
  // NOTHING semantics. Each returns the stored row (either the newly
  // inserted one or the existing one on conflict). The writers must
  // never UPDATE an existing row.
  listGenerationsByMake(make: string): Promise<CatalogGeneration[]>;
  listVariantsByGeneration(generationId: number): Promise<CatalogVariant[]>;
  insertGenerationIgnore(row: NewGenerationRow): Promise<CatalogGeneration>;
  insertVariantIgnore(row: NewVariantRow): Promise<CatalogVariant>;
  insertVinPatternIgnore(row: NewVinPatternRow): Promise<VinPatternRow>;

  // Commonness snapshots (D45, D53). INSERT-only; never UPDATE/DELETE.
  // Reads filter to status in ('ok', 'suspect_zero') + query_trim IS NULL;
  // callers decide what to do with a suspect_zero result. The Count button
  // writes rows with explicit as_of (UTC date of the call).
  findLatestCommonnessByGeneration(
    generationId: number,
  ): Promise<CommonnessSnapshotRow | null>;
  findLatestCommonnessByQuery(
    queryMake: string, queryModel: string,
    yearMin: number | null, yearMax: number | null,
  ): Promise<CommonnessSnapshotRow | null>;
  // Same-day cache lookup for the count route (CLAUDE.md #12: no repeat
  // calls within 24h). Returns a row for the exact query key + as_of if
  // it exists, regardless of status; null otherwise.
  findCommonnessByQueryAndDate(
    queryMake: string, queryModel: string,
    yearMin: number | null, yearMax: number | null, asOf: string,
  ): Promise<CommonnessSnapshotRow | null>;
  // D53: scoring reads the full history for a generation so
  // pickSnapshot can pick the latest ok with as_of <= opens_at, or
  // the earliest ok after. Returns ok and suspect_zero rows.
  listCommonnessSnapshotsByGeneration(
    generationId: number,
  ): Promise<CommonnessSnapshotRow[]>;
  insertCommonnessIgnore(row: NewCommonnessSnapshotRow): Promise<CommonnessSnapshotRow>;
}
