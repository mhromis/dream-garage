# clients/visor.py
# Visor VIN lookup. GET https://api.visor.vin/v1/vins/{vin} with
# Authorization: Bearer <key>. Visor explicitly rejects keys in the query
# string, so the key stays in the header. 404 = VIN Visor has never seen
# and is free; 200 = found, with status (active/sold/missing) and a
# latest_listing object containing price/miles/dealer/vdp_url/dates.

import logging
import time
from typing import Any

import requests

_BASE = "https://api.visor.vin"
_PATH = "/v1/vins/{vin}"
_TIMEOUT = 15

log = logging.getLogger("spike0.visor")


def _ms_since(t0: float) -> int:
    return int((time.monotonic() - t0) * 1000)


def lookup_vin(vin: str, api_key: str) -> tuple[dict[str, Any], dict[str, Any], int, int]:
    url = _BASE + _PATH.format(vin=vin)
    headers = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    t0 = time.monotonic()
    resp = requests.get(url, headers=headers, timeout=_TIMEOUT)
    latency = _ms_since(t0)
    log.info("GET /v1/vins/{vin} VIN=%s status=%d latency=%dms", vin, resp.status_code, latency)

    try:
        raw = resp.json()
    except ValueError:
        raw = {"_non_json_body": resp.text[:500]}

    normalized: dict[str, Any] = {
        "found": False, "status": "", "price": "", "miles": "",
        "dealer_name": "", "dealer_type": "", "inventory_type": "",
        "listing_url": "", "first_seen": "", "last_seen": "",
    }

    if resp.status_code == 404:
        normalized["status"] = "not_found"
        return normalized, raw, resp.status_code, latency
    if resp.status_code >= 400:
        normalized["status"] = "error"
        return normalized, raw, resp.status_code, latency

    data = raw.get("data") or {}
    normalized["found"] = True
    normalized["status"] = data.get("status", "") or ""
    ll = data.get("latest_listing") or {}
    normalized["price"] = ll.get("price", "")
    normalized["miles"] = ll.get("miles", "")
    normalized["inventory_type"] = ll.get("inventory_type", "")
    dealer = ll.get("dealer") or {}
    normalized["dealer_name"] = dealer.get("name", "")
    normalized["dealer_type"] = dealer.get("type", "")
    normalized["listing_url"] = ll.get("vdp_url", "")
    normalized["first_seen"] = ll.get("inventory_date", "") or ""
    normalized["last_seen"] = ll.get("last_checked_at", "") or ll.get("sold_date", "") or ""
    return normalized, raw, resp.status_code, latency
