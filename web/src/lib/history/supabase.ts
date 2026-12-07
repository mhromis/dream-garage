// Supabase implementation of HistoryStore. Reuses the catalog file's
// client env wiring style (SUPABASE_URL + SUPABASE_KEY, service role).

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  ChallengeRow, NewChallengeRow,
  SubmissionRow, NewSubmissionRow,
  SubmissionScoreRow, NewSubmissionScoreRow,
  SubmissionCarScoreRow, NewSubmissionCarScoreRow,
} from "./types";
import type { HistoryStore, ChallengeWithCounts } from "./store";

const CHALLENGE_COLS = "id,prompt_id,scoring_version_at_open,opens_at,created_at";
const SUBMISSION_COLS = "id,challenge_id,label,note,created_at,cars";
const SCORE_COLS =
  "id,submission_id,scoring_version,scored_at,scorable,reason,garage_total,synergy,budget,breakdown";
const CAR_SCORE_COLS =
  "id,score_id,slot,variant_id,generation_id,display_name,eligible,reason," +
  "car_score,estimated,attributes,snapshot_id,snapshot_as_of";

let cached: SupabaseClient | null = null;
function client(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;
  if (!url || !key) throw new Error("supabase_env_missing");
  cached = createClient(url, key, { auth: { persistSession: false } });
  return cached;
}

export const supabaseHistoryStore: HistoryStore = {
  async upsertChallenge(row: NewChallengeRow): Promise<ChallengeRow> {
    // insert ... on conflict (id) do nothing, then read. upsert with
    // ignoreDuplicates=true is Supabase's way of doing that.
    const { error: insErr } = await client()
      .from("challenges")
      .upsert(row, { onConflict: "id", ignoreDuplicates: true });
    if (insErr) throw new Error(`supabase_upsert_challenge: ${insErr.message}`);
    const { data, error } = await client()
      .from("challenges")
      .select(CHALLENGE_COLS)
      .eq("id", row.id)
      .maybeSingle();
    if (error || !data) throw new Error(`supabase_read_challenge: ${error?.message ?? "missing"}`);
    return data as unknown as ChallengeRow;
  },

  async getChallenge(id: string): Promise<ChallengeRow | null> {
    const { data, error } = await client()
      .from("challenges")
      .select(CHALLENGE_COLS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`supabase_get_challenge: ${error.message}`);
    return (data as unknown as ChallengeRow | null) ?? null;
  },

  async insertSubmission(row: NewSubmissionRow): Promise<SubmissionRow> {
    const { data, error } = await client()
      .from("submissions")
      .insert(row)
      .select(SUBMISSION_COLS)
      .single();
    if (error || !data) throw new Error(`supabase_insert_submission: ${error?.message}`);
    return data as unknown as SubmissionRow;
  },

  async getSubmission(id: string): Promise<SubmissionRow | null> {
    const { data, error } = await client()
      .from("submissions")
      .select(SUBMISSION_COLS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`supabase_get_submission: ${error.message}`);
    return (data as unknown as SubmissionRow | null) ?? null;
  },

  async listSubmissionsByChallenge(challengeId: string): Promise<SubmissionRow[]> {
    const { data, error } = await client()
      .from("submissions")
      .select(SUBMISSION_COLS)
      .eq("challenge_id", challengeId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`supabase_list_submissions: ${error.message}`);
    return (data as unknown as SubmissionRow[] | null) ?? [];
  },

  async listChallengesWithSubmissionCounts(): Promise<ChallengeWithCounts[]> {
    // Two round trips: challenges + their submissions. Cheap at
    // single-player scale; easier to reason about than a jsonb_agg
    // view. Commit 3 reads this once per History page render.
    const { data: ch, error } = await client()
      .from("challenges")
      .select(CHALLENGE_COLS)
      .order("opens_at", { ascending: false });
    if (error) throw new Error(`supabase_list_challenges: ${error.message}`);
    const rows = (ch as unknown as ChallengeRow[] | null) ?? [];
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const { data: subs, error: sErr } = await client()
      .from("submissions")
      .select("challenge_id,created_at")
      .in("challenge_id", ids);
    if (sErr) throw new Error(`supabase_list_submissions_for_counts: ${sErr.message}`);
    const byCh = new Map<string, { n: number; latest: string | null }>();
    for (const s of (subs as { challenge_id: string; created_at: string }[] | null) ?? []) {
      const cur = byCh.get(s.challenge_id) ?? { n: 0, latest: null };
      cur.n += 1;
      if (!cur.latest || s.created_at > cur.latest) cur.latest = s.created_at;
      byCh.set(s.challenge_id, cur);
    }
    return rows.map((r) => ({
      ...r,
      submission_count: byCh.get(r.id)?.n ?? 0,
      latest_submission_at: byCh.get(r.id)?.latest ?? null,
    }));
  },

  async deleteSubmission(id: string): Promise<void> {
    const { error } = await client().from("submissions").delete().eq("id", id);
    if (error) throw new Error(`supabase_delete_submission: ${error.message}`);
  },

  async insertSubmissionScore(row: NewSubmissionScoreRow): Promise<SubmissionScoreRow> {
    const { data, error } = await client()
      .from("submission_scores")
      .insert(row)
      .select(SCORE_COLS)
      .single();
    if (error || !data) throw new Error(`supabase_insert_score: ${error?.message}`);
    return data as unknown as SubmissionScoreRow;
  },

  async getLatestScoreForSubmission(submissionId: string): Promise<SubmissionScoreRow | null> {
    const { data, error } = await client()
      .from("submission_scores")
      .select(SCORE_COLS)
      .eq("submission_id", submissionId)
      .order("scored_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`supabase_get_latest_score: ${error.message}`);
    return (data as unknown as SubmissionScoreRow | null) ?? null;
  },

  async listScoresForSubmission(submissionId: string): Promise<SubmissionScoreRow[]> {
    const { data, error } = await client()
      .from("submission_scores")
      .select(SCORE_COLS)
      .eq("submission_id", submissionId)
      .order("scored_at", { ascending: false });
    if (error) throw new Error(`supabase_list_scores: ${error.message}`);
    return (data as unknown as SubmissionScoreRow[] | null) ?? [];
  },

  async insertSubmissionCarScores(rows: NewSubmissionCarScoreRow[]): Promise<SubmissionCarScoreRow[]> {
    if (rows.length === 0) return [];
    const { data, error } = await client()
      .from("submission_car_scores")
      .insert(rows)
      .select(CAR_SCORE_COLS);
    if (error || !data) throw new Error(`supabase_insert_car_scores: ${error?.message}`);
    return data as unknown as SubmissionCarScoreRow[];
  },

  async listCarScoresForScore(scoreId: string): Promise<SubmissionCarScoreRow[]> {
    const { data, error } = await client()
      .from("submission_car_scores")
      .select(CAR_SCORE_COLS)
      .eq("score_id", scoreId)
      .order("slot", { ascending: true });
    if (error) throw new Error(`supabase_list_car_scores: ${error.message}`);
    return (data as unknown as SubmissionCarScoreRow[] | null) ?? [];
  },

  async listCarScoresByVariant(variantId: number): Promise<SubmissionCarScoreRow[]> {
    const { data, error } = await client()
      .from("submission_car_scores")
      .select(CAR_SCORE_COLS)
      .eq("variant_id", variantId);
    if (error) throw new Error(`supabase_car_scores_by_variant: ${error.message}`);
    return (data as unknown as SubmissionCarScoreRow[] | null) ?? [];
  },

  async listCarScoresByGeneration(generationId: number): Promise<SubmissionCarScoreRow[]> {
    const { data, error } = await client()
      .from("submission_car_scores")
      .select(CAR_SCORE_COLS)
      .eq("generation_id", generationId);
    if (error) throw new Error(`supabase_car_scores_by_generation: ${error.message}`);
    return (data as unknown as SubmissionCarScoreRow[] | null) ?? [];
  },
};
