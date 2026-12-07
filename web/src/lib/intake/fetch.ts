// Low-level fetch for intake. One manual-redirect pass that both resolves
// hops (M0) and returns the final response body for M2. FB/CL hosts are
// refused before any network call, including as redirect targets.
// Block detection distinguishes "hard" (403/429 or challenge markers with no
// listing data) from "suspected" (challenge markers but data extracted).

import { hostnameOf, isForbidden, pickSite } from "./sites";

export const USER_AGENT = "DreamGarage/0.1 (personal project)";

export const DEFAULT_TIMEOUT_MS = 15000;
export const MAX_REDIRECT_HOPS = 5;

export interface FetchOutcome {
  // Final URL after redirects (input URL if no redirects or if an error
  // occurred before any response).
  finalUrl: string;
  redirectHops: number;
  status: number;         // final HTTP status; 0 if no response was received
  html: string;           // body text (empty on error, on 3xx with no body, or if blocked pre-request)
  contentType: string;
  manualOnly: boolean;    // encountered an FB/CL host (either input or redirect target)
  errors: string[];
  latencyMs: number;
}

// Narrow markers only: strings that only appear on actual challenge or
// interstitial pages. Broad terms like "cloudflare" or "akam/N/pixel" fire
// on legitimate pages that merely embed those services, so they are excluded.
const CHALLENGE_MARKERS = [
  /<title>\s*just a moment/i,
  /cdn-cgi\/challenge-platform/i,
  /px-captcha/i,
  /captcha-delivery\.com/i,
  /<script[^>]+datadome/i,
  /enable JS and disable any ad blocker/i,
  // Akamai block page (Autotrader, Dec 2026): served as HTTP 200 with
  // title "page unavailable", assets under /akamai-block/ and a
  // reCAPTCHA container with id="botbuster".
  /\/akamai-block\//i,
  /id="botbuster"/i,
];

export interface BlockVerdict {
  blocked: boolean;         // hard block
  suspectedBlock: boolean;  // soft signal
}

// Decide block state given the final response and whether we extracted
// anything useful (vin, price, title - anything).
export function classifyBlock(status: number, html: string, extractedAnything: boolean): BlockVerdict {
  if (status === 403 || status === 429) return { blocked: true, suspectedBlock: false };
  const challenge = CHALLENGE_MARKERS.some((re) => re.test(html));
  if (challenge && !extractedAnything) return { blocked: true, suspectedBlock: false };
  if (challenge && extractedAnything) return { blocked: false, suspectedBlock: true };
  return { blocked: false, suspectedBlock: false };
}

type FetchImpl = typeof fetch;

export interface FetchOptions {
  timeoutMs?: number;
  maxHops?: number;
  fetchImpl?: FetchImpl;   // injectable for tests
}

export async function fetchWithRedirects(
  url: string,
  opts: FetchOptions = {},
): Promise<FetchOutcome> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxHops = opts.maxHops ?? MAX_REDIRECT_HOPS;
  const doFetch = opts.fetchImpl ?? fetch;
  const t0 = performance.now();

  const outcome: FetchOutcome = {
    finalUrl: url,
    redirectHops: 0,
    status: 0,
    html: "",
    contentType: "",
    manualOnly: false,
    errors: [],
    latencyMs: 0,
  };

  // Policy check on input URL.
  if (isForbidden(pickSite(url))) {
    outcome.manualOnly = true;
    outcome.errors.push("manual_only");
    outcome.latencyMs = Math.round(performance.now() - t0);
    return outcome;
  }

  let currentUrl = url;
  for (let hop = 0; hop <= maxHops; hop++) {
    outcome.finalUrl = currentUrl;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let resp: Response;
    try {
      resp = await doFetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          "User-Agent": USER_AGENT,
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
    } catch (e) {
      outcome.errors.push(e instanceof Error ? e.message : String(e));
      outcome.latencyMs = Math.round(performance.now() - t0);
      clearTimeout(timer);
      return outcome;
    }
    clearTimeout(timer);

    outcome.status = resp.status;
    outcome.contentType = resp.headers.get("content-type") || "";

    // Redirect?
    const isRedirect = resp.status >= 300 && resp.status < 400;
    const location = resp.headers.get("location");
    if (isRedirect && location) {
      let nextUrl: string;
      try { nextUrl = new URL(location, currentUrl).toString(); }
      catch { outcome.errors.push("bad_redirect_location"); break; }
      // Policy check on redirect target.
      if (isForbidden(pickSite(nextUrl))) {
        outcome.manualOnly = true;
        outcome.errors.push("manual_only_redirect");
        outcome.finalUrl = currentUrl; // stop at the previous hop
        outcome.latencyMs = Math.round(performance.now() - t0);
        return outcome;
      }
      if (hop === maxHops) {
        outcome.errors.push("too_many_redirects");
        break;
      }
      outcome.redirectHops++;
      currentUrl = nextUrl;
      continue;
    }

    // Terminal response. Read body only if it's text-ish.
    const ct = outcome.contentType.toLowerCase();
    if (ct.startsWith("text/") || ct.includes("html") || ct.includes("json") || ct.includes("xml") || ct === "") {
      try { outcome.html = await resp.text(); }
      catch (e) { outcome.errors.push(e instanceof Error ? e.message : String(e)); }
    }
    break;
  }

  outcome.latencyMs = Math.round(performance.now() - t0);
  return outcome;
}

export function hostOf(url: string): string {
  return hostnameOf(url);
}
