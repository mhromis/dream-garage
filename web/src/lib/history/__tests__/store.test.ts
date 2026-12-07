import { describe, expect, it } from "vitest";
import { makeHistoryStub } from "./stub";

const CH = {
  id: "11111111-1111-1111-1111-111111111111",
  prompt_id: "sleeper-agents", scoring_version_at_open: "v1", opens_at: "2026-11-16",
};

describe("HistoryStore (stub)", () => {
  it("upsertChallenge is idempotent on id", async () => {
    const s = makeHistoryStub();
    const a = await s.upsertChallenge(CH);
    const b = await s.upsertChallenge({ ...CH, prompt_id: "ignored-on-conflict" });
    expect(a.id).toBe(CH.id);
    expect(b.id).toBe(CH.id);
    expect(s._dump().challenges.length).toBe(1);
    // The returned row is the existing one, not a duplicate-on-top.
    expect(b.prompt_id).toBe("sleeper-agents");
  });

  it("two challenges the same day with different ids stay separate (D56 note)", async () => {
    const s = makeHistoryStub();
    await s.upsertChallenge(CH);
    const other = { ...CH, id: "22222222-2222-2222-2222-222222222222" };
    await s.upsertChallenge(other);
    expect(s._dump().challenges.length).toBe(2);
  });

  it("deleteSubmission cascades to scores and car_scores", async () => {
    const s = makeHistoryStub();
    await s.upsertChallenge(CH);
    const sub = await s.insertSubmission({
      challenge_id: CH.id, label: "A", note: null, cars: [null, null, null],
    });
    const score = await s.insertSubmissionScore({
      submission_id: sub.id, scoring_version: "v1", scorable: false, reason: null,
      garage_total: null, synergy: null, budget: {}, breakdown: {},
    });
    await s.insertSubmissionCarScores([
      {
        score_id: score.id, slot: 0, variant_id: 1, generation_id: 10,
        display_name: "x", eligible: true, reason: null, car_score: 80,
        estimated: false, attributes: [], snapshot_id: 1, snapshot_as_of: "2026-11-16",
      },
      {
        score_id: score.id, slot: 1, variant_id: 2, generation_id: 11,
        display_name: "y", eligible: true, reason: null, car_score: 70,
        estimated: false, attributes: [], snapshot_id: 2, snapshot_as_of: "2026-11-16",
      },
    ]);
    expect(s._dump().carScores.length).toBe(2);
    expect(s._dump().scores.length).toBe(1);

    await s.deleteSubmission(sub.id);
    expect(s._dump().submissions.length).toBe(0);
    expect(s._dump().scores.length).toBe(0);
    expect(s._dump().carScores.length).toBe(0);
  });

  it("insertSubmissionCarScores fans out the input array (one row per input)", async () => {
    const s = makeHistoryStub();
    await s.upsertChallenge(CH);
    const sub = await s.insertSubmission({
      challenge_id: CH.id, label: "A", note: null, cars: [null, null, null],
    });
    const score = await s.insertSubmissionScore({
      submission_id: sub.id, scoring_version: "v1", scorable: false, reason: null,
      garage_total: null, synergy: null, budget: {}, breakdown: {},
    });
    const rows = await s.insertSubmissionCarScores([
      { score_id: score.id, slot: 0, variant_id: 100, generation_id: 10,
        display_name: "a", eligible: true, reason: null, car_score: 10,
        estimated: false, attributes: [], snapshot_id: null, snapshot_as_of: null },
      { score_id: score.id, slot: 1, variant_id: 101, generation_id: 10,
        display_name: "b", eligible: true, reason: null, car_score: 20,
        estimated: false, attributes: [], snapshot_id: null, snapshot_as_of: null },
      { score_id: score.id, slot: 2, variant_id: 102, generation_id: 11,
        display_name: "c", eligible: true, reason: null, car_score: 30,
        estimated: false, attributes: [], snapshot_id: null, snapshot_as_of: null },
    ]);
    expect(rows.length).toBe(3);
    const stored = await s.listCarScoresForScore(score.id);
    expect(stored.map((r) => r.slot)).toEqual([0, 1, 2]);
  });

  it("several score rows per (submission, version) are allowed; latest wins", async () => {
    const s = makeHistoryStub();
    await s.upsertChallenge(CH);
    const sub = await s.insertSubmission({
      challenge_id: CH.id, label: "A", note: null, cars: [null, null, null],
    });
    const first = await s.insertSubmissionScore({
      submission_id: sub.id, scoring_version: "v1", scorable: true, reason: null,
      garage_total: 60, synergy: null, budget: {}, breakdown: { v: 1 },
    });
    await new Promise((r) => setTimeout(r, 2));
    const second = await s.insertSubmissionScore({
      submission_id: sub.id, scoring_version: "v1", scorable: true, reason: null,
      garage_total: 65, synergy: null, budget: {}, breakdown: { v: 2 },
    });
    const latest = await s.getLatestScoreForSubmission(sub.id);
    expect(latest?.id).toBe(second.id);
    expect(latest?.id).not.toBe(first.id);
    expect((await s.listScoresForSubmission(sub.id)).length).toBe(2);
  });
});
