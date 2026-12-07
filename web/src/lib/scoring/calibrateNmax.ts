// Pure core of calibrate-n-max. Scans commonness snapshots, applies
// the filter (generation_id NOT NULL, status 'ok', query_trim null),
// returns the row with the largest active_count. The CLI wrapper
// lives in web/scripts/calibrate-n-max.ts.

export interface SnapshotCandidate {
  id: number;
  active_count: number;
  as_of: string;              // "YYYY-MM-DD"
  status: "ok" | "suspect_zero" | "error";
  query_trim: string | null;
  generation_id: number | null;
  query_make?: string;
  query_model?: string;
  year_min?: number | null;
  year_max?: number | null;
}

export interface CalibrationResult {
  N_max: number;
  snapshot_id: number;
  as_of: string;
  generation_id: number;
  N_max_source: string;
}

export function pickNmax(rows: readonly SnapshotCandidate[]): CalibrationResult {
  const filtered = rows.filter((r) =>
    r.generation_id != null && r.status === "ok" && r.query_trim === null && r.active_count != null,
  );
  if (filtered.length === 0) {
    throw new Error("calibrate_n_max: no snapshot matches generation_id/status=ok/query_trim=null");
  }
  const chosen = filtered.slice().sort((a, b) => b.active_count - a.active_count)[0];
  const src = `commonness_snapshots id=${chosen.id}, generation_id=${chosen.generation_id}, as_of=${chosen.as_of}`;
  return {
    N_max: chosen.active_count,
    snapshot_id: chosen.id,
    as_of: chosen.as_of,
    generation_id: chosen.generation_id!,
    N_max_source: src,
  };
}
