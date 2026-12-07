// Pure view-model builder for the History page: shape a list of
// challenges + their submissions into render-ready groups (newest
// group first, newest submission within a group first). Keeps the
// server component thin and the test trivial.

import type {
  ChallengeRow, SubmissionRow, SubmissionScoreRow,
} from "./types";

export interface HistoryRow {
  submissionId: string;
  label: string;
  createdAtIso: string;                // UTC; the client component formats locally
  total: number | null;
  reason: string | null;
  carNames: string[];                  // length 3; "" (empty) for empty slots
}

export interface HistoryGroup {
  challenge: ChallengeRow;
  rows: HistoryRow[];
}

// Score may be missing for a very fresh save; when so, show "—" + the
// reason "not scored yet". The DB index also returns submissions in
// desc order but we sort defensively.
export function buildHistoryGroups(
  challenges: ChallengeRow[],
  submissionsByChallenge: Map<string, SubmissionRow[]>,
  latestScoreBySubmission: Map<string, SubmissionScoreRow | null>,
): HistoryGroup[] {
  const groups: HistoryGroup[] = [];
  for (const challenge of challenges) {
    const rows: HistoryRow[] = (submissionsByChallenge.get(challenge.id) ?? [])
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((sub) => {
        const score = latestScoreBySubmission.get(sub.id) ?? null;
        const carNames = [0, 1, 2].map((i) => {
          const c = sub.cars[i];
          return c ? (c.display_name || c.vin) : "";
        });
        return {
          submissionId: sub.id,
          label: sub.label,
          createdAtIso: sub.created_at,
          total: score?.scorable ? (score.garage_total ?? null) : null,
          reason: score ? (score.scorable ? null : (score.reason ?? "ineligible"))
                        : "not scored yet",
          carNames,
        };
      });
    groups.push({ challenge, rows });
  }
  return groups.sort((a, b) =>
    b.challenge.opens_at.localeCompare(a.challenge.opens_at)
    || b.challenge.created_at.localeCompare(a.challenge.created_at),
  );
}
