// Row shapes for the v0.2b history tables (D56). The store surface
// stays small so commit 2 (Save) can read and write without bending
// through generic jsonb.

export interface NewChallengeRow {
  id: string;                      // uuid minted by the app ("New challenge")
  prompt_id: string;
  scoring_version_at_open: string;
  opens_at: string;                // "YYYY-MM-DD"
}
export interface ChallengeRow extends NewChallengeRow {
  created_at: string;
}

// One per slot, with literal null for an empty slot. Kept long-term
// per D56's narrow exception to D43 (listings disappear when sold, so
// the saved garage keeps its own copy).
export type SubmissionCarSnapshot = {
  slot: 0 | 1 | 2;
  vin: string;
  link: string | null;
  intake_method: "link" | "link+vin" | "vin";
  price: { value: number | null; verified: boolean; source: string };
  miles: number | null;
  color_raw: string | null;
  listing_drivetrain: string | null;
  variant_id: number | null;
  generation_id: number | null;
  display_name: string;
  phase_tag: string | null;
  image_match: Record<string, unknown> | null;
  // Added in commit 3 so the saved page and the Load-into-garage path
  // don't need live catalog reads to render card titles or fetch the
  // right image match. All five + image_lookup are optional for
  // back-compat: commit-2 rows render silhouettes with the stored
  // display_name. `cars` is jsonb, so no migration is needed.
  year?: number | null;
  make?: string | null;
  model?: string | null;
  trim?: string | null;
  canonical_body?: string | null;
  // The exact object the live Card feeds to BayImagePanel.
  image_lookup?: {
    year: number | null;
    make: string | null;
    model: string | null;
    trim: string | null;
    color: string | null;
    bodyStyle: string | null;
  } | null;
} | null;

export interface NewSubmissionRow {
  challenge_id: string;
  label: string;
  note: string | null;
  cars: SubmissionCarSnapshot[];   // length always 3
}
export interface SubmissionRow extends NewSubmissionRow {
  id: string;                      // minted by Postgres; the /garages/<id> URL
  created_at: string;
}

export interface NewSubmissionScoreRow {
  submission_id: string;
  scoring_version: string;
  scorable: boolean;
  reason: string | null;
  garage_total: number | null;
  synergy: Record<string, unknown> | null;
  budget: Record<string, unknown>;                // {used, ceiling, unverified_amount, ...}
  breakdown: Record<string, unknown>;             // full GarageBreakdown JSON
}
export interface SubmissionScoreRow extends NewSubmissionScoreRow {
  id: string;
  scored_at: string;
}

export interface NewSubmissionCarScoreRow {
  score_id: string;
  slot: 0 | 1 | 2;
  variant_id: number | null;
  generation_id: number | null;
  display_name: string;
  eligible: boolean;
  reason: string | null;
  car_score: number | null;
  estimated: boolean;
  attributes: Record<string, unknown> | unknown[];
  snapshot_id: number | null;
  snapshot_as_of: string | null;
}
export interface SubmissionCarScoreRow extends NewSubmissionCarScoreRow {
  id: string;
}
