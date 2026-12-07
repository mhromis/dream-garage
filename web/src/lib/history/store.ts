// HistoryStore: the save / list / read surface for v0.2b garage
// history. Split from CatalogStore so the history types have their
// own home and the catalog tests stay unchanged. Commit 2 (Save) is
// the first caller; commit 3 (History + garage pages) uses the
// list/read methods.

import type {
  ChallengeRow, NewChallengeRow,
  SubmissionRow, NewSubmissionRow,
  SubmissionScoreRow, NewSubmissionScoreRow,
  SubmissionCarScoreRow, NewSubmissionCarScoreRow,
} from "./types";

export interface ChallengeWithCounts extends ChallengeRow {
  submission_count: number;
  latest_submission_at: string | null;
}

export interface HistoryStore {
  // insert ... on conflict (id) do nothing; then read the existing
  // row (which may have been created elsewhere). The returned row's
  // id is authoritative -- always the one in the DB.
  upsertChallenge(row: NewChallengeRow): Promise<ChallengeRow>;
  getChallenge(id: string): Promise<ChallengeRow | null>;

  insertSubmission(row: NewSubmissionRow): Promise<SubmissionRow>;
  getSubmission(id: string): Promise<SubmissionRow | null>;
  listSubmissionsByChallenge(challengeId: string): Promise<SubmissionRow[]>;
  listChallengesWithSubmissionCounts(): Promise<ChallengeWithCounts[]>;
  // Cascades to submission_scores and submission_car_scores.
  deleteSubmission(id: string): Promise<void>;

  insertSubmissionScore(row: NewSubmissionScoreRow): Promise<SubmissionScoreRow>;
  // "Latest per version by scored_at" (spec: several rows per
  // (submission, version) are allowed).
  getLatestScoreForSubmission(submissionId: string): Promise<SubmissionScoreRow | null>;
  // For later re-score / compare slices. Cheap to add now so commit 2
  // doesn't touch the store again.
  listScoresForSubmission(submissionId: string): Promise<SubmissionScoreRow[]>;

  insertSubmissionCarScores(rows: NewSubmissionCarScoreRow[]): Promise<SubmissionCarScoreRow[]>;
  listCarScoresForScore(scoreId: string): Promise<SubmissionCarScoreRow[]>;
  listCarScoresByVariant(variantId: number): Promise<SubmissionCarScoreRow[]>;
  listCarScoresByGeneration(generationId: number): Promise<SubmissionCarScoreRow[]>;
}
