"""Stage 1d Marketcheck preflight (one live call).

Confirms the Taxonomy Facets endpoint (host, path, auth param,
response shape) against Marketcheck's current docs before any
batch. Single call for one make; counts against the existing
Marketcheck budget (25/day, 400/month, shared with the TS
client at outputs/budget/marketcheck.json). On HTTP 429 the
script honors Retry-After once; otherwise it stops and reports.

Endpoint per docs.marketcheck.com (CLAUDE.md 12a preflight):
  GET https://api.marketcheck.com/v2/specs/car/terms
  query: api_key, field=model, make=<make>
  auth:  api_key in query string; never logged

CLAUDE.md compliance:
  - key loaded via dotenv from web/.env.local; never echoed
  - no NEXT_PUBLIC_ anywhere; this is a Python preflight
  - URL is masked in every log line (endpoint path + status
    only, never `api_key=...`)
  - response body saved locally under outputs/seed/marketcheck/
    (gitignored); only a response-shape summary (top-level
    keys + list length) prints to stdout for the preflight
    confirmation

Run (requires Max's go-ahead in the session):
  .venv/Scripts/python.exe -m scripts.seed.marketcheck_preflight --live
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from spikes.spike_3.budget import status, try_reserve  # type: ignore
from spikes.spike_3.common import load_web_env  # type: ignore

HOST = "api.marketcheck.com"
PATH = "/v2/specs/car/terms"
USER_AGENT = "DreamGarage-seed-marketcheck/0.1"

OUT_DIR = ROOT / "outputs" / "seed" / "marketcheck"


def masked_log(endpoint: str, make: str, status_: int | str,
               extra: str = "") -> None:
    """Log endpoint + make + status only. Never the full URL."""
    print(f"[marketcheck] {endpoint} make={make} status={status_}"
          + (" " + extra if extra else ""))


def build_url(api_key: str, make: str) -> str:
    q = urllib.parse.urlencode({
        "api_key": api_key, "field": "model", "make": make,
    })
    return f"https://{HOST}{PATH}?{q}"


def preflight(make: str, live: bool) -> int:
    env = load_web_env()
    key = env.get("MARKETCHECK_API_KEY")

    print(f"budget (before): {status('marketcheck')}")

    if not live:
        print(
            "--dry-run (default): would make 1 call to "
            f"https://{HOST}{PATH} with field=model and make={make}, "
            "counted against the Marketcheck budget. Re-run with "
            "--live to fire the preflight call after Max approves."
        )
        return 0

    if not key:
        print("MARKETCHECK_API_KEY missing; re-check web/.env.local",
              file=sys.stderr)
        return 1

    ok, msg = try_reserve("marketcheck")
    if not ok:
        print(f"budget refused: {msg}", file=sys.stderr)
        return 2

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    url = build_url(key, make)
    req = urllib.request.Request(
        url, headers={
            "Accept": "application/json",
            "User-Agent": USER_AGENT,
        },
    )

    attempt = 0
    while True:
        attempt += 1
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                body_bytes = resp.read()
                http_status = resp.status
                headers = dict(resp.headers)
                break
        except urllib.error.HTTPError as e:
            http_status = e.code
            headers = dict(e.headers or {})
            body_bytes = e.read() if hasattr(e, "read") else b""
            if http_status == 429 and attempt == 1:
                retry_after = int(headers.get("Retry-After") or "5")
                masked_log(PATH, make, 429,
                           f"retry in {retry_after}s")
                time.sleep(min(retry_after, 30))
                continue
            masked_log(PATH, make, http_status, "http_error")
            break
        except Exception as e:
            masked_log(PATH, make, "fetch_error",
                       f"class={type(e).__name__}")
            return 3

    masked_log(PATH, make, http_status)

    # Persist raw response locally (gitignored).
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    out_path = OUT_DIR / f"preflight_{make}_{stamp}.json"
    try:
        parsed = json.loads(body_bytes.decode("utf-8")) if body_bytes else None
    except Exception:
        parsed = None
    if parsed is not None:
        out_path.write_text(json.dumps(parsed, indent=2),
                             encoding="utf-8")
    else:
        out_path.write_bytes(body_bytes)
    print(f"raw response saved -> {out_path.relative_to(ROOT)} "
          f"(gitignored)")

    # Confirm response shape without echoing any key or URL.
    if isinstance(parsed, dict):
        top_keys = sorted(parsed.keys())
        print(f"top-level keys: {top_keys}")
        for k in top_keys:
            v = parsed[k]
            if isinstance(v, list):
                sample = v[:5]
                print(f"  {k}: list[{len(v)}]  sample={sample}")
            else:
                print(f"  {k}: {type(v).__name__}")
    elif isinstance(parsed, list):
        print(f"top-level: list[{len(parsed)}]  sample={parsed[:5]}")
    else:
        print(f"non-JSON or unexpected body "
              f"(bytes={len(body_bytes)})")

    print(f"budget (after):  {status('marketcheck')}")

    # Plan the rest without firing.
    print()
    print("Rest-of-batch plan (not fired):")
    print(f"  - target makes: 86 (EPA 2000+ makes)")
    print(f"  - 1 call per make (Taxonomy Facets)")
    print(f"  - pace: <= 20 calls/day; several days under the "
          f"25/day Marketcheck cap")
    print(f"  - no call fires without Max's go-ahead "
          f"in the session")
    return 0 if http_status == 200 else 4


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true",
                    help="fire the single preflight call (counts "
                         "against the Marketcheck budget)")
    ap.add_argument("--make", default="bmw",
                    help="Marketcheck make slug to probe "
                         "(default: bmw)")
    args = ap.parse_args()
    return preflight(args.make, args.live)


if __name__ == "__main__":
    raise SystemExit(main())
