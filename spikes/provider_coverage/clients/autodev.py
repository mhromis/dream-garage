# clients/autodev.py
# Auto.dev listings-by-VIN lookup. GET https://api.auto.dev/listings/{vin}
# Auth: Authorization: Bearer <key>. 404 = clean not-found (per docs). The
# response envelope is {"data": <listing>, ...}; when the listing has been
# taken down there is a removedAt timestamp. We never log the full URL or any
# header; just endpoint path, VIN, status, latency.

import logging
import time
from typing import Any

import requests

_BASE = "https://api.auto.dev"
_PATH = "/listings/{vin}"
_TIMEOUT = 15

log = logging.getLogger("spike0.autodev")


def _ms_since(t0: float) -> int:
    return int((time.monotonic() - t0) * 1000)


def lookup_vin(vin: str, api_key: str) -> tuple[dict[str, Any], dict[str, Any], int, int]:
    """Returns (normalized, raw_json, http_status, latency_ms).
    normalized always has: found, status, price, miles, seller_type,
    listing_url, first_seen, last_seen.
    """
    url = _BASE + _PATH.format(vin=vin)
    headers = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    t0 = time.monotonic()
    resp = requests.get(url, headers=headers, timeout=_TIMEOUT)
    latency = _ms_since(t0)
    log.info("GET /listings/{vin} VIN=%s status=%d latency=%dms", vin, resp.status_code, latency)

    try:
        raw = resp.json()
    except ValueError:
        raw = {"_non_json_body": resp.text[:500]}

    normalized: dict[str, Any] = {
        "found": False, "status": "", "price": "", "miles": "",
        "seller_type": "", "dealer_name": "", "listing_city": "", "listing_state": "",
        "listing_url": "", "first_seen": "", "last_seen": "",
    }

    if resp.status_code == 404:
        normalized["status"] = "not_found"
        return normalized, raw, resp.status_code, latency
    if resp.status_code >= 400:
        normalized["status"] = "error"
        return normalized, raw, resp.status_code, latency

    data = raw.get("data") or {}
    retail = data.get("retailListing") or {}
    wholesale = data.get("wholesaleListing") or {}
    listing = retail or wholesale
    normalized["found"] = bool(listing)
    normalized["status"] = "removed" if data.get("removedAt") else "active"
    if listing:
        normalized["price"] = listing.get("price", "")
        normalized["miles"] = listing.get("miles", "")
        normalized["seller_type"] = "dealer" if retail else "wholesale"
        normalized["dealer_name"] = listing.get("dealer", "")
        normalized["listing_city"] = listing.get("city", "")
        normalized["listing_state"] = listing.get("state", "")
        normalized["listing_url"] = listing.get("vdp", "")
    normalized["first_seen"] = data.get("createdAt", "") or ""
    normalized["last_seen"] = data.get("removedAt", "") or data.get("updatedAt", "") or ""
    return normalized, raw, resp.status_code, latency
