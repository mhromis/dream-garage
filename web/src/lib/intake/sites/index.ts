// Site classifier. Pure function on hostname. No fetching.

import type { SiteKey } from "../types";

const FORBIDDEN = new Set<SiteKey>(["facebook", "craigslist"]);

export function pickSite(url: string): SiteKey {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "unknown";
  }
  if (host.endsWith("facebook.com") || host.endsWith("fb.com") || host.endsWith("fb.me")) return "facebook";
  if (host.endsWith("craigslist.org")) return "craigslist";
  if (host.endsWith("cargurus.com")) return "cargurus";
  if (host.endsWith("autotrader.com")) return "autotrader";
  if (host.endsWith("cars.com")) return "cars-com";
  if (host.endsWith("carmax.com")) return "carmax";
  if (host.endsWith("carvana.com")) return "carvana";
  if (host.endsWith("truecar.com")) return "truecar";
  if (host.endsWith("ebay.com") || host.endsWith("ebay.to")) return "ebay";
  return "dealer";
}

export function isForbidden(site: SiteKey): boolean {
  return FORBIDDEN.has(site);
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}
