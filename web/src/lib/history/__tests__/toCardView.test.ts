import { describe, expect, it } from "vitest";
import { snapshotToCardView } from "../toCardView";
import type { SubmissionCarScoreRow, SubmissionCarSnapshot } from "../types";

function snap(over: Partial<NonNullable<SubmissionCarSnapshot>> = {}): NonNullable<SubmissionCarSnapshot> {
  return {
    slot: 0, vin: "X".repeat(17), link: "https://example.com/x",
    intake_method: "link",
    price: { value: 25000, verified: true, source: "marketcheck_active" },
    miles: 50000, color_raw: "Red", listing_drivetrain: "rwd",
    variant_id: 42, generation_id: 7,
    display_name: "987.1 Cayman S", phase_tag: null,
    image_match: null,
    year: 2006, make: "Porsche", model: "Cayman", trim: "S",
    canonical_body: "coupe",
    image_lookup: { year: 2006, make: "Porsche", model: "Cayman", trim: "S", color: "Red", bodyStyle: "Coupe" },
    ...over,
  };
}

function carScore(over: Partial<SubmissionCarScoreRow> = {}): SubmissionCarScoreRow {
  return {
    id: "cs-1", score_id: "s-1", slot: 0, variant_id: 42, generation_id: 7,
    display_name: "987.1 Cayman S", eligible: true, reason: null,
    car_score: 72.3, estimated: false,
    attributes: [
      { id: "performance", role: "core", method: "curve", raw_value: 0.1,
        source: "epa", estimated: false, weight: 45, direction: "normal",
        attr_score: 75, missing: false },
    ],
    snapshot_id: 101, snapshot_as_of: "2026-11-10",
    ...over,
  };
}

describe("snapshotToCardView", () => {
  it("fills identity, listing, and image lookup from a full snapshot (commit-3 shape)", () => {
    const v = snapshotToCardView(snap(), carScore());
    expect(v.titleLine).toBe("2006 Porsche Cayman S");
    expect(v.identity.find((f) => f.label === "Make")?.value).toBe("Porsche");
    expect(v.listing.find((f) => f.label === "Price")?.value).toContain("25,000");
    expect(v.lookup).toEqual({
      year: 2006, make: "Porsche", model: "Cayman", trim: "S", color: "Red", bodyStyle: "Coupe", variantId: 42,
    });
    expect(v.scoring?.eligible).toBe(true);
    expect(v.scoring?.carScore).toBe(72.3);
  });

  it("commit-2 snapshot (no year/make/model/image_lookup) falls back to display_name and silhouette-null lookup", () => {
    const legacy = {
      slot: 0 as const, vin: "Y".repeat(17), link: null,
      intake_method: "vin" as const,
      price: { value: null, verified: false, source: "" },
      miles: null, color_raw: null, listing_drivetrain: null,
      variant_id: 1, generation_id: 1,
      display_name: "VE G8 GXP", phase_tag: null,
      image_match: null,
      // commit-2: new fields absent
    };
    const v = snapshotToCardView(legacy, null);
    expect(v.titleLine).toBe("VE G8 GXP");
    // image_lookup falls back to all-null, so the Card renders a silhouette.
    expect(v.lookup).toEqual({ year: null, make: null, model: null, trim: null, color: null, bodyStyle: null, variantId: 1 });
    // No score row -> no scoring section.
    expect(v.scoring).toBeNull();
  });

  it("ineligible car-score renders the ineligible reason, no car_score", () => {
    const v = snapshotToCardView(snap(), carScore({ eligible: false, reason: "body_not_in_set:truck", car_score: null }));
    expect(v.scoring?.eligible).toBe(false);
    expect(v.scoring?.ineligibleReasonLabel).toBe("body_not_in_set:truck");
    expect(v.scoring?.carScore).toBeNull();
  });
});
