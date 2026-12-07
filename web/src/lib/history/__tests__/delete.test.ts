import { describe, expect, it } from "vitest";
import { makeHistoryStub } from "./stub";

describe("deleteSubmission (history store)", () => {
  it("removes the submission and all its score + car-score rows via cascade", async () => {
    const h = makeHistoryStub();
    await h.upsertChallenge({
      id: "ch-x", prompt_id: "sleeper-agents", scoring_version_at_open: "v1",
      opens_at: "2026-11-16",
    });
    const sub = await h.insertSubmission({
      challenge_id: "ch-x", label: "to-delete", note: null, cars: [null, null, null],
    });
    const score = await h.insertSubmissionScore({
      submission_id: sub.id, scoring_version: "v1", scorable: false, reason: "test",
      garage_total: null, synergy: null, budget: {}, breakdown: {},
    });
    await h.insertSubmissionCarScores([
      { score_id: score.id, slot: 0, variant_id: 1, generation_id: 1, display_name: "x",
        eligible: true, reason: null, car_score: 10, estimated: false, attributes: [],
        snapshot_id: null, snapshot_as_of: null },
    ]);

    await h.deleteSubmission(sub.id);
    const d = h._dump();
    expect(d.submissions.find((s) => s.id === sub.id)).toBeUndefined();
    expect(d.scores.filter((s) => s.submission_id === sub.id).length).toBe(0);
    expect(d.carScores.filter((c) => c.score_id === score.id).length).toBe(0);
    // Challenge row is not touched.
    expect(d.challenges.length).toBe(1);
  });
});
