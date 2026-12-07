# clients/nhtsa.py
# NHTSA vPIC (VIN decode) and recalls. Free, no key. Thin HTTP + minimal
# normalization; returns both normalized rows and the raw JSON so run.py can
# save the raw response for inspection.

import logging
import time
from typing import Any

import requests

_VPIC_BATCH = "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesBatch/"
_RECALLS = "https://api.nhtsa.gov/recalls/recallsByVehicle"
_MODELS = "https://api.nhtsa.gov/products/vehicle/models"
_TIMEOUT = 15

log = logging.getLogger("spike0.nhtsa")


def _ms_since(t0: float) -> int:
    return int((time.monotonic() - t0) * 1000)


def decode_vins_batch(vins: list[str]) -> tuple[list[dict[str, Any]], dict[str, Any], int, int]:
    """One POST decoding up to 50 VINs. Returns (rows, raw_json, http_status, latency_ms)."""
    payload = {"format": "json", "data": ";".join(vins)}
    t0 = time.monotonic()
    resp = requests.post(_VPIC_BATCH, data=payload, timeout=_TIMEOUT)
    latency = _ms_since(t0)
    log.info("POST /vehicles/DecodeVinValuesBatch VINS=%d status=%d latency=%dms",
             len(vins), resp.status_code, latency)
    resp.raise_for_status()
    raw = resp.json()
    rows: list[dict[str, Any]] = []
    for item in raw.get("Results", []):
        rows.append({
            "vin": (item.get("VIN") or "").strip().upper(),
            "year": item.get("ModelYear") or "",
            "make": item.get("Make") or "",
            "model": item.get("Model") or "",
            "trim": item.get("Trim") or "",
            "body_class": item.get("BodyClass") or "",
            "error_code": item.get("ErrorCode") or "",
            "error_text": item.get("ErrorText") or "",
        })
    return rows, raw, resp.status_code, latency


def recalls_by_vehicle(year: str, make: str, model: str) -> tuple[dict[str, Any], dict[str, Any], int, int]:
    """GET recallsByVehicle for one (year, make, model). Does NOT raise on 4xx:
    NHTSA returns HTTP 400 with a Count:0 body when a known model has no recalls,
    so the body is the ground truth. Returns (summary, raw_json, http_status, latency_ms).
    """
    params = {"make": make, "model": model, "modelYear": year}
    t0 = time.monotonic()
    resp = requests.get(_RECALLS, params=params, timeout=_TIMEOUT)
    latency = _ms_since(t0)
    try:
        raw = resp.json()
    except ValueError:
        raw = {"_non_json_body": resp.text[:500]}
    results = raw.get("results", []) or []
    body_count = raw.get("Count")
    if body_count is None:
        body_count = len(results)
    body_msg = raw.get("Message", "")
    log.info(
        "GET /recalls/recallsByVehicle mmy=%s|%s|%s status=%d body_count=%s latency=%dms",
        year, make, model, resp.status_code, body_count, latency,
    )
    if resp.status_code >= 500:
        resp.raise_for_status()
    latest = ""
    for r in results:
        d = r.get("ReportReceivedDate") or ""
        if d > latest:
            latest = d
    summary = {
        "count": int(body_count) if isinstance(body_count, int) else 0,
        "latest_date": latest,
        "body_message": body_msg,
    }
    return summary, raw, resp.status_code, latency


def list_models(year: str, make: str) -> tuple[list[str], int, int]:
    """Paginated list of model names NHTSA tracks for (year, make) with recall data.
    Pages via &offset=; stops when a page adds no new names.
    Returns (sorted unique models, total_http_calls, total_latency_ms).
    """
    seen: set[str] = set()
    offset = 0
    page_size_guess = 15
    calls = 0
    total_latency = 0
    while True:
        params = {"modelYear": year, "make": make, "issueType": "r", "offset": offset}
        t0 = time.monotonic()
        resp = requests.get(_MODELS, params=params, timeout=_TIMEOUT)
        latency = _ms_since(t0)
        total_latency += latency
        calls += 1
        log.info(
            "GET /products/vehicle/models year=%s make=%s offset=%d status=%d latency=%dms",
            year, make, offset, resp.status_code, latency,
        )
        resp.raise_for_status()
        data = resp.json()
        rows = data.get("results", []) or []
        new_names = {(r.get("model") or "").strip() for r in rows if r.get("model")}
        before = len(seen)
        seen.update(new_names)
        added = len(seen) - before
        if added == 0 or not rows:
            break
        offset += max(len(rows), page_size_guess)
        if calls > 20:  # safety
            break
    return sorted(seen), calls, total_latency
