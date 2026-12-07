# clients/marketcheck.py
# Marketcheck vehicle-history-by-VIN lookup. GET /v2/history/car/{vin}
# with api_key as a query parameter. The key appears in the URL, so this
# module NEVER logs resp.url and NEVER prints the key. The free-tier Vehicle
# History endpoint has no documented radius parameter (that applies to the
# /search endpoint, not /history). An empty history is HTTP 200 with [].

import logging
import time
from typing import Any

import requests

_BASE = "https://api.marketcheck.com"
_PATH = "/v2/history/car/{vin}"
_TIMEOUT = 15

log = logging.getLogger("spike0.marketcheck")


def _ms_since(t0: float) -> int:
    return int((time.monotonic() - t0) * 1000)


def lookup_vin(vin: str, api_key: str) -> tuple[dict[str, Any], list[dict] | dict, int, int]:
    """Returns (normalized, raw_body, http_status, latency_ms).
    normalized has: found, status, price, miles, seller_type, data_source,
    seller_name, listing_url, first_seen, last_seen, history_count,
    distinct_sources.
    """
    url = _BASE + _PATH.format(vin=vin)
    params = {"api_key": api_key}
    t0 = time.monotonic()
    resp = requests.get(url, params=params, timeout=_TIMEOUT)
    latency = _ms_since(t0)
    log.info("GET /v2/history/car/{vin} VIN=%s status=%d latency=%dms", vin, resp.status_code, latency)

    try:
        raw: Any = resp.json()
    except ValueError:
        raw = {"_non_json_body": resp.text[:500]}

    normalized: dict[str, Any] = {
        "found": False, "status": "", "price": "", "miles": "",
        "seller_type": "", "data_source": "", "seller_name": "",
        "listing_city": "", "listing_state": "",
        "listing_url": "", "first_seen": "", "last_seen": "",
        "history_count": 0, "distinct_sources": "",
    }

    if resp.status_code >= 400 and resp.status_code != 422:
        normalized["status"] = "error"
        return normalized, raw, resp.status_code, latency

    entries: list[dict] = raw if isinstance(raw, list) else []
    normalized["history_count"] = len(entries)
    if not entries:
        normalized["status"] = "no_history"
        return normalized, raw, resp.status_code, latency

    # Entries default to desc by status_date; the first is the latest known.
    latest = entries[0]
    oldest = entries[-1]
    normalized["found"] = True
    normalized["status"] = "has_history"
    normalized["price"] = latest.get("price", "")
    normalized["miles"] = latest.get("miles", "")
    normalized["seller_type"] = latest.get("seller_type", "")
    normalized["data_source"] = latest.get("data_source", "") or latest.get("source", "")
    normalized["seller_name"] = latest.get("seller_name", "")
    normalized["listing_city"] = latest.get("city", "")
    normalized["listing_state"] = latest.get("state", "")
    normalized["listing_url"] = latest.get("vdp_url", "")
    normalized["first_seen"] = oldest.get("first_seen_at", "") or oldest.get("status_date", "")
    normalized["last_seen"] = latest.get("last_seen_at", "") or latest.get("status_date", "")
    sources = sorted({(e.get("source") or e.get("data_source") or "").strip() for e in entries if (e.get("source") or e.get("data_source"))})
    normalized["distinct_sources"] = ",".join(sources)
    return normalized, raw, resp.status_code, latency
