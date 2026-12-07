// Illustrated body-style silhouettes (D41). Eight shapes sized to a
// 400x140 viewBox so a card's 170px image panel renders them at the
// same proportions as the design mock. Flat fills, no stroke; the
// card panel supplies the contrast and the diagonal livery stripes
// sit behind. Unknown body types fall back to the sedan shape.

const BODY_KEYS = ["coupe", "roadster", "sedan", "suv", "truck", "wagon", "hatchback", "van"] as const;
export type BodyKey = (typeof BODY_KEYS)[number];

export const BODY_KEY_LIST: readonly BodyKey[] = BODY_KEYS;

// Each path stops at y=110 (body bottom). Wheels and hubs render
// separately so the card's foreground color drives them.
const SHAPES: Record<BodyKey, string> = {
  coupe:
    "M20 110 L40 82 Q60 72 112 68 L152 42 Q172 30 222 30 L270 32 Q302 36 322 62 L372 70 Q394 76 394 96 L394 110 Z",
  roadster:
    "M20 110 L34 88 Q56 78 122 74 L182 68 L206 52 L222 52 L238 68 L330 70 Q384 74 392 92 L392 110 Z",
  sedan:
    "M20 110 L42 86 Q64 76 108 72 L150 40 Q190 30 250 32 L300 72 Q340 76 374 80 Q394 86 394 100 L394 110 Z",
  suv:
    "M20 110 L28 58 Q40 40 86 36 L256 34 Q310 38 326 60 L372 66 Q394 72 394 94 L394 110 Z",
  truck:
    "M20 110 L32 72 Q50 58 92 54 L210 54 L222 82 L388 86 Q394 90 394 100 L394 110 Z",
  wagon:
    "M20 110 L40 84 Q64 72 106 66 L160 36 Q210 28 320 32 Q362 36 378 76 Q394 84 394 100 L394 110 Z",
  hatchback:
    "M20 110 L42 86 Q64 76 108 70 L156 38 Q196 28 244 32 Q290 40 348 86 Q394 90 394 100 L394 110 Z",
  van:
    "M20 110 L26 50 Q34 36 72 32 L332 34 Q364 40 378 62 Q394 72 394 96 L394 110 Z",
};

// Normalize an NHTSA BodyClass string (or any free text) to a BodyKey.
// Order matters: match the most specific shape first. Falls back to
// "sedan" so an unknown decode still draws a recognizable car.
export function normalizeBodyKey(bodyStyle: string | null | undefined): BodyKey {
  const s = (bodyStyle ?? "").toLowerCase();
  if (!s) return "sedan";
  if (/convertible|roadster|spyder|spider|cabriolet|targa/.test(s)) return "roadster";
  if (/pickup|crew\s*cab|extended\s*cab|regular\s*cab|truck/.test(s)) return "truck";
  if (/suv|sport\s*utility|multi.?purpose|mpv|crossover|cuv/.test(s)) return "suv";
  if (/van|minivan|cargo\s*van/.test(s)) return "van";
  if (/wagon|estate|shooting\s*brake/.test(s)) return "wagon";
  if (/hatchback|liftback|notchback|fastback|hatch/.test(s)) return "hatchback";
  if (/coupe|coupé/.test(s)) return "coupe";
  if (/sedan|saloon/.test(s)) return "sedan";
  return "sedan";
}

// Listing-color fallback palette, used by the "tint" treatment.
const COLORS: Record<string, string> = {
  black: "#111827",
  white: "#e5e7eb",
  silver: "#c0c4cc",
  gray: "#9ca3af",
  grey: "#9ca3af",
  red: "#dc2626",
  blue: "#2563eb",
  "dark blue": "#1e3a8a",
  "light blue": "#60a5fa",
  green: "#16a34a",
  yellow: "#eab308",
  orange: "#ea580c",
  brown: "#78350f",
  tan: "#d6b48a",
  beige: "#e8d9b5",
  gold: "#d4af37",
  purple: "#7c3aed",
  "championship white": "#f5f5f5",
};
const DEFAULT_TINT = "#d1d5db";

export function colorFor(color: string | null | undefined): string {
  const s = (color ?? "").trim().toLowerCase();
  if (!s) return DEFAULT_TINT;
  if (COLORS[s]) return COLORS[s];
  for (const key of Object.keys(COLORS)) {
    if (s.includes(key)) return COLORS[key];
  }
  return DEFAULT_TINT;
}

// Low-level: assemble one body + wheels + hubs into an SVG string.
export function svgSilhouetteMarkup(
  key: BodyKey,
  bodyFill: string,
  hubFill: string,
  bgFill: string | null = null,
): string {
  const shape = SHAPES[key];
  const bg = bgFill ? `<rect width="400" height="140" fill="${bgFill}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="140" viewBox="0 0 400 140" preserveAspectRatio="xMidYMid meet" aria-label="${key} silhouette">` +
    bg +
    `<path d="${shape}" fill="${bodyFill}"/>` +
    `<circle cx="100" cy="112" r="23" fill="${bodyFill}"/>` +
    `<circle cx="312" cy="112" r="23" fill="${bodyFill}"/>` +
    `<circle cx="100" cy="112" r="10" fill="${hubFill}"/>` +
    `<circle cx="312" cy="112" r="10" fill="${hubFill}"/>` +
    `</svg>`
  );
}

export interface SilhouetteOpts {
  body: string | null | undefined;
  color: string | null | undefined;
}

// Listing-color tint on a soft panel — the pre-design look. Still used
// by code paths that want a single img src, e.g. the legacy CarImage
// fallback before the design-pass Card lands.
export function svgSilhouetteFor({ body, color }: SilhouetteOpts): string {
  const key = normalizeBodyKey(body);
  return svgSilhouetteMarkup(key, colorFor(color), "#374151", "#f3f4f6");
}

export function svgSilhouetteDataUri(opts: SilhouetteOpts): string {
  const svg = svgSilhouetteFor(opts);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
