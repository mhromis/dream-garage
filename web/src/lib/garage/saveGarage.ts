// Pure save orchestrator: given a garage state with an active
// challenge, a freshly computed breakdown, and a HistoryStore, write
// the challenge (if new), the submission, the score row and one
// car-score row per filled+scored slot. Returns the submission id.
//
// The function is pure of I/O except for the store calls so the save
// route is a thin HTTP shell and the unit test can run entirely
// offline.

import type { GarageState, FilledSlot } from "./types";
import { isFilled } from "./types";
import type { Challenge } from "../challenge/newChallenge";
import type { SlotScoredBreakdown } from "./scoreGarage";
import type { HistoryStore } from "../history/store";
import type {
  SubmissionCarSnapshot, NewSubmissionCarScoreRow,
} from "../history/types";
import { displayName } from "../catalog/displayName";

// crypto.randomUUID is in both browser and Node 18+. If neither is
// available (unsupported runtime), throw -- a clock-based fake would
// give us non-unique or non-v4 ids and silently corrupt the history.
function mintUuid(): string {
  const g = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (g && typeof g.randomUUID === "function") return g.randomUUID();
  throw new Error("crypto.randomUUID unavailable; cannot mint challenge id");
}

export interface SaveGarageInput {
  state: GarageState;
  label: string;
  note: string | null;
  // When state.challenge.id is missing, Save mints one and this
  // callback persists the updated state to disk. The route passes
  // writeGarage; the unit test passes a mock.
  persistChallengeId: (state: GarageState) => Promise<void>;
  // Compute the breakdown for the state (same call PUT uses, so the
  // saved breakdown and the live breakdown are identical bytes).
  computeBreakdown: (state: GarageState) => Promise<SlotScoredBreakdown>;
}

export interface SaveGarageResult {
  submission_id: string;
  challenge_id: string;
}

// The budget shape saved in submission_scores.budget. Narrower than
// what the live breakdown carries; computed here from state + breakdown.
export interface SavedBudget {
  used: number;
  ceiling: number;
  unverified_amount: number;
}

function computeSavedBudget(state: GarageState, breakdown: SlotScoredBreakdown): SavedBudget {
  const used = breakdown.budget.spent;
  const ceiling = breakdown.budget.limit;
  let unverified_amount = 0;
  for (const slot of state.slots) {
    if (!isFilled(slot)) continue;
    const car = slot.car;
    const p = car.price?.value;
    if (p != null && !car.priceVerified) unverified_amount += p;
  }
  return { used, ceiling, unverified_amount };
}

function snapshotCar(slot: FilledSlot, slotIndex: 0 | 1 | 2): SubmissionCarSnapshot {
  const car = slot.car;
  const block = car.catalog;
  const hit = block && block.read.kind === "hit" ? block.read : null;
  const name = hit ? displayName(hit.generation, hit.variant) : null;
  return {
    slot: slotIndex,
    vin: car.vin,
    link: car.finalLink || car.originalInput || null,
    intake_method: car.intakeMode,
    price: {
      value: car.price?.value ?? null,
      verified: !!car.priceVerified,
      source: car.verifiedBy?.value ? `marketcheck_${car.verifiedBy.value}` : (car.price?.source ?? ""),
    },
    miles: car.miles?.value ?? null,
    color_raw: car.color?.value ?? null,
    listing_drivetrain: car.drivetrain?.value ?? null,
    variant_id: hit?.variant.id ?? null,
    generation_id: hit?.generation.id ?? null,
    display_name: name?.name ?? (car.model?.value ?? car.vin),
    phase_tag: name?.phaseTag ?? null,
    // D42: no image bytes.
    image_match: null,
    // Commit 3 additions: identity fields + the lookup object the
    // live Card feeds to BayImagePanel, so the saved page can render
    // without a live catalog read.
    year: car.year?.value ?? null,
    make: car.make?.value ?? null,
    model: car.model?.value ?? null,
    trim: car.trim?.value ?? null,
    canonical_body: hit?.variant.body ?? null,
    image_lookup: {
      year: car.year?.value ?? null,
      make: car.make?.value ?? null,
      model: car.model?.value ?? null,
      trim: car.trim?.value ?? null,
      color: car.color?.value ?? null,
      bodyStyle: car.bodyStyle?.value ?? null,
    },
  };
}

export async function saveGarage(
  input: SaveGarageInput, store: HistoryStore,
): Promise<SaveGarageResult> {
  const state = input.state;
  const challenge = state.challenge ?? null;
  if (!challenge) throw new Error("no_challenge");

  // Back-fill id for a commit-6 challenge, then persist the updated
  // garage.json before writing anything to the DB (so a crash leaves
  // the id on disk, matching the row the next save would try to make).
  let withId: Challenge;
  if (!challenge.id) {
    withId = { ...challenge, id: mintUuid() };
    const patched: GarageState = { ...state, challenge: withId };
    await input.persistChallengeId(patched);
    state.challenge = withId;
  } else {
    withId = challenge as Challenge & { id: string };
  }
  const challengeId = withId.id as string;

  await store.upsertChallenge({
    id: challengeId,
    prompt_id: withId.prompt_id,
    scoring_version_at_open: withId.scoring_version,
    opens_at: withId.opens_at,
  });

  // One re-score at save time; the saved breakdown is this exact run.
  const breakdown = await input.computeBreakdown(state);

  // Snapshot cars for the jsonb `cars` column (3-long, null for empty).
  const cars: SubmissionCarSnapshot[] = state.slots.map((slot, i) =>
    isFilled(slot) ? snapshotCar(slot, i as 0 | 1 | 2) : null,
  );

  const submission = await store.insertSubmission({
    challenge_id: challengeId,
    label: input.label,
    note: input.note,
    cars,
  });

  // From here on, if anything fails we roll back by deleting the
  // submission. The delete cascades to any score / car-score rows
  // that did make it in, so History never shows a half-saved garage.
  // A failed cleanup is logged but doesn't mask the original error.
  const rollback = async (cause: unknown): Promise<never> => {
    try { await store.deleteSubmission(submission.id); }
    catch (cleanupErr) {
      console.warn("save_rollback_cleanup_failed:", (cleanupErr as Error).message);
    }
    throw cause;
  };

  try {
    const savedBudget = computeSavedBudget(state, breakdown);
    const score = await store.insertSubmissionScore({
      submission_id: submission.id,
      scoring_version: withId.scoring_version,
      scorable: breakdown.valid,
      reason: breakdown.invalid_reason ?? null,
      garage_total: breakdown.valid ? breakdown.garage_total : null,
      synergy: breakdown.synergy as unknown as Record<string, unknown>,
      budget: savedBudget as unknown as Record<string, unknown>,
      breakdown: breakdown as unknown as Record<string, unknown>,
    });

    const carScoreRows: NewSubmissionCarScoreRow[] = [];
    breakdown.cars.forEach((c, i) => {
      if (!c) return;
      carScoreRows.push({
        score_id: score.id,
        slot: i as 0 | 1 | 2,
        variant_id: c.variant_id,
        generation_id: c.generation_id,
        display_name: cars[i]?.display_name ?? "",
        eligible: c.eligible,
        reason: c.ineligible_reason ?? null,
        car_score: c.eligible ? c.car_score : null,
        estimated: c.attributes.some((a) => a.estimated),
        attributes: c.attributes as unknown as Record<string, unknown>[],
        snapshot_id: c.snapshot_used?.id ?? null,
        snapshot_as_of: c.snapshot_used?.as_of ?? null,
      });
    });
    if (carScoreRows.length > 0) await store.insertSubmissionCarScores(carScoreRows);

    return { submission_id: submission.id, challenge_id: challengeId };
  } catch (err) {
    return rollback(err);
  }
}
