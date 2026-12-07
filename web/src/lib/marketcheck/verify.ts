// verify-price orchestration.
// - 24h VIN cache hit first (never touches the budget).
// - Then reserve a budget slot.
// - Try /v2/search/car/active; if it returns no listings OR a plan /
//   radius error, fall back to /v2/history/car/{vin}. Both count
//   against the budget.
// - Pick the listing whose host matches the pasted link; else most
//   recent last_seen.
// - Persist to outputs/cache/marketcheck/<vin>.json (24h).
// - Returns a VerifyResult; the route handler does not touch
//   garage.json (the client writes it through /api/garage).

import "server-only";
import { cachedJson, TTL_24H_SEC, readCache, writeCache } from "../http/cachedFetch";
import {
  fetchActive, fetchHistory, isEnabled, pickBestListing,
  type NormalizedListing,
} from "./client";
import { tryReserve } from "./budget";
import type { MarketcheckRecord, VerifyEndpoint, VerifyResult } from "./types";

const CACHE_PROVIDER = "marketcheck";

export interface VerifyOptions {
  vin: string;
  pageLinkHost?: string | null;   // host from the pasted listing URL
  now?: Date;
}

// Keep cachedJson in the imports list (shared cache module) to make
// the TTL constant obviously the same one listing-page fetches use.
// This module uses the lower-level read/write pair because we need to
// differentiate "cached" in the result.
void cachedJson;

function toMarketcheckRecord(l: NormalizedListing, endpoint: VerifyEndpoint): MarketcheckRecord {
  return {
    vin: l.vin,
    price: l.price,
    miles: l.miles,
    firstSeen: l.firstSeen,
    lastSeen: l.lastSeen,
    dealerName: l.dealerName,
    listingUrl: l.listingUrl,
    sourceHost: l.sourceHost,
    exteriorColor: l.exteriorColor,
    endpoint,
  };
}

export type VerifyError =
  | { kind: "marketcheck_disabled" }
  | { kind: "cap_reached"; cap: "daily" | "monthly" }
  | { kind: "fetch_failed" };

export interface StoredVerify {
  record: MarketcheckRecord | null;
  listingInactive: boolean;
}

export async function verifyPrice(
  opts: VerifyOptions,
): Promise<{ ok: true; result: VerifyResult } | { ok: false; error: VerifyError }> {
  const vin = opts.vin.toUpperCase();
  const host = opts.pageLinkHost ?? null;

  // 1) Cache hit never touches the budget.
  const hit = await readCache<StoredVerify>(CACHE_PROVIDER, vin);
  if (hit) {
    return {
      ok: true,
      result: {
        vin,
        endpoint: hit.record?.endpoint ?? null,
        record: hit.record,
        listingInactive: hit.listingInactive,
        cached: true,
      },
    };
  }

  if (!isEnabled()) return { ok: false, error: { kind: "marketcheck_disabled" } };

  // 2) Each real endpoint call reserves one budget slot. Active and
  // history each count separately per CLAUDE.md §11.
  const reservedActive = await tryReserve(opts.now);
  if (!reservedActive.ok) return { ok: false, error: { kind: "cap_reached", cap: reservedActive.cap } };

  let activeListings: NormalizedListing[] = [];
  let activeOk = false;
  let activePlanError = false;
  try {
    const active = await fetchActive(vin);
    activeOk = active.ok;
    activePlanError = !!active.planError;
    activeListings = active.listings;
  } catch {
    return { ok: false, error: { kind: "fetch_failed" } };
  }

  let endpoint: VerifyEndpoint | null = null;
  let record: MarketcheckRecord | null = null;
  let listingInactive = false;

  const activeMatch = activeOk ? pickBestListing(activeListings, host) : null;
  if (activeMatch && activeMatch.lastSeen) {
    endpoint = "active";
    record = toMarketcheckRecord(activeMatch, "active");
  } else if (!activeOk && !activePlanError) {
    return { ok: false, error: { kind: "fetch_failed" } };
  } else {
    // Active returned nothing OR returned a plan/radius error. Fall
    // back to history (nationwide). Reserve a second slot for the
    // extra call; if that trips the cap, skip gracefully with no
    // record.
    const reservedHistory = await tryReserve(opts.now);
    if (!reservedHistory.ok) {
      // We already spent a slot on active; return no record rather
      // than erroring the whole verify.
      record = null;
    } else {
      try {
        const history = await fetchHistory(vin);
        if (!history.ok) {
          record = null;
        } else {
          const match = pickBestListing(history.listings, host);
          if (match) {
            endpoint = "history";
            record = toMarketcheckRecord(match, "history");
            listingInactive = true;   // active had no record; only history
          }
        }
      } catch {
        return { ok: false, error: { kind: "fetch_failed" } };
      }
    }
  }

  const stored: StoredVerify = { record, listingInactive };
  await writeCache(CACHE_PROVIDER, vin, stored, TTL_24H_SEC);

  return {
    ok: true,
    result: { vin, endpoint, record, listingInactive, cached: false },
  };
}
