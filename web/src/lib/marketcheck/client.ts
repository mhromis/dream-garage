// Marketcheck client. Server-only so the API key stays off the wire
// between server and client. The URL carries `api_key=` in the query
// string, so **never log full URLs here**: log only the endpoint
// path, VIN, and HTTP status. Fetch errors are reported by error
// class name, never by message or cause (they may echo the URL).

import "server-only";

const BASE = "https://api.marketcheck.com";
const UA = "DreamGarage/0.1 (personal project)";

const ENV_KEY = "MARKETCHECK_API_KEY";

export interface MarketcheckListing {
  vin?: string;
  price?: number | string;
  miles?: number | string;
  first_seen_at_date?: string;
  last_seen_at_date?: string;
  first_seen_at?: number;
  last_seen_at?: number;
  vdp_url?: string;
  source?: string;
  dealer?: { name?: string } | string;
  // Active search returns these by default; history only on fields=.
  exterior_color?: string;
  base_ext_color?: string;
}

function maskedLog(endpoint: string, vin: string, status: number | string, extra = ""): void {
  console.log(`[marketcheck] ${endpoint} vin=${vin} status=${status}${extra ? " " + extra : ""}`);
}

function errorClass(e: unknown): string {
  if (e instanceof Error) return e.constructor.name;
  return typeof e;
}

export function isEnabled(): boolean {
  const k = process.env[ENV_KEY];
  return !!k && k.trim().length > 0;
}

function apiKey(): string {
  const k = process.env[ENV_KEY];
  if (!k) throw new Error("marketcheck_disabled");
  return k;
}

function toIsoDate(listing: MarketcheckListing, dateField: "first_seen_at_date" | "last_seen_at_date", epochField: "first_seen_at" | "last_seen_at"): string | null {
  const d = listing[dateField];
  if (typeof d === "string" && d.trim()) {
    // May be "YYYY-MM-DD" or a full ISO timestamp; normalize to date.
    const s = d.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const t = Date.parse(s);
    if (Number.isFinite(t)) return new Date(t).toISOString().slice(0, 10);
    return s.slice(0, 10);
  }
  const e = listing[epochField];
  if (typeof e === "number" && Number.isFinite(e)) {
    // Marketcheck returns Unix seconds.
    return new Date(e * 1000).toISOString().slice(0, 10);
  }
  return null;
}

function toNumber(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export interface NormalizedListing {
  vin: string;
  price: number | null;
  miles: number | null;
  firstSeen: string | null;
  lastSeen: string | null;
  dealerName: string | null;
  listingUrl: string | null;
  sourceHost: string | null;
  exteriorColor: string | null;   // exterior_color, else base_ext_color
}

function nonEmpty(s: unknown): string | null {
  return typeof s === "string" && s.trim() !== "" ? s.trim() : null;
}

export function normalizeListing(l: MarketcheckListing, vin: string): NormalizedListing {
  const url = typeof l.vdp_url === "string" ? l.vdp_url : null;
  let sourceHost: string | null = null;
  if (url) {
    try { sourceHost = new URL(url).hostname; } catch { /* ignore */ }
  }
  if (!sourceHost && typeof l.source === "string") sourceHost = l.source.toLowerCase();
  const dealerName = typeof l.dealer === "object" && l.dealer ? (l.dealer.name ?? null)
    : typeof l.dealer === "string" ? l.dealer : null;
  return {
    vin: (typeof l.vin === "string" ? l.vin : vin).toUpperCase(),
    price: toNumber(l.price),
    miles: toNumber(l.miles),
    firstSeen: toIsoDate(l, "first_seen_at_date", "first_seen_at"),
    lastSeen: toIsoDate(l, "last_seen_at_date", "last_seen_at"),
    dealerName,
    listingUrl: url,
    sourceHost,
    exteriorColor: nonEmpty(l.exterior_color) ?? nonEmpty(l.base_ext_color),
  };
}

// Prefer the listing whose source host matches the pasted link's host,
// else the one with the most recent lastSeen.
export function pickBestListing(
  listings: NormalizedListing[],
  pageLinkHost: string | null,
): NormalizedListing | null {
  if (listings.length === 0) return null;
  if (pageLinkHost) {
    const host = pageLinkHost.toLowerCase();
    const match = listings.find((l) => (l.sourceHost ?? "").toLowerCase().includes(host)
      || host.includes((l.sourceHost ?? "").toLowerCase()));
    if (match) return match;
  }
  const sorted = [...listings].sort((a, b) => (b.lastSeen ?? "").localeCompare(a.lastSeen ?? ""));
  return sorted[0];
}

export interface PlannedRequest {
  endpoint: string;        // path only; the api_key is NOT in this string
  params: Record<string, string>;
}

export function planActive(vin: string): PlannedRequest {
  // `vins=` accepts an exact match list; `vin=` is the single-value
  // alias. Both return any similar-year/model listings when the free
  // tier can't satisfy the exact-match constraint, so callers must
  // filter the response to the requested VIN.
  return {
    endpoint: "/v2/search/car/active",
    params: { vins: vin, start: "0", rows: "10" },
  };
}

export function planHistory(vin: string): PlannedRequest {
  return {
    endpoint: `/v2/history/car/${encodeURIComponent(vin)}`,
    params: {},
  };
}

function buildUrl(plan: PlannedRequest, key: string): string {
  const u = new URL(BASE + plan.endpoint);
  for (const [k, v] of Object.entries(plan.params)) u.searchParams.set(k, v);
  u.searchParams.set("api_key", key);
  return u.toString();
}

export interface CallOutcome {
  ok: boolean;
  status: number;
  // When ok=true, `listings` is the normalized set (possibly empty).
  listings: NormalizedListing[];
  // Marketcheck signals a plan/radius restriction. Callers may fall
  // back to history in that case.
  planError?: boolean;
}

interface ActiveResponse {
  num_found?: number;
  listings?: MarketcheckListing[];
  error?: string;
  message?: string;
}

interface HistoryResponse {
  // v2/history/car/{vin} returns an array of per-listing records.
  // Each record has first_seen_at*/last_seen_at*/price/miles/vdp_url.
  listings?: MarketcheckListing[];
  error?: string;
  message?: string;
}

async function httpGet(plan: PlannedRequest, vin: string): Promise<{ status: number; body: unknown }> {
  const url = buildUrl(plan, apiKey());
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
  } catch (e) {
    // Never log the error message or cause: they can echo the URL
    // (which contains api_key=). Log the error class alone.
    maskedLog(plan.endpoint, vin, "fetch_error", `class=${errorClass(e)}`);
    throw new Error("marketcheck_fetch_failed");
  }
  let body: unknown = null;
  try { body = await resp.json(); } catch { body = null; }
  maskedLog(plan.endpoint, vin, resp.status);
  return { status: resp.status, body };
}

function looksLikePlanError(body: unknown, status: number): boolean {
  if (status === 403 || status === 402) return true;
  if (!body || typeof body !== "object") return false;
  const b = body as { error?: unknown; message?: unknown };
  const text = [b.error, b.message].filter((x): x is string => typeof x === "string").join(" ").toLowerCase();
  return /radius|plan|unauthorized|forbidden|not allowed|subscription/.test(text);
}

function filterToVin(listings: NormalizedListing[], vin: string): NormalizedListing[] {
  const v = vin.toUpperCase();
  return listings.filter((l) => l.vin.toUpperCase() === v);
}

export async function fetchActive(vin: string): Promise<CallOutcome> {
  const plan = planActive(vin);
  const { status, body } = await httpGet(plan, vin);
  if (status >= 400) {
    return { ok: false, status, listings: [], planError: looksLikePlanError(body, status) };
  }
  const r = (body ?? {}) as ActiveResponse;
  const raw = Array.isArray(r.listings) ? r.listings : [];
  // Defensive VIN filter: Marketcheck's `vins=` param occasionally
  // returns similar-model listings, so we only trust exact matches.
  const listings = filterToVin(raw.map((l) => normalizeListing(l, vin)), vin);
  return { ok: true, status, listings };
}

export async function fetchHistory(vin: string): Promise<CallOutcome> {
  const plan = planHistory(vin);
  const { status, body } = await httpGet(plan, vin);
  if (status >= 400) {
    return { ok: false, status, listings: [], planError: looksLikePlanError(body, status) };
  }
  // History endpoint returns an array or { listings: [...] } depending
  // on account; accept both.
  const raw: MarketcheckListing[] = Array.isArray(body)
    ? (body as MarketcheckListing[])
    : (body && typeof body === "object" && Array.isArray((body as HistoryResponse).listings)
        ? ((body as HistoryResponse).listings as MarketcheckListing[])
        : []);
  const listings = filterToVin(raw.map((l) => normalizeListing(l, vin)), vin);
  return { ok: true, status, listings };
}
