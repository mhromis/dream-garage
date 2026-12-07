// Pure extractor for the "Load into garage" action. Given a saved
// submission (and the current draft), rebuilds a GarageState with
// real catalog blocks attached by read-only catalog lookups.
//
// IMPORTANT: this is the live draft path, not the saved-garage page.
// The "saved data only" rule applies to /garages/<id>; loading back
// into the draft must give each car a real catalog hit so scoring on
// the next PUT reads the same horsepower / weight / spec facts the
// saved score used. If a variant no longer exists (the catalog was
// pruned since save), that slot's Car.catalog is left undefined and
// the live Card renders "Not in catalog yet".

import type { GarageState, Slot } from "./types";
import { isFilled, emptyGarage } from "./types";
import type { SubmissionRow, SubmissionCarSnapshot } from "../history/types";
import type { HistoryStore } from "../history/store";
import type { CatalogStore } from "../catalog/store";
import type { Car, CatalogBlock, Field } from "../car/types";
import { emptyField } from "../car/types";
import { lookupCommonness, effectiveYearMax } from "../catalog/commonness";

export interface LoadSavedGarageInput {
  submissionId: string;
  force: boolean;                                  // overwrite non-empty draft only when true
  getDraft: () => Promise<GarageState>;
  writeDraft: (next: GarageState) => Promise<void>;
}

export type LoadSavedGarageResult =
  | { kind: "loaded"; state: GarageState }
  | { kind: "draft_not_empty" }
  | { kind: "not_found" };

function fieldFrom<T>(value: T | null, source: string): Field<T> {
  return { value, source, verified: false };
}

async function rebuildCar(snap: SubmissionCarSnapshot, catalogStore: CatalogStore): Promise<Car | null> {
  if (snap == null) return null;

  // Minimal Car built from saved fields. Unknown fields use the empty
  // field shape the migration path already uses for older garage.json
  // rows -- so the live validator accepts the state.
  const car: Car = {
    vin: snap.vin,
    intakeMode: snap.intake_method,
    originalInput: snap.link ?? "",
    finalLink: snap.link ?? "",
    year: fieldFrom<number>(snap.year ?? null, "saved"),
    make: fieldFrom<string>(snap.make ?? null, "saved"),
    model: fieldFrom<string>(snap.model ?? null, "saved"),
    trim: fieldFrom<string>(snap.trim ?? null, "saved"),
    bodyStyle: fieldFrom<string>(snap.canonical_body ?? null, "saved"),
    engine: emptyField<string>("saved"),
    horsepower: emptyField<number>("saved"),
    drivetrain: fieldFrom<string>(snap.listing_drivetrain ?? null, "saved"),
    transmission: emptyField<string>("saved"),
    displacementL: emptyField<number>("saved"),
    cylinders: emptyField<number>("saved"),
    fuelEconomyCity: emptyField<number>("saved"),
    fuelEconomyHwy: emptyField<number>("saved"),
    fuelEconomyCombined: emptyField<number>("saved"),
    price: {
      value: snap.price.value, source: snap.price.source || "saved",
      verified: snap.price.verified,
    },
    miles: fieldFrom<number>(snap.miles ?? null, "saved"),
    color: fieldFrom<string>(snap.color_raw ?? null, "saved"),
    title: emptyField<string>("saved"),
    sourceSite: emptyField<string>("saved"),
    priceVerified: !!snap.price.verified,
    verifiedPrice: fieldFrom<number>(snap.price.verified ? snap.price.value : null, "saved"),
    verifiedBy: emptyField<string>("saved"),
    lastSeen: emptyField<string>("saved"),
    recallCount: emptyField<number>("saved"),
    recallCampaigns: [],
    recallsByName: [],
    crashRating: emptyField<string>("saved"),
    errors: [],
  };

  // Read-only catalog attach: variant + generation. No AI, no
  // Marketcheck. If the variant has been pruned since save, leave
  // catalog undefined -- the live UI renders "Not in catalog yet".
  if (snap.variant_id != null && snap.generation_id != null) {
    try {
      const [variants, generation] = await Promise.all([
        catalogStore.getVariants([snap.variant_id]),
        catalogStore.getGeneration(snap.generation_id),
      ]);
      const variant = variants.find((v) => v.id === snap.variant_id) ?? null;
      if (variant && generation) {
        const block: CatalogBlock = {
          read_at: new Date().toISOString(),
          variant_id: variant.id,
          generation_id: generation.id,
          read: { kind: "hit", variant, generation },
          commonness: null,
        };
        // Same commonness attach pattern intake uses (D53).
        try {
          const yearMax = effectiveYearMax(generation.year_end ?? null);
          const common = await lookupCommonness(catalogStore, {
            generationId: generation.id,
            queryMake: generation.make,
            queryModel: generation.model_family,
            yearMin: generation.year_start ?? null,
            yearMax,
          });
          block.commonness = common;
        } catch (e) {
          console.warn("load_commonness_lookup_failed:", (e as Error).message);
        }
        car.catalog = block;
      }
    } catch (e) {
      console.warn("load_catalog_lookup_failed:", (e as Error).message);
    }
  }

  return car;
}

export async function loadSavedGarage(
  input: LoadSavedGarageInput,
  historyStore: HistoryStore,
  catalogStore: CatalogStore,
): Promise<LoadSavedGarageResult> {
  const submission: SubmissionRow | null = await historyStore.getSubmission(input.submissionId);
  if (!submission) return { kind: "not_found" };

  if (!input.force) {
    const draft = await input.getDraft();
    const hasFilled = draft.slots.some((s) => isFilled(s));
    if (hasFilled) return { kind: "draft_not_empty" };
  }

  // Challenge row lookup is cheap (and makes the loaded draft's
  // scoring_version match the one the submission was scored under).
  // The submission knows its challenge_id; fetch via the history
  // store's list-by-challenge path.
  const sameChallengeRows = await historyStore.listSubmissionsByChallenge(submission.challenge_id);
  // Any row works for the challenge pointer; the store doesn't expose
  // a direct challenge-by-id getter, but we also captured scoring
  // version at save time on the submission_scores row. Keep the
  // loaded state's challenge pointer minimal: id + opens_at + the
  // scoring_version read from the latest score row (fallback to "v1"
  // if, impossibly, there is no score row yet).
  // Ensures reproducibility: even if the global prompt's scoring_version
  // changes later, the loaded draft keeps the one the save used.
  const latestScore = await historyStore.getLatestScoreForSubmission(submission.id);

  const slots = (await Promise.all(
    submission.cars.map((snap) => rebuildCar(snap, catalogStore)),
  )).map<Slot>((car, i) => {
    if (!car) return null;
    const snap = submission.cars[i];
    return { kind: "filled", originalInput: snap?.link ?? "", car };
  });

  // Keep the loaded draft under the submission's challenge. opens_at
  // is authoritative on the challenges row, not on the breakdown JSON
  // (where prompt configs with opens_at: null leave it empty).
  const challengeRow = await historyStore.getChallenge(submission.challenge_id);
  const openedAt = challengeRow?.opens_at ?? "";
  const promptId = challengeRow?.prompt_id
    ?? (latestScore?.breakdown as { prompt_id?: string } | null)?.prompt_id
    ?? "sleeper-agents";

  // Suppress the unused-var warning: this list is read only for the
  // side effect of touching the store (and may inform later slices).
  void sameChallengeRows;

  const next: GarageState = {
    ...emptyGarage(),
    slots,
    challenge: {
      id: submission.challenge_id,
      prompt_id: promptId,
      scoring_version: latestScore?.scoring_version ?? challengeRow?.scoring_version_at_open ?? "v1",
      opens_at: openedAt,
    },
    breakdown: null,
  };

  await input.writeDraft(next);
  return { kind: "loaded", state: next };
}
