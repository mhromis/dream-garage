// Trim normalization for the variant key.
//
// - Stored trim: NEVER case-shifted. "M340i" stays "M340i", "i8" stays
//   "i8". Source (vpic / listing / none) and raw are recorded in
//   provenance.trim.
// - Matching: case-insensitive, whitespace collapsed, hyphens removed.
//   "CS", "cs", "C-S" and "c s" all compare equal.
// - vPIC Trim winning rule: vPIC Trim wins when present AND it is NOT a
//   comma-list. A comma-list (e.g. "Base, S") is vPIC saying "one of
//   these"; we fall back to the listing trim if it matches one of the
//   listed options (normalized), else store null with check_me=true.

export interface TrimPick {
  value: string | null;              // the trim to store (original case)
  source: "vpic" | "listing" | "none";
  value_raw: string | null;          // vPIC's actual string (for provenance)
  listing_raw: string | null;        // listing trim (for provenance)
  check_me: boolean;                 // comma-list without listing match
  normalized: string;                // for variant lookup (may be "")
}

export function normalizeTrim(s: string | null | undefined): string {
  if (s == null) return "";
  return s.toLowerCase().replace(/\s+/g, "").replace(/-/g, "");
}

function splitOptions(vpicTrim: string): string[] {
  return vpicTrim.split(",").map((p) => p.trim()).filter(Boolean);
}

export function pickTrim(vpicTrim: string | null, listingTrim: string | null): TrimPick {
  const v = (vpicTrim ?? "").trim();
  const l = (listingTrim ?? "").trim();

  // No vPIC trim: fall to listing.
  if (!v) {
    if (!l) {
      return {
        value: null, source: "none", value_raw: null, listing_raw: null,
        check_me: false, normalized: "",
      };
    }
    return {
      value: l, source: "listing", value_raw: null, listing_raw: l,
      check_me: false, normalized: normalizeTrim(l),
    };
  }

  // vPIC gave us a comma-list. Try to resolve via the listing.
  if (v.includes(",")) {
    const opts = splitOptions(v);
    if (l) {
      const normL = normalizeTrim(l);
      const hit = opts.find((o) => normalizeTrim(o) === normL);
      if (hit) {
        return {
          value: hit, source: "vpic", value_raw: v, listing_raw: l,
          check_me: false, normalized: normalizeTrim(hit),
        };
      }
    }
    return {
      value: null, source: "none", value_raw: v, listing_raw: l || null,
      check_me: true, normalized: "",
    };
  }

  // Single vPIC trim wins.
  return {
    value: v, source: "vpic", value_raw: v, listing_raw: l || null,
    check_me: false, normalized: normalizeTrim(v),
  };
}
