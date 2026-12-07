// Build a CardView from a saved (SubmissionCarSnapshot, car-score row)
// pair, never touching the live catalog. Used only by the saved
// /garages/<id> page. For back-compat with commit-2 rows whose
// snapshot lacks year/make/... the card falls back to the saved
// display_name as its title and leaves the image lookup null so the
// Card renders a silhouette.

import type { CardView, ScoringCardView, FieldView, CatalogView } from "../garage/cardView";
import type { SubmissionCarSnapshot, SubmissionCarScoreRow } from "./types";
import type { AttrBreakdown } from "../scoring/breakdown";
import { usd } from "../garage/format";
import { buildTiles } from "../garage/tiles";

function fv(label: string, value: string | number | null, source = "saved",
            fmt?: (n: number) => string): FieldView {
  if (value == null || value === "") {
    return { label, value: "unknown", source, verified: false,
             uncertain: false, isUnknown: true, isPending: false };
  }
  const text = typeof value === "number" && fmt ? fmt(value) : String(value);
  return { label, value: text, source, verified: false,
           uncertain: false, isUnknown: false, isPending: false };
}

function titleLineOf(snap: NonNullable<SubmissionCarSnapshot>): string {
  // Prefer the saved display_name; fall back to year+make+model+trim
  // when fields are present; last resort is the VIN.
  if (snap.display_name && snap.display_name.length > 0) {
    const parts = [snap.year, snap.make, snap.model, snap.trim]
      .map((p) => (p == null ? "" : String(p))).filter(Boolean);
    return parts.length > 0 ? parts.join(" ") : snap.display_name;
  }
  return snap.vin;
}

export function snapshotToCardView(
  snap: NonNullable<SubmissionCarSnapshot>,
  carScore: SubmissionCarScoreRow | null,
): CardView {
  const identity: FieldView[] = [
    fv("Year", snap.year ?? null),
    fv("Make", snap.make ?? null),
    fv("Model", snap.model ?? null),
    fv("Trim", snap.trim ?? null),
    fv("Body", snap.canonical_body ?? null),
  ];
  const specs: FieldView[] = [
    fv("Drivetrain", snap.listing_drivetrain ?? null),
  ];
  const listing: FieldView[] = [
    fv("Price", snap.price?.value ?? null, snap.price?.source || "saved", (n) => usd(n)),
    fv("Mileage", snap.miles ?? null, "saved", (n) => `${n.toLocaleString()} mi`),
    fv("Color", snap.color_raw ?? null),
  ];
  const trust: FieldView[] = [
    {
      label: "Price verification",
      value: snap.price?.verified ? "verified (saved)" : "unverified (saved)",
      source: snap.price?.source || "saved",
      verified: !!snap.price?.verified,
      uncertain: false, isUnknown: false, isPending: false,
    },
  ];

  const catalog: CatalogView = {
    status: snap.variant_id != null ? "hit" : "miss",
    name: snap.display_name || null,
    phaseTag: snap.phase_tag ?? null,
    statusLine: snap.variant_id != null ? "Saved · in catalog" : "Saved · no catalog match",
    est: false,
    ambiguousResolvedByListingTrim: false,
    commonness: carScore?.snapshot_as_of
      ? {
        activeCount: 0,           // not stored on the car-score row
        asOf: carScore.snapshot_as_of,
        status: "ok",
      }
      : null,
    variantId: snap.variant_id ?? null,
  };

  return {
    vin: snap.vin,
    intakeMode: snap.intake_method,
    finalLink: snap.link ?? "",
    originalInput: snap.link ?? "",
    titleLine: titleLineOf(snap),
    identity, specs, listing, trust, safety: [],
    catalog,
    header: {
      eyebrow: [snap.year, snap.make].filter((p) => p != null && p !== "").map(String).join(" "),
      title: [snap.model, snap.trim].filter((p) => p != null && p !== "").map(String).join(" ") || snap.display_name || "Car",
      chips: snap.phase_tag ? [snap.phase_tag] : [],
    },
    classTier: null,
    lookup: {
      ...(snap.image_lookup ?? {
        // Commit-2 rows (no image_lookup saved): silhouette fallback.
        year: null, make: null, model: null, trim: null, color: null, bodyStyle: null,
      }),
      variantId: snap.variant_id ?? null,
    },
    price: {
      text: snap.price?.value != null ? usd(snap.price.value) : null,
      from: snap.price?.value != null ? "page" : null,
      label: snap.price?.value != null ? (snap.price.verified ? "verified" : "unverified") : null,
    },
    verifyLabel: snap.price?.value == null ? null
      : snap.price.verified ? { text: "VERIFIED", tone: "ok" } : { text: "UNVERIFIED", tone: "warn" },
    tiles: buildTiles({ catalogVariant: null, carHorsepower: null, carTransmission: null, miles: snap.miles ?? null }),
    priceVerified: !!snap.price?.verified,
    hasListingData: !!(snap.price?.value || snap.miles || snap.color_raw),
    recallCampaigns: [],
    recallsByName: [],
    errors: [],
    scoring: toSavedScoringCardView(carScore),
  };
}

function toSavedScoringCardView(row: SubmissionCarScoreRow | null): ScoringCardView | null {
  if (!row) return null;
  const attrs = (row.attributes as unknown as AttrBreakdown[]) ?? [];
  if (!row.eligible) {
    return {
      eligible: false,
      carScore: null,
      ineligibleReasonLabel: row.reason ?? "ineligible",
      attributes: attrs,
      estimatedFields: attrs.filter((a) => a.estimated).map((a) => a.id),
    };
  }
  return {
    eligible: true,
    carScore: row.car_score ?? 0,
    ineligibleReasonLabel: null,
    attributes: attrs,
    estimatedFields: attrs.filter((a) => a.estimated).map((a) => a.id),
  };
}

