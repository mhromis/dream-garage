// Commonness lookup (spec Commonness + D53). Returns the latest `ok`
// commonness_snapshot for a generation, at generation grain
// (query_trim null). Key path matches on generation_id; falls back to
// exact query-field match only for legacy rows (generation_id null)
// written before 0002 added the column.
//
// In v0.2 there are no challenges yet, so the "on or before opens_at"
// filter from D53 is a no-op here; the hook is added so commit 5/6 can
// layer it in without breaking callers.

import "server-only";
import type { CatalogStore, CommonnessSnapshotRow } from "./store";

export interface CommonnessLookup {
  generationId: number;
  queryMake: string;         // generation.make (upper-case canonical)
  queryModel: string;        // generation.model_family
  yearMin: number | null;    // generation.year_start
  yearMax: number | null;    // generation.year_end ?? current_year + 1
  // openedAt reserved for commit 5+: the "on or before challenge opens_at"
  // filter per D53. Unused in v0.2.
  openedAt?: string | null;
}

export interface CommonnessView {
  snapshotId: number;
  activeCount: number;      // 0 for suspect_zero; the count is still what the API returned
  asOf: string;             // "YYYY-MM-DD"
  source: string;
  status: "ok" | "suspect_zero";
  matchedBy: "generation_id" | "query_fields";
}

function toView(row: CommonnessSnapshotRow, matchedBy: "generation_id" | "query_fields"): CommonnessView | null {
  if (row.status !== "ok" && row.status !== "suspect_zero") return null;
  if (row.active_count == null) return null;
  return {
    snapshotId: row.id,
    activeCount: row.active_count,
    asOf: row.as_of,
    source: row.source,
    status: row.status,
    matchedBy,
  };
}

// A commonness value is "usable" for scoring only when status='ok'. A
// suspect_zero result means the API returned zero for a car that came
// from a live listing, so the query itself is suspect; the card tells
// the user, and the scoring layer treats it as missing.
export function isUsable(v: CommonnessView | null | undefined): boolean {
  return !!v && v.status === "ok";
}

export function formatCommonness(v: CommonnessView | null | undefined): string | null {
  if (!v) return null;
  if (v.status === "suspect_zero") return "No listings found (query may be wrong)";
  return `${v.activeCount.toLocaleString()} active (as of ${v.asOf})`;
}

export async function lookupCommonness(
  store: CatalogStore,
  q: CommonnessLookup,
): Promise<CommonnessView | null> {
  const direct = await store.findLatestCommonnessByGeneration(q.generationId);
  if (direct) {
    const v = toView(direct, "generation_id");
    if (v) return v;
  }
  // Legacy rows written before generation_id existed on the snapshot
  // table: fall back to exact query-field match.
  const legacy = await store.findLatestCommonnessByQuery(
    q.queryMake, q.queryModel, q.yearMin, q.yearMax,
  );
  if (legacy) return toView(legacy, "query_fields");
  return null;
}

// Compute the generation's current year_max for a Marketcheck query.
// A still-in-production generation (year_end null) queries through
// "current year + 1" so a listing for next model-year's car still
// matches the query window.
export function effectiveYearMax(yearEnd: number | null, now: Date = new Date()): number | null {
  if (yearEnd != null) return yearEnd;
  return now.getUTCFullYear() + 1;
}
