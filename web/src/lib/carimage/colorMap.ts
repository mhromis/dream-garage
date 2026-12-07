// Pure color mapping: listing color string -> carimage.dev preset
// name. The preset list comes from GET /api/v1/images/options and is
// cached by cache.ts; this module stays pure so it can be tested
// without any I/O.
//
// Rule: exact (case-insensitive) match first; then substring hit of a
// preset name inside the listing string; then substring hit of the
// listing string inside a preset name; null when nothing matches. A
// null result means "render with no color", which lets carimage.dev
// use its default paint.

export interface ColorMatch {
  preset: string | null;   // one of the preset names, or null
  matchedBy: "exact" | "preset_in_listing" | "listing_in_preset" | "none";
}

// Small normalization: lowercase, strip metallic/pearl/metallic/paint,
// collapse whitespace. Keeps the core color words.
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/metallic|pearl(?:escent)?|paint|exterior|color|clearcoat/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function mapColorToPreset(listing: string | null | undefined, presets: readonly string[]): ColorMatch {
  const raw = (listing ?? "").trim();
  if (!raw || presets.length === 0) return { preset: null, matchedBy: "none" };

  const needle = normalize(raw);
  if (!needle) return { preset: null, matchedBy: "none" };

  const haystack = presets.map((p) => ({ raw: p, norm: normalize(p) }));

  for (const p of haystack) {
    if (p.norm === needle) return { preset: p.raw, matchedBy: "exact" };
  }

  // Prefer the LONGEST preset that appears inside the listing. That
  // picks "dark gray" over "gray" when the listing says "Dark Gray
  // Metallic".
  const bySpecificity = [...haystack].sort((a, b) => b.norm.length - a.norm.length);
  for (const p of bySpecificity) {
    if (p.norm.length < 3) continue;
    if (needle.includes(p.norm)) return { preset: p.raw, matchedBy: "preset_in_listing" };
  }

  // Listing word appears inside a preset name (rare: e.g. listing
  // "red" matching preset "red").
  for (const p of bySpecificity) {
    if (p.norm.length < 3) continue;
    if (p.norm.includes(needle)) return { preset: p.raw, matchedBy: "listing_in_preset" };
  }

  return { preset: null, matchedBy: "none" };
}
