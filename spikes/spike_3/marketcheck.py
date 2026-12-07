"""Marketcheck count-only client for Spike 3 commonness queries.

Rules:
  - URL carries api_key=; NEVER log full URLs. Only endpoint path + status.
  - Each live call reserves a slot in the marketcheck budget file.
  - Public docs host was unreachable (expired cert) during spike setup, so
    year_range param syntax is tested against the live API: the first
    model's (make+model+year_range) call is the probe. If it errors or
    returns an obviously wrong count (vs. no-range), we fall back to a
    single-year `year=` call and flag the limitation in the report.
  - 1s minimum spacing between calls (module-level pacer), honor the
    Retry-After header on HTTP 429 with a single polite wait + retry.
"""
from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any

from .budget import try_reserve
from .common import USER_AGENT

_MIN_INTERVAL_SEC = 1.0
_last_call_ts = 0.0

BASE = "https://api.marketcheck.com"
ENDPOINT_ACTIVE = "/v2/search/car/active"


@dataclass
class CountResult:
    make: str
    model: str
    year: int | None
    year_range: tuple[int, int] | None
    num_found: int | None
    http_status: int | None
    returned_make: str | None
    returned_model: str | None
    error: str | None
    used_param_name: str  # "none", "year", "year_range"
    facets: dict[str, list[dict[str, Any]]] | None = None  # {"trim": [{"item": "...", "count": N}, ...]}


def _key() -> str:
    k = os.environ.get("MARKETCHECK_API_KEY") or ""
    if not k:
        raise RuntimeError("MARKETCHECK_API_KEY missing")
    return k


def _mask(endpoint: str, extra: str = "") -> str:
    return f"[marketcheck] {endpoint} {extra}"


def _throttle() -> None:
    """Enforce >=1s between live calls, process-wide."""
    global _last_call_ts
    now = time.monotonic()
    delta = now - _last_call_ts
    if delta < _MIN_INTERVAL_SEC:
        time.sleep(_MIN_INTERVAL_SEC - delta)
    _last_call_ts = time.monotonic()


def _get(params: dict[str, str]) -> tuple[int, Any, dict[str, str]]:
    """Return (status, body, headers). On error, body is None and headers
    may still carry Retry-After."""
    q = dict(params)
    q["api_key"] = _key()
    url = BASE + ENDPOINT_ACTIVE + "?" + urllib.parse.urlencode(q)
    req = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT, "Accept": "application/json",
    })
    _throttle()
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8")), dict(resp.headers)
    except urllib.error.HTTPError as e:
        # Do not log e.reason or e.read(): both can echo the URL. Status
        # and selected safe headers only.
        headers = dict(e.headers) if e.headers else {}
        safe_headers = {k: v for k, v in headers.items() if k.lower() in ("retry-after",)}
        return e.code, None, safe_headers
    except Exception:
        return 0, None, {}


def count(make: str, model: str, *,
          year: int | None = None,
          year_range: tuple[int, int] | None = None,
          trim: str | None = None,
          facets: str | None = None,  # e.g. "trim|0|100|0"
          dry_run: bool = True,
          retry_on_429: bool = True) -> CountResult:
    """One count-only Marketcheck call. In dry-run mode, returns a stub
    (no HTTP, no reservation). Honors Retry-After once on HTTP 429
    (reservation already spent; the retry gets NO fresh reservation per
    user rule 'keep counting 429s against our budget')."""
    base_params = {"make": make, "model": model, "rows": "1", "start": "0"}
    used = "none"
    if year_range is not None:
        base_params["year_range"] = f"{year_range[0]}-{year_range[1]}"
        used = "year_range"
    elif year is not None:
        base_params["year"] = str(year)
        used = "year"
    if trim:
        base_params["trim"] = trim
    if facets:
        base_params["facets"] = facets

    result = CountResult(
        make=make, model=model, year=year, year_range=year_range,
        num_found=None, http_status=None, returned_make=None, returned_model=None,
        error=None, used_param_name=used,
    )
    if dry_run:
        return result

    ok, reason = try_reserve("marketcheck")
    if not ok:
        result.error = f"budget: {reason}"
        return result

    status, body, headers = _get(base_params)
    if status == 429 and retry_on_429:
        wait = _parse_retry_after(headers.get("Retry-After") or headers.get("retry-after") or "10")
        print(_mask(ENDPOINT_ACTIVE, f"status=429 waiting {wait}s then retrying once"))
        time.sleep(wait)
        status, body, headers = _get(base_params)
    result.http_status = status
    if status != 200 or not isinstance(body, dict):
        result.error = f"http_{status}"
        return result

    result.num_found = body.get("num_found") if isinstance(body.get("num_found"), int) else None
    listings = body.get("listings") or []
    if listings and isinstance(listings[0], dict):
        b = listings[0].get("build") or {}
        result.returned_make = (b.get("make") or listings[0].get("make") or "").strip() or None
        result.returned_model = (b.get("model") or listings[0].get("model") or "").strip() or None
    facet_block = body.get("facets")
    if isinstance(facet_block, dict):
        result.facets = {k: v for k, v in facet_block.items() if isinstance(v, list)}
    print(_mask(ENDPOINT_ACTIVE, f"status={status} num_found={result.num_found} param={used} trim={trim or '-'} facets={'yes' if result.facets else '-'}"))
    return result


def _parse_retry_after(value: str) -> float:
    """Retry-After is either an integer (seconds) or an HTTP-date; we
    only handle the integer form and cap at 30s to stay useful."""
    try:
        return min(float(value), 30.0)
    except (TypeError, ValueError):
        return 10.0
