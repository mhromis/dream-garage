// In-memory HistoryStore stub. Mirrors the SQL contract used by
// commit 2's Save path: id-only uniqueness on challenges, append-only
// semantics via not exposing UPDATE, cascade-on-delete from
// submissions -> scores -> car_scores.

import type {
  ChallengeRow, NewChallengeRow,
  SubmissionRow, NewSubmissionRow,
  SubmissionScoreRow, NewSubmissionScoreRow,
  SubmissionCarScoreRow, NewSubmissionCarScoreRow,
} from "../types";
import type { HistoryStore, ChallengeWithCounts } from "../store";

function uuid(seed: number): string {
  const h = seed.toString(16).padStart(12, "0");
  return `00000000-0000-0000-0000-${h}`;
}

export function makeHistoryStub(): HistoryStore & {
  _dump: () => {
    challenges: ChallengeRow[];
    submissions: SubmissionRow[];
    scores: SubmissionScoreRow[];
    carScores: SubmissionCarScoreRow[];
  };
} {
  const challenges: ChallengeRow[] = [];
  const submissions: SubmissionRow[] = [];
  const scores: SubmissionScoreRow[] = [];
  const carScores: SubmissionCarScoreRow[] = [];
  let seq = 1;

  const nowIso = () => new Date().toISOString();

  return {
    async upsertChallenge(row: NewChallengeRow): Promise<ChallengeRow> {
      const existing = challenges.find((c) => c.id === row.id);
      if (existing) return existing;
      const created: ChallengeRow = { ...row, created_at: nowIso() };
      challenges.push(created);
      return created;
    },

    async getChallenge(id: string): Promise<ChallengeRow | null> {
      return challenges.find((c) => c.id === id) ?? null;
    },

    async insertSubmission(row: NewSubmissionRow): Promise<SubmissionRow> {
      const created: SubmissionRow = { ...row, id: uuid(seq++), created_at: nowIso() };
      submissions.push(created);
      return created;
    },

    async getSubmission(id: string): Promise<SubmissionRow | null> {
      return submissions.find((s) => s.id === id) ?? null;
    },

    async listSubmissionsByChallenge(challengeId: string): Promise<SubmissionRow[]> {
      return submissions
        .filter((s) => s.challenge_id === challengeId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async listChallengesWithSubmissionCounts(): Promise<ChallengeWithCounts[]> {
      return challenges
        .slice()
        .sort((a, b) => b.opens_at.localeCompare(a.opens_at))
        .map((c) => {
          const subs = submissions.filter((s) => s.challenge_id === c.id);
          const latest = subs
            .map((s) => s.created_at)
            .sort((a, b) => b.localeCompare(a))[0] ?? null;
          return { ...c, submission_count: subs.length, latest_submission_at: latest };
        });
    },

    async deleteSubmission(id: string): Promise<void> {
      const subIdx = submissions.findIndex((s) => s.id === id);
      if (subIdx < 0) return;
      // Cascade: remove scores and car_scores for this submission.
      const scoreIds = scores.filter((s) => s.submission_id === id).map((s) => s.id);
      for (let i = carScores.length - 1; i >= 0; i--) {
        if (scoreIds.includes(carScores[i].score_id)) carScores.splice(i, 1);
      }
      for (let i = scores.length - 1; i >= 0; i--) {
        if (scores[i].submission_id === id) scores.splice(i, 1);
      }
      submissions.splice(subIdx, 1);
    },

    async insertSubmissionScore(row: NewSubmissionScoreRow): Promise<SubmissionScoreRow> {
      const created: SubmissionScoreRow = { ...row, id: uuid(seq++), scored_at: nowIso() };
      scores.push(created);
      return created;
    },

    async getLatestScoreForSubmission(submissionId: string): Promise<SubmissionScoreRow | null> {
      return scores
        .filter((s) => s.submission_id === submissionId)
        .sort((a, b) => b.scored_at.localeCompare(a.scored_at))[0] ?? null;
    },

    async listScoresForSubmission(submissionId: string): Promise<SubmissionScoreRow[]> {
      return scores
        .filter((s) => s.submission_id === submissionId)
        .sort((a, b) => b.scored_at.localeCompare(a.scored_at));
    },

    async insertSubmissionCarScores(rows: NewSubmissionCarScoreRow[]): Promise<SubmissionCarScoreRow[]> {
      const created = rows.map((r) => ({ ...r, id: uuid(seq++) }));
      carScores.push(...created);
      return created;
    },

    async listCarScoresForScore(scoreId: string): Promise<SubmissionCarScoreRow[]> {
      return carScores
        .filter((c) => c.score_id === scoreId)
        .sort((a, b) => a.slot - b.slot);
    },

    async listCarScoresByVariant(variantId: number): Promise<SubmissionCarScoreRow[]> {
      return carScores.filter((c) => c.variant_id === variantId);
    },

    async listCarScoresByGeneration(generationId: number): Promise<SubmissionCarScoreRow[]> {
      return carScores.filter((c) => c.generation_id === generationId);
    },

    _dump: () => ({ challenges, submissions, scores, carScores }),
  };
}
