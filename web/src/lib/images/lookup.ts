// Pure lookup against the image-bank manifest. No I/O. Given a Car's
// year/make/model (+optional trim and color), return the best matching
// manifest entry, or a miss that tells the card to render a silhouette.
//
// Matching rules:
//   1. Filter by (make, model, year in [yearStart, yearEnd]).
//   2. Prefer entries whose trim matches the listing trim (case-
//      insensitive contains in either direction). An entry with no
//      trim is a fallback for the same model.
//   3. Among the remaining, prefer the entry with the smallest year
//      range covering the listing year (tightest fit wins).
//   4. Then prefer a color match on the primary color (also matches
//      against an alternate whose filename contains the color token).
//   5. Return the first file; if the listing color matches an
//      alternate's filename, return that alternate file.

import type { LookupInput, LookupResult, ManifestEntry, Manifest } from "./types";

function norm(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

function trimMatches(listingTrim: string, entryTrim: string): boolean {
  if (!entryTrim) return false;
  const a = norm(listingTrim);
  const b = norm(entryTrim);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

function rangeSize(e: ManifestEntry): number {
  return e.yearEnd - e.yearStart;
}

export function pickEntry(input: LookupInput, manifest: Manifest): LookupResult {
  const miss: LookupResult = {
    kind: "miss",
    body: input.bodyStyle ?? null,
    color: input.color ?? null,
  };
  if (!input.year || !input.make || !input.model) return miss;

  const make = norm(input.make);
  const model = norm(input.model);
  const year = input.year;

  const base = manifest.entries.filter(
    (e) => norm(e.make) === make && norm(e.model) === model &&
      year >= e.yearStart && year <= e.yearEnd,
  );
  if (base.length === 0) return miss;

  const listingTrim = input.trim ?? "";
  const withTrim = base.filter((e) => e.trim && trimMatches(listingTrim, e.trim));
  const withoutTrim = base.filter((e) => !e.trim);

  let candidates: ManifestEntry[];
  let trimMatched = false;
  if (withTrim.length > 0) {
    candidates = withTrim;
    trimMatched = true;
  } else if (withoutTrim.length > 0) {
    // Fall back to trim-less entries for the same model.
    candidates = withoutTrim;
  } else {
    // All candidates have trims but none match the listing trim.
    // Prefer the least-specific entry so a mismatched trim does not
    // show, e.g., a GT500 image for a base Mustang listing.
    candidates = [...base];
  }

  candidates = [...candidates].sort((a, b) => {
    const ra = rangeSize(a);
    const rb = rangeSize(b);
    if (ra !== rb) return ra - rb;
    const ca = norm(a.color);
    const cb = norm(b.color);
    const want = norm(input.color);
    const aMatch = want && ca === want ? 0 : 1;
    const bMatch = want && cb === want ? 0 : 1;
    return aMatch - bMatch;
  });

  const picked = candidates[0];

  // Prefer an alternate whose filename contains the listing color token.
  const want = norm(input.color);
  let file = picked.file;
  let colorMatched = !!want && norm(picked.color) === want;
  if (want && !colorMatched && picked.alternates && picked.alternates.length > 0) {
    const alt = picked.alternates.find((f) => f.toLowerCase().includes(want));
    if (alt) {
      file = alt;
      colorMatched = true;
    }
  }

  return {
    kind: "hit",
    entry: picked,
    file,
    colorMatched,
    trimMatched,
  };
}
