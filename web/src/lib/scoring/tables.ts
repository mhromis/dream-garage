// Categorical lookups (game-design 3.3) and small spec-fact helpers
// (3.4). Pure. Enum values here MUST match the catalog's stored shape:
// engine_configuration is layout only (inline/v/flat/rotary/w/none/
// unknown); cylinders is a separate integer column.

export type EngineLayout = "inline" | "v" | "flat" | "rotary" | "w" | "none" | "unknown";
export type Aspiration = "na" | "turbo" | "supercharged" | "twincharged" | "none" | "unknown";
export type Body = "coupe" | "convertible" | "sedan" | "hatchback" | "wagon"
                 | "suv" | "truck" | "van" | "minivan" | "unknown";

// Color family lookup for the Quiet attribute's color leg. Keys are
// lower-case family names. A prompt can flip or replace this.
export const DEFAULT_COLOR_FAMILY_TABLE: Record<string, number> = {
  gray: 100, grey: 100, silver: 100, white: 100, black: 100,
  blue: 60, green: 60, brown: 60, beige: 60,
  red: 20, yellow: 20, orange: 20, purple: 20,
};

// Raw listing color -> family. Small, extendable table. Anything not
// matched returns null, which the caller treats as "color unknown".
const RAW_TO_FAMILY: Array<[RegExp, string]> = [
  [/(gun ?metal|charcoal|graphite|anthracite|slate|gray|grey)/i, "gray"],
  [/(silver|platinum|chrome)/i, "silver"],
  [/(pearl|snow|ivory|white)/i, "white"],
  [/(onyx|jet|carbon|black)/i, "black"],
  [/(sapphire|midnight|navy|cobalt|blue)/i, "blue"],
  [/(emerald|sage|forest|olive|green)/i, "green"],
  [/(bronze|coffee|chestnut|mocha|brown)/i, "brown"],
  [/(sand|cream|champagne|tan|beige)/i, "beige"],
  [/(crimson|cherry|burgundy|maroon|red)/i, "red"],
  [/(gold|amber|canary|yellow)/i, "yellow"],
  [/(copper|rust|tangerine|orange)/i, "orange"],
  [/(violet|plum|magenta|purple)/i, "purple"],
];

export function toColorFamily(raw: string | null | undefined): string | null {
  if (!raw) return null;
  for (const [re, fam] of RAW_TO_FAMILY) {
    if (re.test(raw)) return fam;
  }
  return null;
}

export function colorFamilyScore(raw: string | null | undefined,
                                 table: Record<string, number> = DEFAULT_COLOR_FAMILY_TABLE): number | null {
  const fam = toColorFamily(raw);
  if (!fam) return null;
  const score = table[fam];
  return typeof score === "number" ? score : null;
}

// manual_offered: true iff ANY code starts with the letter M followed
// by a digit (M5, M6, M7). Never SA* (semi-auto planetary), AM*
// (automated manual / DCT / PDK / DSG), A* (torque-converter auto),
// AV (CVT).
//
// Null or empty input -> null (UNKNOWN), per D51's "no" vs "unknown"
// rule: an absent transmissions list means we don't know what the
// variant offered, not that no manual was offered. A non-empty list
// with no M code is a known "no" (false).
export function manualOffered(codes: readonly string[] | null | undefined): boolean | null {
  if (!codes || codes.length === 0) return null;
  return codes.some((c) => /^M\d/.test(c));
}

// naturally_aspirated: 'na' -> true; 'turbo' | 'supercharged' -> false;
// 'none' -> false (pure electric never counts as NA); 'unknown' -> null.
export function naturallyAspirated(a: Aspiration | null | undefined): boolean | null {
  if (a == null || a === "unknown") return null;
  if (a === "na") return true;
  return false;
}

// special_engine (3.4): rotary; flat-6; V10; V12; W12. Nothing else.
// Flat-4 is excluded on purpose (every Subaru). Returns null when
// layout is 'unknown' AND cylinders is also unknown -- the caller
// then treats the tag as "unknown" (D54).
export function isSpecialEngine(layout: EngineLayout | null | undefined,
                                cylinders: number | null | undefined): boolean | null {
  if (layout == null || layout === "unknown") {
    if (cylinders == null) return null;
    // Cylinders alone cannot identify a rotary/V/W/flat; count as unknown.
    return null;
  }
  if (layout === "rotary") return true;
  if (layout === "none") return false; // pure electric has no engine
  if (cylinders == null) return null;  // layout known, cylinder count unknown
  if (layout === "flat" && cylinders === 6) return true;
  if (layout === "v"    && cylinders === 10) return true;
  if (layout === "v"    && cylinders === 12) return true;
  if (layout === "w"    && cylinders === 12) return true;
  return false;
}

// Passenger-car body gate for spec-fact tags (3.4).
export function isPassengerBody(body: Body | null | undefined): boolean {
  return body === "coupe" || body === "convertible" || body === "sedan"
      || body === "hatchback" || body === "wagon";
}
