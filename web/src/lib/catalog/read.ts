// catalogLookup: VIN -> hit | ambiguous | miss, using a CatalogStore.
//
// Logic (v0.2 spec, read path):
//   1. Build the 9-char vin_pattern from positions 1-8 + 10.
//   2. Look up the vin_patterns row.
//   3. If no row:               kind='miss'.
//   4. If candidate_variant_ids is non-empty (ambiguous pattern):
//      - fetch each candidate variant;
//      - if the listing trim case-insensitively matches EXACTLY ONE
//        candidate's trim, return that as a hit with
//        ambiguous_resolved_by='listing_trim' and the rest in
//        other_candidates;
//      - otherwise return kind='ambiguous' with the full candidate
//        list (first element is the picked-by-default when a card
//        has to pick one).
//   5. Else variant_id is set and non-ambiguous: return the single
//      hit.

import type { CatalogRead, CatalogVariant } from "./types";
import { vinPatternOf } from "./types";
import type { CatalogStore } from "./store";

export interface CatalogLookupInput {
  vin: string;
  listingTrim?: string | null;
}

function normTrim(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

export async function catalogLookup(
  store: CatalogStore,
  input: CatalogLookupInput,
): Promise<CatalogRead> {
  const pattern = vinPatternOf(input.vin);

  const vp = await store.getVinPattern(pattern);
  if (!vp) return { kind: "miss", vin_pattern: pattern };

  // Ambiguous: candidate_variant_ids is non-empty (variant_id may
  // also be set; we still prefer the candidate list for disambiguation).
  if (vp.candidate_variant_ids && vp.candidate_variant_ids.length > 0) {
    const candidates = await store.getVariants(vp.candidate_variant_ids);
    // Preserve the DB-declared order in the candidate list.
    const ordered = vp.candidate_variant_ids
      .map((id) => candidates.find((c) => c.id === id))
      .filter((v): v is CatalogVariant => !!v);

    if (ordered.length === 0) {
      // Rows pointed-at by candidate_variant_ids don't exist any more;
      // treat as miss so the write path can repair.
      return { kind: "miss", vin_pattern: pattern };
    }

    const want = normTrim(input.listingTrim);
    if (want) {
      const matches = ordered.filter((c) => normTrim(c.trim) === want);
      if (matches.length === 1) {
        const picked = matches[0];
        const generation = await store.getGeneration(picked.generation_id);
        if (generation) {
          return {
            kind: "hit",
            variant: picked,
            generation,
            ambiguous_resolved_by: "listing_trim",
            other_candidates: ordered.filter((c) => c.id !== picked.id),
          };
        }
      }
    }

    const picked = ordered[0];
    const generation = picked
      ? await store.getGeneration(picked.generation_id)
      : null;
    return { kind: "ambiguous", candidates: ordered, generation };
  }

  // Single-variant hit.
  if (vp.variant_id != null) {
    const variants = await store.getVariants([vp.variant_id]);
    const variant = variants.find((v) => v.id === vp.variant_id);
    if (!variant) return { kind: "miss", vin_pattern: pattern };
    const generation = await store.getGeneration(variant.generation_id);
    if (!generation) return { kind: "miss", vin_pattern: pattern };
    return { kind: "hit", variant, generation };
  }

  // Row exists but variant_id null and candidate_variant_ids empty:
  // nothing to point at. Treat as miss.
  return { kind: "miss", vin_pattern: pattern };
}
