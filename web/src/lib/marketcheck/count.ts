// Marketcheck count-only call for commonness. One request per generation
// hitting /v2/search/car/active with `rows=1` so we only pay for the
// count, not the page of listings. The key goes in the query string
// (api_key=), so like client.ts we NEVER log the full URL -- just the
// endpoint path and HTTP status.
//
// Search params are the ones validated live during Spike 3:
//   make, model, year_range=YYYY-YYYY, rows=1, start=0
// Response: `num_found` is the total match count across all pages.

import "server-only";

const BASE = "https://api.marketcheck.com";
const UA = "DreamGarage/0.1 (personal project)";
const ENV_KEY = "MARKETCHECK_API_KEY";

export interface CountQuery {
  queryMake: string;      // the EXACT string sent as `make=`
  queryModel: string;     // the EXACT string sent as `model=`
  yearMin: number | null;
  yearMax: number | null;
}

export interface PlannedCount {
  endpoint: string;
  params: Record<string, string>;
}

export function planCount(q: CountQuery): PlannedCount {
  const params: Record<string, string> = {
    make: q.queryMake,
    model: q.queryModel,
    rows: "1",
    start: "0",
  };
  if (q.yearMin != null && q.yearMax != null) {
    params.year_range = `${q.yearMin}-${q.yearMax}`;
  } else if (q.yearMin != null) {
    params.year = String(q.yearMin);
  }
  return { endpoint: "/v2/search/car/active", params };
}

export type CountStatus = "ok" | "suspect_zero" | "error";

export interface CountOutcome {
  status: CountStatus;
  numFound: number | null;    // null when status='error'
  httpStatus: number | null;
  errorKind?: string;         // short label only; never message/URL
  asOf: string;               // UTC call date "YYYY-MM-DD"
  planned: PlannedCount;      // echoed back for provenance
}

function apiKey(): string {
  const k = process.env[ENV_KEY];
  if (!k) throw new Error("marketcheck_disabled");
  return k;
}

export function isEnabled(): boolean {
  const k = process.env[ENV_KEY];
  return !!k && k.trim().length > 0;
}

function buildUrl(plan: PlannedCount, key: string): string {
  const u = new URL(BASE + plan.endpoint);
  for (const [k, v] of Object.entries(plan.params)) u.searchParams.set(k, v);
  u.searchParams.set("api_key", key);
  return u.toString();
}

function utcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function maskedLog(endpoint: string, status: number | string, numFound: number | null | string = ""): void {
  console.log(`[marketcheck] ${endpoint} status=${status}${numFound === "" ? "" : ` num_found=${numFound}`}`);
}

// Deciding status per the plan:
//   - 'suspect_zero' when the API returned a valid 2xx with num_found = 0
//     (D45: the car came from a live listing, so a zero is suspect, not ok).
//   - 'ok'           when the API returned a valid 2xx with num_found > 0.
//   - 'error'        on any non-2xx, network failure, or malformed body.
export async function countActiveListings(
  q: CountQuery, now: Date = new Date(),
): Promise<CountOutcome> {
  const planned = planCount(q);
  const asOf = utcDate(now);
  let url: string;
  try {
    url = buildUrl(planned, apiKey());
  } catch (e) {
    return { status: "error", numFound: null, httpStatus: null, errorKind: (e as Error).message, asOf, planned };
  }
  let resp: Response;
  try {
    resp = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  } catch (e) {
    maskedLog(planned.endpoint, "fetch_error", "");
    return { status: "error", numFound: null, httpStatus: null, errorKind: (e as Error).constructor.name, asOf, planned };
  }
  if (resp.status < 200 || resp.status >= 300) {
    maskedLog(planned.endpoint, resp.status, "");
    return { status: "error", numFound: null, httpStatus: resp.status, errorKind: `http_${resp.status}`, asOf, planned };
  }
  let body: unknown = null;
  try { body = await resp.json(); } catch { /* ignore */ }
  const nf = (body && typeof body === "object" && typeof (body as { num_found?: unknown }).num_found === "number")
    ? ((body as { num_found: number }).num_found)
    : null;
  if (nf == null) {
    maskedLog(planned.endpoint, resp.status, "missing");
    return { status: "error", numFound: null, httpStatus: resp.status, errorKind: "body_missing_num_found", asOf, planned };
  }
  maskedLog(planned.endpoint, resp.status, nf);
  return {
    status: nf === 0 ? "suspect_zero" : "ok",
    numFound: nf,
    httpStatus: resp.status,
    asOf, planned,
  };
}
