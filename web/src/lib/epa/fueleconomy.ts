// EPA Fuel Economy. Free, no key. Returns XML by default; asking for
// JSON via the Accept header works for most endpoints but not all, so
// we ask for JSON and fall back to a small XML parser when the response
// is XML. Cached 7 days.
//
// Matching strategy: /menu/options returns many trims per (year, make,
// model). We score each option against vPIC's decoded displacement,
// cylinders, transmission style and drive type, and pick the best
// scorer. If the best match score is thin or ties, we still return the
// top pick but mark the field uncertain so the card shows a soft
// badge.

import "server-only";
import { cachedJson, TTL_7D_SEC } from "../http/cachedFetch";

const BASE = "https://www.fueleconomy.gov/ws/rest";

export interface FeOption {
  text: string;
  value: string;
}

export interface FeVehicle {
  id: string;
  city08: number | null;
  highway08: number | null;
  comb08: number | null;
  displ: number | null;
  cylinders: number | null;
  trany: string;
  drive: string;
  // Raw text fields kept for debugging.
  make: string;
  model: string;
  year: number | null;
  rawText: string;     // option text, for display / debugging
}

// --- Tiny XML extractor (only what we need) ------------------------------

function tag(xml: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}>([\\s\\S]*?)<\\/${name}>`, "gi");
  let m;
  while ((m = re.exec(xml))) out.push(m[1].trim());
  return out;
}

function parseOptionsXml(xml: string): FeOption[] {
  const items = tag(xml, "menuItem");
  return items.map((block) => ({
    text: tag(block, "text")[0] ?? "",
    value: tag(block, "value")[0] ?? "",
  }));
}

function parseVehicleXml(xml: string, id: string): FeVehicle {
  const num = (s: string | undefined): number | null => {
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };
  return {
    id,
    city08: num(tag(xml, "city08")[0]),
    highway08: num(tag(xml, "highway08")[0]),
    comb08: num(tag(xml, "comb08")[0]),
    displ: num(tag(xml, "displ")[0]),
    cylinders: num(tag(xml, "cylinders")[0]),
    trany: tag(xml, "trany")[0] ?? "",
    drive: tag(xml, "drive")[0] ?? "",
    make: tag(xml, "make")[0] ?? "",
    model: tag(xml, "model")[0] ?? "",
    year: num(tag(xml, "year")[0]),
    rawText: "",
  };
}

// --- HTTP ----------------------------------------------------------------

export async function listOptions(year: number, make: string, model: string): Promise<FeOption[]> {
  const key = `${year}__${make}__${model}`.toUpperCase();
  return cachedJson<FeOption[]>({
    provider: "epa-options",
    key,
    ttlSec: TTL_7D_SEC,
    fetchFn: async () => {
      const url = `${BASE}/vehicle/menu/options?year=${year}&make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
      const resp = await fetch(url, { method: "GET", headers: { Accept: "application/xml" } });
      if (!resp.ok) throw new Error(`epa options http ${resp.status}`);
      const text = await resp.text();
      return parseOptionsXml(text);
    },
  });
}

// EPA sometimes files a vehicle under a model name that differs from
// vPIC's decoded model (e.g. "G70 AWD" / "G70 RWD" for G70,
// "FJ Cruiser 2WD" / "FJ Cruiser 4WD" for FJ Cruiser, "Cayman S" for
// Cayman). We fall back to this list when the decoded model yields no
// options.
export async function listModels(year: number, make: string): Promise<string[]> {
  const key = `${year}__${make}`.toUpperCase();
  return cachedJson<string[]>({
    provider: "epa-models",
    key,
    ttlSec: TTL_7D_SEC,
    fetchFn: async () => {
      const url = `${BASE}/vehicle/menu/model?year=${year}&make=${encodeURIComponent(make)}`;
      const resp = await fetch(url, { method: "GET", headers: { Accept: "application/xml" } });
      if (!resp.ok) throw new Error(`epa models http ${resp.status}`);
      const text = await resp.text();
      return parseOptionsXml(text).map((o) => o.value || o.text).filter(Boolean);
    },
  });
}

export async function getVehicle(id: string): Promise<FeVehicle> {
  return cachedJson<FeVehicle>({
    provider: "epa-vehicle",
    key: id,
    ttlSec: TTL_7D_SEC,
    fetchFn: async () => {
      const url = `${BASE}/vehicle/${encodeURIComponent(id)}`;
      const resp = await fetch(url, { method: "GET", headers: { Accept: "application/xml" } });
      if (!resp.ok) throw new Error(`epa vehicle http ${resp.status}`);
      const text = await resp.text();
      return parseVehicleXml(text, id);
    },
  });
}

// --- Matching ------------------------------------------------------------

export interface EpaHints {
  displacementL: number | null;
  cylinders: number | null;
  transmission: string;       // e.g. "Manual 6-Speed"
  drivetrain: string;         // e.g. "RWD"
}

const TRANSMISSION_WORDS = {
  manual: /manual/i,
  auto: /auto|automatic|cvt|dct|dual.?clutch/i,
};

// AWD is checked first so compound EPA strings like "2-Wheel Drive,
// Part-time 4-Wheel Drive" classify as 4WD-capable, not RWD-only.
const DRIVE_WORDS = {
  awd: /AWD|All[-\s]?Wheel|4[-\s]?Wheel|4WD|4x4|Part.?time/i,
  fwd: /FWD|Front[-\s]?Wheel/i,
  rwd: /RWD|Rear[-\s]?Wheel|2[-\s]?Wheel|2WD/i,
};

function transmissionKind(s: string): "manual" | "auto" | "" {
  if (TRANSMISSION_WORDS.manual.test(s)) return "manual";
  if (TRANSMISSION_WORDS.auto.test(s)) return "auto";
  return "";
}

function driveKind(s: string): "awd" | "fwd" | "rwd" | "" {
  if (DRIVE_WORDS.awd.test(s)) return "awd";
  if (DRIVE_WORDS.fwd.test(s)) return "fwd";
  if (DRIVE_WORDS.rwd.test(s)) return "rwd";
  return "";
}

export interface ScoredOption {
  option: FeOption;
  vehicle: FeVehicle;
  score: number;
  reasons: string[];
}

export function scoreOption(opt: FeOption, v: FeVehicle, hints: EpaHints): ScoredOption {
  let score = 0;
  const reasons: string[] = [];

  if (hints.displacementL != null && v.displ != null) {
    const diff = Math.abs(v.displ - hints.displacementL);
    if (diff < 0.05) { score += 4; reasons.push("displ-exact"); }
    else if (diff < 0.15) { score += 3; reasons.push("displ-close"); }
    else if (diff < 0.3) { score += 1; reasons.push("displ-near"); }
  }
  if (hints.cylinders != null && v.cylinders != null && hints.cylinders === v.cylinders) {
    score += 3; reasons.push("cyl-match");
  }
  const tHint = transmissionKind(hints.transmission);
  const tOpt = transmissionKind(v.trany);
  if (tHint && tOpt && tHint === tOpt) { score += 2; reasons.push("trans-kind-match"); }
  const dHint = driveKind(hints.drivetrain);
  const dOpt = driveKind(v.drive);
  if (dHint && dOpt && dHint === dOpt) { score += 2; reasons.push("drive-match"); }

  return { option: opt, vehicle: v, score, reasons };
}

export interface EpaMatch {
  best: FeVehicle | null;
  optionCount: number;
  bestScore: number;
  uncertain: boolean;    // low score or a tie at the top
  attempted: number;     // how many options we actually fetched (capped)
  reasons: string[];
  modelUsed: string;     // which EPA model name produced the options
  modelsTried: string[]; // every EPA model name we probed for options
}

const OPTION_PROBE_CAP = 12;
const MODEL_VARIANT_CAP = 8;
const MIN_CONFIDENT_SCORE = 4;

function tokenize(s: string): string[] {
  // Split on any non-alphanumeric so "F-150" -> ["f","150"] and
  // "F150" -> ["f150"]; "fj-cruiser" -> ["fj","cruiser"]; "3 Series"
  // -> ["3","series"]. Hyphens, slashes, parens all become separators.
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter(Boolean);
}

// Find EPA model names that likely represent the same vehicle as the
// vPIC-decoded model.
//
// Priority: trim matches win. If any candidate matches the trim, return
// only those (further filtered by drivetrain, below). Fall back to
// family matches only when no trim match exists. This prevents a
// family-only match like "F150 2WD BASE PAYLOAD LT TIRE" from being
// returned alongside "F150 RAPTOR 4WD" when the trim is "Raptor".
//
// A candidate matches:
//   - the family when its tokens are a superset of the family's tokens
//     (classic variant-of-family case: "G70 AWD", "FJ Cruiser 4WD"), OR
//     its tokens include the hyphen-glued family token ("F-150" ->
//     "f150", lets "F150 RAPTOR 4WD" match via "f150").
//   - the trim when its tokens are a superset of the trim's tokens.
//
// Drivetrain filter: if a drivetrain hint is given, drop candidates
// whose name contradicts it (an awd/4wd car rejects "2WD"/"RWD"/"FWD"
// candidates, etc.). Unknown drivetrain filters nothing.
function drivetrainKindFromHint(s: string | null | undefined): "awd" | "rwd" | "fwd" | "" {
  if (!s) return "";
  const t = s.trim().toLowerCase();
  if (!t) return "";
  if (/\b(awd|4wd|4x4|4\s*wheel|all\s*wheel|part.?time)\b/.test(t)) return "awd";
  if (/\b(fwd|front|front.?wheel)\b/.test(t)) return "fwd";
  if (/\b(rwd|rear|rear.?wheel|2wd|2\s*wheel)\b/.test(t)) return "rwd";
  return "";
}

function candidateContradictsDrivetrain(words: string[], hint: "awd"|"rwd"|"fwd"|""): boolean {
  if (!hint) return false;
  const has = (t: string) => words.includes(t);
  const is2wd = has("2wd") || has("rwd") || has("fwd") || has("rear") || has("front");
  const is4wd = has("4wd") || has("4x4") || has("awd") || has("all");
  if (hint === "awd") return is2wd && !is4wd;
  if (hint === "rwd") return is4wd || has("fwd") || has("front");
  if (hint === "fwd") return is4wd || has("rwd") || has("rear");
  return false;
}

// D57 follow-up: trim tokens that are too generic to drive a candidate
// pool on their own when the family pool is empty. BMW "3 Series" ->
// "328i" and Mercedes "C-Class" -> "C300" still fire the fallback; a
// Porsche "Cayman" with trim "S" does NOT, so Boxster S / Carrera S /
// Cayenne S stay out. Digit-bearing tokens that are engine/transmission
// designations rather than trims (v8, w12, 4matic, 4motion, 2wd, 4x2)
// live on this list too.
const GENERIC_TRIM_STOPLIST = new Set<string>([
  "s", "r", "gt", "gts", "base", "sport", "touring", "premium", "limited",
  "signature", "lx", "ex", "se", "sel", "le", "xle", "trd",
  "awd", "4wd", "rwd", "fwd", "4x4", "2wd", "4x2",
  "v6", "v8", "v10", "v12", "w12",
  "4matic", "4motion",
]);

// A trim is "distinctive" enough to anchor a trim-only fallback when
// at least one token contains a digit AND at least one token is not in
// the stoplist. Follow-up noted but out of scope for this change:
// candidateContradictsDrivetrain does not know BMW's xi / ci / xDrive
// AWD markers, Mercedes's "4matic", or Audi's "quattro", so a sedan
// paste with an rwd hint cannot drop "328xi"/"328cxi"/"C300 4matic"
// at the name stage; the engine / transmission scorer in
// pickBestVehicle still has to pick. The seeded catalog will mostly
// replace this path.
export function isDistinctiveTrim(trimWords: string[]): boolean {
  if (trimWords.length === 0) return false;
  const anyDigit = trimWords.some((w) => /\d/.test(w));
  if (!anyDigit) return false;
  return trimWords.some((w) => !GENERIC_TRIM_STOPLIST.has(w));
}

export function pickModelVariants(
  decoded: string, candidates: string[], trim?: string | null, drivetrainHint?: string | null,
): string[] {
  const familyWords = tokenize(decoded);
  const familyGlued = decoded.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const trimWords = trim ? tokenize(trim) : [];
  if (familyWords.length === 0 && trimWords.length === 0) return [];
  const dHint = drivetrainKindFromHint(drivetrainHint);
  const decodedLower = decoded.trim().toLowerCase();

  // Step 1: build the family pool (drivetrain filter applied).
  const familyPool: { name: string; words: string[] }[] = [];
  for (const c of candidates) {
    const cNorm = c.trim().toLowerCase();
    if (!cNorm || cNorm === decodedLower) continue;
    const words = tokenize(c);
    if (words.length === 0) continue;
    if (candidateContradictsDrivetrain(words, dHint)) continue;
    const familyMatch = familyWords.length > 0 && (
      familyWords.every((w) => words.includes(w)) ||
      (familyGlued.length > 0 && words.includes(familyGlued))
    );
    if (familyMatch) familyPool.push({ name: c, words });
  }

  // Step 2: family pool non-empty. Narrow by trim inside the family.
  // Fall back to the whole family pool if trim narrowing finds nothing.
  if (familyPool.length > 0) {
    if (trimWords.length > 0) {
      const narrowed = familyPool.filter(({ words }) =>
        trimWords.every((w) => words.includes(w))
      );
      if (narrowed.length > 0) return narrowed.map((p) => p.name);
    }
    return familyPool.map((p) => p.name);
  }

  // Step 3: family pool is empty. A trim-only fallback is allowed ONLY
  // when the trim is distinctive -- avoids Boxster S / Carrera S for a
  // Porsche Cayman "S" paste, keeps BMW "328i" / Mercedes "C300" working.
  if (!isDistinctiveTrim(trimWords)) return [];
  const trimMatches: string[] = [];
  for (const c of candidates) {
    const cNorm = c.trim().toLowerCase();
    if (!cNorm || cNorm === decodedLower) continue;
    const words = tokenize(c);
    if (words.length === 0) continue;
    if (candidateContradictsDrivetrain(words, dHint)) continue;
    if (trimWords.every((w) => words.includes(w))) trimMatches.push(c);
  }
  return trimMatches;
}

async function gatherOptions(
  year: number, make: string, model: string, trim?: string | null, drivetrainHint?: string | null,
): Promise<{ options: FeOption[]; modelUsed: string; modelsTried: string[]; modelsUsed: string[] }> {
  const modelsTried: string[] = [model];
  const direct = await listOptions(year, make, model);
  if (direct.length > 0) {
    return { options: direct, modelUsed: model, modelsTried, modelsUsed: [model] };
  }

  // No direct hit. Pull EPA's model list for this year/make and try
  // name variants that still include every word of the decoded model,
  // or the trim (for EPA models filed by trim like "M340i" or
  // "F150 RAPTOR 4WD"). Trim matches take priority over family matches;
  // a known drivetrain drops candidates that contradict it.
  let variants: string[] = [];
  try {
    const list = await listModels(year, make);
    variants = pickModelVariants(model, list, trim ?? null, drivetrainHint ?? null).slice(0, MODEL_VARIANT_CAP);
  } catch {
    variants = [];
  }

  const merged: FeOption[] = [];
  const seenId = new Set<string>();
  const modelsUsed: string[] = [];
  for (const v of variants) {
    modelsTried.push(v);
    try {
      const opts = await listOptions(year, make, v);
      for (const o of opts) {
        if (!seenId.has(o.value)) {
          seenId.add(o.value);
          merged.push(o);
        }
      }
      if (opts.length > 0) modelsUsed.push(v);
    } catch {
      // ignore
    }
  }
  return { options: merged, modelUsed: modelsUsed[0] || model, modelsTried, modelsUsed };
}

// D43 transmission code families (EPA Test Car List conventions):
//   M*   = manual
//   A*   = automatic (torque converter)
//   AM*  = automated manual / dual-clutch (PDK, DSG, DCT, F1, Getrag)
//   SA*  = semi-auto with planetary / manu-matic (ZF 8HP in sport mode,
//          Ferrari 360 Modena F1 pre-Stradale: EPA tags these "(S{n})")
//   AV   = continuously variable (CVT)
//
// Normalize EPA fueleconomy.gov's trany strings into this shape.
// Observed strings:
//   "Manual 6-spd"           -> M6
//   "Manual(M7)"             -> M7
//   "Automatic 10-spd"       -> A10
//   "Automatic (S6)"         -> SA6   (semi-auto planetary)
//   "Automatic (S8)"         -> SA8   (ZF 8HP in the M340i / Supra)
//   "Automatic (AS8)"        -> SA8   (AS = automatic semi)
//   "Automatic (AM6)"        -> AM6   (automated manual: DCT / PDK / DSG)
//   "Automatic (AM-S7)"      -> AM7   (automated manual w/ sport)
//   "Automatic (AM7)"        -> AM7
//   "Automatic (AV-S6)"      -> AV    (CVT w/ sport fake gears)
//   "Automatic (variable gear ratios)" -> AV
export function normalizeTransmission(trany: string): string | null {
  if (!trany) return null;
  const t = trany.trim();
  // CVT: "variable", "CVT" or "AV" tokens anywhere.
  if (/variable|cvt|\bAV\b/i.test(t)) return "AV";
  // Automated manual family: AM{n} or AM-S{n}. Must be checked BEFORE
  // the generic S-pattern so "(AM-S7)" is captured as AM7 not SA7.
  const amMatch = /\(AM-?S?(\d+)\)|\bAM(\d+)\b/i.exec(t);
  if (amMatch) return `AM${amMatch[1] || amMatch[2]}`;
  if (/\(AM\)|automated\s+manual/i.test(t)) return "AM";
  // Semi-auto planetary: "(S{n})" or "(AS{n})" (not AM-S, handled above).
  const sMatch = /\((?:A?S)(\d+)\)/i.exec(t);
  if (sMatch) return `SA${sMatch[1]}`;
  // Manual: "Manual 6-spd" or "Manual(M6)".
  const mmatch = /^manual\b[^(]*?(\d+)/i.exec(t) || /\(M(\d+)\)/i.exec(t);
  if (mmatch) return `M${mmatch[1]}`;
  if (/^manual/i.test(t)) return "M";
  // Plain automatic: "Automatic 8-spd" or "(A8)".
  const amatch = /^auto(?:matic)?\s*(\d+)/i.exec(t) || /\(A(\d+)\)/i.exec(t);
  if (amatch) return `A${amatch[1]}`;
  if (/^auto/i.test(t)) return "A";
  return null;
}

// Narrow probed options to the ones that match engine hints (displ +
// cylinders) and return the distinct, D43-normalized transmission
// codes seen.
export interface TransmissionCollection {
  codes: string[];              // distinct D43-normalized codes
  probedTrany: string[];        // raw trany strings observed, for provenance
  modelUsed: string;
  modelsTried: string[];
  modelsUsed: string[];         // every EPA model name that actually contributed options
  source: "epa" | "none";
}

export function engineMatches(v: FeVehicle, hints: EpaHints): boolean {
  if (hints.displacementL != null && v.displ != null) {
    if (Math.abs(v.displ - hints.displacementL) > 0.15) return false;
  }
  if (hints.cylinders != null && v.cylinders != null) {
    if (v.cylinders !== hints.cylinders) return false;
  }
  return true;
}

export async function collectTransmissions(
  year: number, make: string, model: string, hints: EpaHints, trim?: string | null,
): Promise<TransmissionCollection> {
  const { options, modelUsed, modelsTried, modelsUsed } = await gatherOptions(
    year, make, model, trim, hints.drivetrain,
  );
  if (options.length === 0) {
    return { codes: [], probedTrany: [], modelUsed, modelsTried, modelsUsed, source: "none" };
  }
  const probes = options.slice(0, OPTION_PROBE_CAP);
  const rawTrany: string[] = [];
  for (const opt of probes) {
    try {
      const v = await getVehicle(opt.value);
      if (!engineMatches(v, hints)) continue;
      if (v.trany) rawTrany.push(v.trany);
    } catch {
      // ignore failed probes
    }
  }
  const codeSet = new Set<string>();
  for (const t of rawTrany) {
    const code = normalizeTransmission(t);
    if (code) codeSet.add(code);
  }
  const codes = [...codeSet].sort();
  return {
    codes, probedTrany: rawTrany,
    modelUsed, modelsTried, modelsUsed,
    source: codes.length > 0 ? "epa" : "none",
  };
}

export async function pickBestVehicle(
  year: number, make: string, model: string, hints: EpaHints,
): Promise<EpaMatch> {
  const { options, modelUsed, modelsTried } = await gatherOptions(year, make, model);
  if (options.length === 0) {
    return {
      best: null, optionCount: 0, bestScore: 0, uncertain: false,
      attempted: 0, reasons: [], modelUsed, modelsTried,
    };
  }
  if (options.length === 1) {
    const v = await getVehicle(options[0].value);
    v.rawText = options[0].text;
    return {
      best: v, optionCount: 1, bestScore: 0, uncertain: false,
      attempted: 1, reasons: ["only-option"], modelUsed, modelsTried,
    };
  }

  const probes = options.slice(0, OPTION_PROBE_CAP);
  const scored: ScoredOption[] = [];
  for (const opt of probes) {
    try {
      const v = await getVehicle(opt.value);
      v.rawText = opt.text;
      scored.push(scoreOption(opt, v, hints));
    } catch {
      // Skip failed probes.
    }
  }
  if (scored.length === 0) {
    return {
      best: null, optionCount: options.length, bestScore: 0, uncertain: true,
      attempted: 0, reasons: ["all-probes-failed"], modelUsed, modelsTried,
    };
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const second = scored[1];
  const tie = !!second && second.score === top.score;
  // Even a zero-score pick is returned (flagged uncertain) so the card
  // still shows EPA MPG with a soft badge rather than EPA UNMATCHED.
  const uncertain = top.score < MIN_CONFIDENT_SCORE || tie;
  return {
    best: top.vehicle,
    optionCount: options.length,
    bestScore: top.score,
    uncertain,
    attempted: scored.length,
    reasons: top.reasons,
    modelUsed,
    modelsTried,
  };
}
