// M1 + M2 extraction. Pulls VIN/price/miles/color/title from:
//   - the URL itself (M1)
//   - JSON-LD <script type="application/ld+json"> blocks
//   - the __NEXT_DATA__ script
//   - OpenGraph <meta property="og:*"> tags
// Precedence (strongest first): JSON-LD, __NEXT_DATA__, OpenGraph.
// Labeled fields (vehicleIdentificationNumber, vin) are kept even if the
// check digit fails; free-text/URL VINs must pass the check digit.

import {
  cleanLabeledVin,
  findVinsInString,
  isVinFormat,
  validateVinCheckDigit,
} from "./vin";
import type { ExtractedListing, VinCandidate } from "./types";

const JSONLD_RE = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
const NEXTDATA_RE = /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i;
const META_RE = /<meta\b[^>]*>/gi;
const ATTR_RE = /\b(property|name|content)\s*=\s*["']([^"']*)["']/gi;

// --- URL (M1) ------------------------------------------------------------

export function extractFromUrl(url: string): VinCandidate[] {
  const u = (() => { try { return new URL(url); } catch { return null; } })();
  if (!u) return [];
  const haystack = u.pathname + " " + decodeURIComponent(u.search || "");
  const scan = findVinsInString(haystack);
  const out: VinCandidate[] = [];
  for (const v of scan.valid) out.push({ vin: v, source: "url", valid: true, labeled: false });
  // URL VINs that fail check-digit are discarded per spec.
  return out;
}

// --- OpenGraph -----------------------------------------------------------

function parseOpenGraph(html: string): Record<string, string> {
  const og: Record<string, string> = {};
  const metas = html.match(META_RE) ?? [];
  for (const tag of metas) {
    let prop = "", name = "", content = "";
    ATTR_RE.lastIndex = 0;
    let m;
    while ((m = ATTR_RE.exec(tag))) {
      if (m[1] === "property") prop = m[2];
      else if (m[1] === "name") name = m[2];
      else if (m[1] === "content") content = m[2];
    }
    const key = prop || name;
    if (!key || !content) continue;
    if (key.startsWith("og:") || key.startsWith("product:") || key === "twitter:title") {
      og[key] = decodeHtmlEntities(content);
    }
  }
  return og;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

// --- JSON-LD -------------------------------------------------------------

interface LdCandidate {
  vin: string;
  vinValid: boolean;
  price: string;
  priceRaw: string;
  miles: string;
  color: string;
  title: string;
  isMainEntity: boolean;
}

function matchesVehicleType(t: unknown): boolean {
  if (!t) return false;
  const arr = Array.isArray(t) ? t : [t];
  return arr.some((x) => typeof x === "string" && /^(Vehicle|Car|Motorcycle|Product)$/i.test(x));
}

function priceFromAny(x: unknown): { price: string; priceRaw: string } {
  if (x == null) return { price: "", priceRaw: "" };
  if (typeof x === "number") return { price: String(x), priceRaw: String(x) };
  if (typeof x === "string") {
    const raw = x;
    const digits = x.replace(/[^0-9.]/g, "");
    return { price: digits, priceRaw: raw };
  }
  if (typeof x === "object") {
    const obj = x as Record<string, unknown>;
    const p = obj.price ?? obj.lowPrice;
    return priceFromAny(p);
  }
  return { price: "", priceRaw: "" };
}

function milesFromAny(x: unknown): string {
  if (x == null) return "";
  if (typeof x === "number") return String(x);
  if (typeof x === "string") return x.replace(/[^0-9.]/g, "");
  if (typeof x === "object") {
    const obj = x as Record<string, unknown>;
    const v = obj.value;
    if (typeof v === "number") return String(v);
    if (typeof v === "string") return v.replace(/[^0-9.]/g, "");
  }
  return "";
}

function stringOr(x: unknown, fallback = ""): string {
  return typeof x === "string" ? x : fallback;
}

function walkLd(node: unknown, out: LdCandidate[], mainEntityId: string | null): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const n of node) walkLd(n, out, mainEntityId);
    return;
  }
  if (typeof node !== "object") return;
  const obj = node as Record<string, unknown>;

  if (matchesVehicleType(obj["@type"])) {
    const vinRaw = cleanLabeledVin(obj.vehicleIdentificationNumber ?? obj.vin);
    const { price, priceRaw } = priceFromAny(obj.offers ?? obj.price);
    const miles = milesFromAny(obj.mileageFromOdometer);
    const colorRaw = obj.color ?? obj.vehicleInteriorColor ?? obj.exteriorColor;
    const title = stringOr(obj.name);
    const id = stringOr(obj["@id"]);
    out.push({
      vin: vinRaw,
      vinValid: vinRaw ? validateVinCheckDigit(vinRaw) : false,
      price,
      priceRaw,
      miles,
      color: typeof colorRaw === "string" ? colorRaw : "",
      title,
      isMainEntity: mainEntityId !== null && id === mainEntityId,
    });
  }

  // Recurse into child objects/arrays.
  for (const [k, v] of Object.entries(obj)) {
    if (k === "@type") continue;
    walkLd(v, out, mainEntityId);
  }
}

function parseJsonLd(html: string): LdCandidate[] {
  const parsed: unknown[] = [];
  const matches = [...html.matchAll(JSONLD_RE)];
  for (const m of matches) {
    const text = m[1].trim();
    if (!text) continue;
    try { parsed.push(JSON.parse(text)); } catch { continue; }
  }
  // mainEntity id can live in any of the scripts, so look across them all first.
  let mainEntityId: string | null = null;
  for (const d of parsed) {
    mainEntityId = findMainEntityId(d);
    if (mainEntityId) break;
  }
  const out: LdCandidate[] = [];
  for (const d of parsed) walkLd(d, out, mainEntityId);
  return out;
}

function findMainEntityId(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const q: unknown[] = [data];
  while (q.length) {
    const node = q.shift();
    if (!node || typeof node !== "object") continue;
    const obj = node as Record<string, unknown>;
    const me = obj.mainEntity;
    if (me && typeof me === "object") {
      const id = (me as Record<string, unknown>)["@id"];
      if (typeof id === "string") return id;
    }
    for (const v of Object.values(obj)) {
      if (v && typeof v === "object") q.push(v);
    }
  }
  return null;
}

// --- __NEXT_DATA__ -------------------------------------------------------

interface NextDataFind {
  vin: string;
  price: string;
  priceRaw: string;
  miles: string;
  color: string;
  title: string;
}

function parseNextData(html: string): NextDataFind {
  const empty: NextDataFind = { vin: "", price: "", priceRaw: "", miles: "", color: "", title: "" };
  const m = html.match(NEXTDATA_RE);
  if (!m) return empty;
  let data: unknown;
  try { data = JSON.parse(m[1]); } catch { return empty; }
  const found: NextDataFind = { ...empty };
  const q: unknown[] = [data];
  while (q.length) {
    const node = q.shift();
    if (!node || typeof node !== "object") continue;
    const obj = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      const kl = k.toLowerCase();
      if (!found.vin && (kl === "vin" || kl === "vehicleidentificationnumber") && typeof v === "string") {
        found.vin = cleanLabeledVin(v);
      }
      if (!found.price && (kl === "price" || kl === "listprice" || kl === "askingprice")) {
        const p = priceFromAny(v);
        if (p.price) { found.price = p.price; found.priceRaw = p.priceRaw; }
      }
      if (!found.miles && (kl === "mileage" || kl === "miles" || kl === "odometer")) {
        found.miles = milesFromAny(v);
      }
      if (!found.color && (kl === "exteriorcolor" || kl === "color")) {
        if (typeof v === "string") found.color = v;
      }
      if (!found.title && (kl === "title" || kl === "listingtitle")) {
        if (typeof v === "string") found.title = v;
      }
      if (v && typeof v === "object") q.push(v);
    }
  }
  return found;
}

// --- Labeled-key sweep over the whole HTML ------------------------------
// Catches sites that embed the listing as inline JSON outside JSON-LD
// and __NEXT_DATA__ (e.g. CarMax). The regexes require the label to sit
// immediately before the value, so random alnum runs in base64 blobs or
// challenge tokens do not match. 17-character runs may technically still
// collide with a key that happens to be literally named "vin", but that
// is far more constrained than any-17-chars-anywhere.

const LABELED_VIN_RES = [
  /"vehicleIdentificationNumber"\s*:\s*"([A-HJ-NPR-Z0-9]{17})"/gi,
  /"vin"\s*:\s*"([A-HJ-NPR-Z0-9]{17})"/gi,
];

function findLabeledVins(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const re of LABELED_VIN_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(html))) {
      const v = m[1].toUpperCase();
      if (seen.has(v)) continue;
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

interface LabeledScalars {
  price: string;
  priceRaw: string;
  miles: string;
  color: string;
  title: string;
}

const LABELED_PRICE_RE = /"(?:price|listPrice|askingPrice|salePrice)"\s*:\s*(?:"([^"]+)"|(\d+(?:\.\d+)?))/i;
const LABELED_MILES_RE = /"(?:mileage|miles|odometer)"\s*:\s*(?:"([^"]+)"|(\d+(?:\.\d+)?))/i;
const LABELED_COLOR_RE = /"(?:exteriorColor|color)"\s*:\s*"([^"]+)"/i;
const LABELED_TITLE_RE = /"(?:listingTitle|title|name)"\s*:\s*"([^"]+)"/i;

function findLabeledScalars(html: string): LabeledScalars {
  const out: LabeledScalars = { price: "", priceRaw: "", miles: "", color: "", title: "" };
  const pm = html.match(LABELED_PRICE_RE);
  if (pm) {
    const raw = pm[1] ?? pm[2] ?? "";
    out.priceRaw = raw;
    out.price = raw.replace(/[^0-9.]/g, "");
  }
  const mm = html.match(LABELED_MILES_RE);
  if (mm) {
    const raw = mm[1] ?? mm[2] ?? "";
    out.miles = raw.replace(/[^0-9.]/g, "");
  }
  const cm = html.match(LABELED_COLOR_RE);
  if (cm) out.color = cm[1];
  const tm = html.match(LABELED_TITLE_RE);
  if (tm) out.title = tm[1];
  return out;
}

// --- Main entry ----------------------------------------------------------

export function extractFromHtml(url: string, html: string): ExtractedListing {
  const candidates: VinCandidate[] = [];

  // M1 URL candidates first.
  for (const c of extractFromUrl(url)) candidates.push(c);

  // JSON-LD.
  const lds = parseJsonLd(html);
  for (const ld of lds) {
    if (ld.vin) {
      candidates.push({ vin: ld.vin, source: "jsonld", valid: ld.vinValid, labeled: true });
    }
  }

  // __NEXT_DATA__.
  const hasNextData = NEXTDATA_RE.test(html);
  const nd = parseNextData(html);
  if (nd.vin) {
    candidates.push({
      vin: nd.vin,
      source: "nextdata",
      valid: isVinFormat(nd.vin) && validateVinCheckDigit(nd.vin),
      labeled: true,
    });
  }

  // OpenGraph (listings sometimes put the VIN in og:url or product:retailer_item_id).
  const og = parseOpenGraph(html);
  const ogUrlVins = og["og:url"] ? findVinsInString(og["og:url"]).valid : [];
  for (const v of ogUrlVins) {
    candidates.push({ vin: v, source: "opengraph", valid: true, labeled: false });
  }

  // Labeled JSON keys anywhere in the HTML. Sites often serve the listing
  // as an inline JSON blob that isn't a JSON-LD script and isn't
  // __NEXT_DATA__ (e.g. CarMax's inline data layer). This is still a
  // labeled match (the key name is adjacent), not a free-text scan, so
  // the DataDome / Cloudflare challenge bodies will not produce hits.
  for (const v of findLabeledVins(html)) {
    candidates.push({
      vin: v,
      source: "nextdata",
      valid: isVinFormat(v) && validateVinCheckDigit(v),
      labeled: true,
    });
  }

  // Note: free-text VIN scanning across the whole page is intentionally
  // not performed. Random 17-character alnum runs in base64 blobs or
  // anti-bot challenge tokens can accidentally pass the ISO-3779 check,
  // producing false positives on blocked pages. VINs are accepted only
  // from the URL or from labeled fields.

  // Dedupe by VIN, preferring stronger source (jsonld > nextdata > url > opengraph).
  const RANK: Record<VinCandidate["source"], number> = {
    jsonld: 5, nextdata: 4, url: 3, opengraph: 2, text: 1,
  };
  const byVin = new Map<string, VinCandidate>();
  for (const c of candidates) {
    const prev = byVin.get(c.vin);
    if (!prev || RANK[c.source] > RANK[prev.source]) byVin.set(c.vin, c);
  }
  const dedup = [...byVin.values()];

  // Choose: prefer JSON-LD main-entity candidate, then any validated JSON-LD,
  // then any validated candidate, then any labeled candidate.
  const mainLd = lds.find((l) => l.isMainEntity && l.vin);
  let chosen: VinCandidate | undefined;
  if (mainLd) chosen = dedup.find((c) => c.vin === mainLd.vin);
  if (!chosen) chosen = dedup.find((c) => c.source === "jsonld" && c.valid);
  if (!chosen) chosen = dedup.find((c) => c.valid);
  if (!chosen) chosen = dedup.find((c) => c.labeled);

  const validCandidates = dedup.filter((c) => c.valid);
  const ambiguous = validCandidates.length > 1;

  // Pick price/miles/color/title: prefer main-entity LD, then any LD,
  // then __NEXT_DATA__, then labeled-key sweep, then og.
  const primaryLd = mainLd ?? lds.find((l) => l.price || l.miles) ?? lds[0];
  const lsc = findLabeledScalars(html);
  const price = primaryLd?.price || nd.price || lsc.price || "";
  const priceRaw = primaryLd?.priceRaw || nd.priceRaw || lsc.priceRaw || "";
  const miles = primaryLd?.miles || nd.miles || lsc.miles || "";
  const color = primaryLd?.color || nd.color || lsc.color || "";
  const title = primaryLd?.title || nd.title || lsc.title || og["og:title"] || og["twitter:title"] || "";

  return {
    vin: chosen?.vin ?? "",
    vinCandidates: dedup,
    vinAmbiguous: ambiguous,
    vinValidated: chosen?.valid ?? false,
    price, priceRaw, miles, color, title,
    sources: {
      jsonld: lds.length > 0,
      opengraph: Object.keys(og).length > 0,
      nextdata: hasNextData,
    },
  };
}
