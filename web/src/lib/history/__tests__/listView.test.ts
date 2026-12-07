import { describe, expect, it } from "vitest";
import { buildHistoryGroups } from "../listView";
import type {
  ChallengeRow, SubmissionRow, SubmissionScoreRow,
} from "../types";

const CH_A: ChallengeRow = {
  id: "aaa", prompt_id: "sleeper-agents", scoring_version_at_open: "v1",
  opens_at: "2026-11-10", created_at: "2026-11-10T00:00:00Z",
};
const CH_B: ChallengeRow = {
  id: "bbb", prompt_id: "sleeper-agents", scoring_version_at_open: "v1",
  opens_at: "2026-11-16", created_at: "2026-11-16T00:00:00Z",
};

function sub(id: string, challengeId: string, iso: string, cars: Array<{ display_name: string } | null>): SubmissionRow {
  return {
    id, challenge_id: challengeId, label: `L-${id}`, note: null,
    created_at: iso,
    cars: cars.map((c, i) => c ? {
      slot: i as 0 | 1 | 2, vin: `V${id}`, link: null, intake_method: "vin" as const,
      price: { value: null, verified: false, source: "" },
      miles: null, color_raw: null, listing_drivetrain: null,
      variant_id: null, generation_id: null,
      display_name: c.display_name, phase_tag: null, image_match: null,
    } : null),
  };
}

function score(id: string, submissionId: string, scorable: boolean, total: number | null, reason: string | null): SubmissionScoreRow {
  return {
    id, submission_id: submissionId, scoring_version: "v1",
    scored_at: "2026-11-16T00:00:01Z", scorable, reason,
    garage_total: total, synergy: null, budget: {}, breakdown: {},
  };
}

describe("buildHistoryGroups", () => {
  it("newest-group-first; newest-submission-first within a group; empty cars rendered as empty string", () => {
    const sub1 = sub("s1", CH_A.id, "2026-11-10T10:00:00Z",
                     [{ display_name: "A" }, { display_name: "B" }, null]);
    const sub2 = sub("s2", CH_B.id, "2026-11-16T09:00:00Z",
                     [{ display_name: "X" }, { display_name: "Y" }, { display_name: "Z" }]);
    const sub3 = sub("s3", CH_B.id, "2026-11-16T12:00:00Z",
                     [{ display_name: "P" }, { display_name: "Q" }, { display_name: "R" }]);
    const bySub = new Map<string, SubmissionRow[]>([
      [CH_A.id, [sub1]], [CH_B.id, [sub2, sub3]],
    ]);
    const byScore = new Map<string, SubmissionScoreRow | null>([
      [sub1.id, score("sc1", sub1.id, false, null, "slots_not_filled")],
      [sub2.id, score("sc2", sub2.id, true, 72.3, null)],
      [sub3.id, score("sc3", sub3.id, true, 65.1, null)],
    ]);
    const groups = buildHistoryGroups([CH_A, CH_B], bySub, byScore);
    expect(groups[0].challenge.id).toBe(CH_B.id);
    expect(groups[1].challenge.id).toBe(CH_A.id);
    expect(groups[0].rows.map((r) => r.submissionId)).toEqual([sub3.id, sub2.id]);
    expect(groups[0].rows[0].total).toBe(65.1);
    expect(groups[1].rows[0].total).toBeNull();
    expect(groups[1].rows[0].reason).toBe("slots_not_filled");
    expect(groups[1].rows[0].carNames).toEqual(["A", "B", ""]);
  });

  it("submission with no score yet shows total=null + reason 'not scored yet'", () => {
    const s = sub("s1", CH_A.id, "2026-11-10T10:00:00Z", [null, null, null]);
    const groups = buildHistoryGroups([CH_A], new Map([[CH_A.id, [s]]]), new Map());
    expect(groups[0].rows[0].total).toBeNull();
    expect(groups[0].rows[0].reason).toBe("not scored yet");
  });
});
