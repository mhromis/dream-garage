// toCardView(car): map a Car to display-only props. The Card component
// renders ONLY from this view, so a later design pass can swap the
// visual layer without touching data. Values here are strings ready
// for display; source and badges are structural so the design pass
// can decide how to render them.

import type { Car, Field } from "../car/types";
import { displayName, modelTrimName } from "../catalog/displayName";
import { effectivePrice, usd } from "./format";
import { buildTiles, type Tiles } from "./tiles";
import type { CarBreakdown, AttrBreakdown } from "../scoring/breakdown";

export interface FieldView {
  label: string;
  value: string;      // "unknown" when the underlying value is null
  source: string;     // raw source tag; design pass maps to a chip color
  verified: boolean;
  uncertain: boolean;
  isUnknown: boolean;
  isPending: boolean; // source ends with "_pending"
}

// Catalog view: all three CatalogRead outcomes plus "no read attempted"
// (for legacy garage.json rows). "est" is true when any of HP, curb
// weight, engine_configuration or aspiration came from ai_web_estimate
// per the variant's provenance.
export type CatalogStatus =
  | "unknown"       // no catalog block on the car
  | "hit"
  | "ambiguous"
  | "miss";

export interface CatalogView {
  status: CatalogStatus;
  name: string | null;         // "987.1 Cayman S" (null when no hit)
  phaseTag: string | null;     // descriptive phase ("pre-LCI")
  statusLine: string;          // "In catalog" | "Ambiguous: ..." | "Not in catalog yet" | ""
  est: boolean;                // any catalog value came from ai_web_estimate
  ambiguousResolvedByListingTrim: boolean;
  // Commonness (Spec, D53). Non-null only on a catalog hit with a
  // stored snapshot. The Count listings button is shown on a hit with
  // commonness null.
  commonness: {
    activeCount: number;
    asOf: string;              // "YYYY-MM-DD"
    status: "ok" | "suspect_zero";
  } | null;
  variantId: number | null;    // for the Count listings button
}

export interface CardView {
  vin: string;
  intakeMode: Car["intakeMode"];
  finalLink: string;
  originalInput: string;

  titleLine: string;              // e.g. "2008 Ford Mustang Shelby GT500"
  // Card header (D40 card): eyebrow "{year} {make}", title "{model}
  // {trim}" (catalog names on a hit), generation and phase as chips.
  header: CardHeader;
  // Class badge tier; null until a tier exists (the card hides it).
  classTier: string | null;
  identity: FieldView[];
  specs: FieldView[];
  listing: FieldView[];
  trust: FieldView[];
  safety: FieldView[];
  catalog: CatalogView;

  // Structured fields used by the image-bank lookup. Not for display.
  lookup: {
    year: number | null;
    make: string | null;
    model: string | null;
    trim: string | null;
    color: string | null;
    bodyStyle: string | null;
    variantId: number | null;   // catalog hit variant, for carimage pins
  };

  // The price the card shows and the meter counts (effectivePrice).
  // label is "verified" only when the Verify match is fresh.
  price: {
    text: string | null;            // "$38,171", null when no price at all
    from: "page" | "verified" | null;
    label: "verified" | "unverified" | null;
  };

  // The card's single Verify status label; null when there is no price
  // (the card shows "No price yet · press Verify" instead).
  verifyLabel: { text: "VERIFIED" | "UNVERIFIED" | "PRICE MISMATCH"; tone: "ok" | "warn" } | null;

  // Stat tiles. HP and gearbox come from the catalog variant on a hit.
  tiles: Tiles;

  // Flags the card can use to decide badges.
  priceVerified: boolean;
  hasListingData: boolean;
  recallCampaigns: string[];
  recallsByName: { name: string; campaigns: string[] }[];
  errors: string[];

  // Scoring (commit 6). Non-null only when a challenge is active AND
  // the garage has been scored. Eligible cars get a car_score and the
  // list of attribute breakdowns; ineligible cars carry just the
  // eligibility reason so the card can show a plain-text line.
  scoring: ScoringCardView | null;
}

export interface CardHeader {
  eyebrow: string;     // "2003 VOLKSWAGEN"
  title: string;       // "Passat W8 4Motion"
  chips: string[];     // ["B5", "B5.5"]
}

export interface ScoringCardView {
  eligible: boolean;
  carScore: number | null;
  ineligibleReasonLabel: string | null;
  attributes: AttrBreakdown[];
  estimatedFields: string[];
}

export function toScoringCardView(bd: CarBreakdown | undefined | null): ScoringCardView | null {
  if (!bd) return null;
  if (!bd.eligible) {
    return {
      eligible: false,
      carScore: null,
      ineligibleReasonLabel: labelIneligible(bd.ineligible_reason ?? "unknown"),
      attributes: bd.attributes,
      estimatedFields: bd.estimated_fields,
    };
  }
  return {
    eligible: true,
    carScore: bd.car_score,
    ineligibleReasonLabel: null,
    attributes: bd.attributes,
    estimatedFields: bd.estimated_fields,
  };
}

// One-line card notes ("Not eligible: convertible", "Needs listing count").
export function labelIneligible(reason: string): string {
  if (reason.startsWith("body_not_in_set:")) {
    const body = reason.slice("body_not_in_set:".length);
    return body && body !== "null" ? `Not eligible: ${body}` : "Not eligible: body unknown";
  }
  if (reason === "not_in_catalog") return "Not in catalog yet";
  if (reason === "missing_core:power_to_weight") return "Needs HP and weight";
  if (reason === "missing_core:rarity") return "Needs listing count";
  if (reason === "missing_core:rarity_bounds_uncalibrated") return "Scoring not calibrated";
  if (reason.startsWith("missing_core:")) return `Needs ${reason.slice("missing_core:".length).replace(/_/g, " ")}`;
  return `Not eligible: ${reason}`;
}

function fv<T>(label: string, f: Field<T>, format?: (v: T) => string): FieldView {
  const value = f.value;
  const isUnknown = value === null || value === undefined || value === "";
  const isPending = f.source.endsWith("_pending");
  return {
    label,
    value: isUnknown ? "unknown" : (format ? format(value as T) : String(value)),
    source: f.source,
    verified: f.verified,
    uncertain: !!f.uncertain,
    isUnknown,
    isPending,
  };
}

function titleLineOf(car: Car): string {
  const parts = [car.year.value, car.make.value, car.model.value, car.trim.value]
    .filter((p) => p !== null && p !== "")
    .map(String);
  return parts.join(" ").trim();
}

function headerOf(car: Car): CardHeader {
  const eyebrow = [car.year.value, car.make.value]
    .filter((p) => p !== null && p !== "").map(String).join(" ");
  const read = car.catalog?.read;
  const gen = read?.kind === "hit" || read?.kind === "ambiguous" ? read.generation ?? null : null;
  const variant = read?.kind === "hit" ? read.variant : read?.kind === "ambiguous" ? read.candidates[0] ?? null : null;
  if (gen && variant) {
    const chips: string[] = [];
    for (const c of [gen.generation_code, variant.phase]) {
      const s = (c ?? "").trim();
      if (s && !chips.includes(s)) chips.push(s);
    }
    const title = modelTrimName(gen, variant);
    if (title) return { eyebrow, title, chips };
  }
  const title = [car.model.value, car.trim.value]
    .filter((p) => p !== null && p !== "").map(String).join(" ");
  return { eyebrow, title: title || "Car", chips: [] };
}

function toCatalogView(car: Car): CatalogView {
  const block = car.catalog;
  if (!block) {
    return {
      status: "unknown",
      name: null, phaseTag: null, statusLine: "",
      est: false, ambiguousResolvedByListingTrim: false,
      commonness: null, variantId: null,
    };
  }
  const read = block.read;
  if (read.kind === "miss") {
    return {
      status: "miss",
      name: null, phaseTag: null, statusLine: "Not in catalog yet",
      est: false, ambiguousResolvedByListingTrim: false,
      commonness: null, variantId: null,
    };
  }
  if (read.kind === "ambiguous") {
    const picked = read.candidates[0];
    const dn = picked && read.generation
      ? displayName(read.generation, picked)
      : { name: null, phaseTag: null };
    const trims = read.candidates.map((c) => c.trim || "?").join(", ");
    return {
      status: "ambiguous",
      name: dn.name,
      phaseTag: dn.phaseTag,
      statusLine: `Ambiguous: ${trims}`,
      est: hasEstProvenance(picked),
      ambiguousResolvedByListingTrim: false,
      commonness: null, variantId: null,
    };
  }
  // hit
  const dn = displayName(read.generation, read.variant);
  const c = block.commonness ?? null;
  return {
    status: "hit",
    name: dn.name,
    phaseTag: dn.phaseTag,
    statusLine: "In catalog",
    est: hasEstProvenance(read.variant),
    ambiguousResolvedByListingTrim: read.ambiguous_resolved_by === "listing_trim",
    commonness: c ? { activeCount: c.activeCount, asOf: c.asOf, status: c.status } : null,
    variantId: read.variant.id,
  };
}

function hasEstProvenance(variant: { provenance?: Record<string, unknown> } | undefined | null): boolean {
  const p = variant?.provenance;
  if (!p || typeof p !== "object") return false;
  for (const key of ["horsepower", "curb_weight_lb", "engine_configuration", "aspiration"]) {
    const row = (p as Record<string, unknown>)[key];
    if (row && typeof row === "object") {
      const src = (row as Record<string, unknown>).source;
      if (typeof src === "string" && src.startsWith("ai_web_estimate")) return true;
    }
  }
  return false;
}

export function toCardView(car: Car, scoring?: CarBreakdown | null): CardView {
  const identity: FieldView[] = [
    fv("Year", car.year),
    fv("Make", car.make),
    fv("Model", car.model),
    fv("Trim", car.trim),
    fv("Body", car.bodyStyle),
  ];

  const specs: FieldView[] = [
    fv("Engine", car.engine),
    fv("Horsepower", car.horsepower, (n) => `${n} hp`),
    fv("Displacement", car.displacementL, (n) => `${n}L`),
    fv("Cylinders", car.cylinders),
    fv("Drivetrain", car.drivetrain),
    fv("Transmission", car.transmission),
    fv("MPG city", car.fuelEconomyCity),
    fv("MPG highway", car.fuelEconomyHwy),
    fv("MPG combined", car.fuelEconomyCombined),
  ];

  const listing: FieldView[] = [
    fv("Price", car.price, (n) => usd(n)),
    fv("Mileage", car.miles, (n) => `${n.toLocaleString()} mi`),
    fv("Color", car.color),
    fv("Title", car.title),
    fv("Source site", car.sourceSite),
  ];

  const priceMismatch = car.errors.includes("price_mismatch");
  const trust: FieldView[] = [
    {
      label: "Price verification",
      value: priceMismatch
        ? "price mismatch"
        : car.price.value === null && car.verifiedPrice.value === null
          ? "no price to verify"
          : car.priceVerified ? "verified" : "unverified",
      source: car.verifiedBy.value ? `marketcheck_${car.verifiedBy.value}` : car.lastSeen.source,
      verified: car.priceVerified,
      uncertain: priceMismatch,
      isUnknown: car.price.value === null && car.verifiedPrice.value === null,
      isPending: car.lastSeen.source.endsWith("_pending"),
    },
    fv("Verified price", car.verifiedPrice, (n) => usd(n)),
    fv("Last seen", car.lastSeen),
  ];

  const safety: FieldView[] = [
    fv("Recalls", car.recallCount, (n) => `${n} campaign${n === 1 ? "" : "s"}`),
    fv("Crash rating", car.crashRating),
  ];

  const ep = effectivePrice(car);
  const price: CardView["price"] = {
    text: ep.value === null ? null : usd(ep.value),
    from: ep.from,
    label: ep.from === null ? null : car.priceVerified ? "verified" : "unverified",
  };

  const hasListingData = !!(car.price.value || car.miles.value || car.color.value || car.title.value);

  return {
    vin: car.vin,
    intakeMode: car.intakeMode,
    finalLink: car.finalLink,
    originalInput: car.originalInput,
    titleLine: titleLineOf(car) || "Car",
    header: headerOf(car),
    classTier: null,
    identity, specs, listing, trust, safety,
    catalog: toCatalogView(car),
    lookup: {
      year: car.year.value,
      make: car.make.value,
      model: car.model.value,
      trim: car.trim.value,
      color: car.color.value,
      bodyStyle: car.bodyStyle.value,
      variantId: car.catalog?.read.kind === "hit" ? car.catalog.read.variant.id : null,
    },
    price,
    verifyLabel: priceMismatch ? { text: "PRICE MISMATCH", tone: "warn" }
      : price.text === null ? null
      : car.priceVerified ? { text: "VERIFIED", tone: "ok" }
      : { text: "UNVERIFIED", tone: "warn" },
    tiles: buildTiles({
      catalogVariant: car.catalog?.read.kind === "hit" ? car.catalog.read.variant : null,
      carHorsepower: car.horsepower.value,
      carTransmission: car.transmission.value,
      miles: car.miles.value,
    }),
    priceVerified: car.priceVerified,
    hasListingData,
    recallCampaigns: [...car.recallCampaigns],
    recallsByName: car.recallsByName.map((r) => ({ name: r.name, campaigns: [...r.campaigns] })),
    errors: [...car.errors],
    scoring: toScoringCardView(scoring ?? null),
  };
}
