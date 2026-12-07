"""One-shot probe of Marketcheck's authoritative make vocabulary.

Pulls `field=make|0|1000` on the Taxonomy Facets endpoint and
saves the full list of make names Marketcheck itself stores.
This answers the make-format question for multi-word makes
(Alfa Romeo, Aston Martin, Land Rover, Mercedes-Benz, etc.)
with one call instead of guessing the slug for each.

Counts against the shared Marketcheck budget. URL never
logged (api_key is a query parameter). Raw response saves to
outputs/seed/marketcheck/makes.json (gitignored).

Run (requires Max's go-ahead in the session):
  .venv/Scripts/python.exe -m scripts.seed.marketcheck_make_probe --live
"""
from __future__ import annotations

import argparse
import json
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
MC_DIR = ROOT / "outputs" / "seed" / "marketcheck"
OUT = MC_DIR / "makes.json"


def masked_log(status_: int | str, extra: str = "") -> None:
    print(f"[marketcheck] {PATH} probe=makes status={status_}"
          + (" " + extra if extra else ""))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

    print(f"budget (before): {status('marketcheck')}")
    if not args.live:
        print("--dry-run (default): would make 1 call to the "
              "Taxonomy Facets endpoint with `field=make|0|1000`. "
              "Re-run with --live.")
        return 0

    env = load_web_env()
    key = env.get("MARKETCHECK_API_KEY")
    if not key:
        print("MARKETCHECK_API_KEY missing", file=sys.stderr)
        return 1

    ok, msg = try_reserve("marketcheck")
    if not ok:
        print(f"budget refused: {msg}", file=sys.stderr)
        return 2

    MC_DIR.mkdir(parents=True, exist_ok=True)
    q = urllib.parse.urlencode({
        "api_key": key, "field": "make|0|1000",
    })
    url = f"https://{HOST}{PATH}?{q}"
    req = urllib.request.Request(
        url, headers={"Accept": "application/json",
                      "User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read()
            data = json.loads(body.decode("utf-8")) if body else None
            masked_log(resp.status)
    except urllib.error.HTTPError as e:
        masked_log(e.code, "http_error")
        return 3
    except Exception as ex:
        masked_log("fetch_error", f"class={type(ex).__name__}")
        return 4

    OUT.write_text(json.dumps(data, indent=2), encoding="utf-8")
    print(f"raw response saved -> {OUT.relative_to(ROOT)} "
          f"(gitignored)")
    print(f"budget (after):  {status('marketcheck')}")

    if isinstance(data, dict) and isinstance(data.get("make"),
                                              list):
        makes = data["make"]
        print(f"top-level: {{'make': list[{len(makes)}]}}")
        print()
        print(f"first 30: {makes[:30]}")
        print()
        multi = [m for m in makes if " " in m or "-" in m
                 or "_" in m]
        print(f"multi-word / hyphenated makes ({len(multi)}):")
        for m in sorted(multi):
            print(f"  {m!r}")
        # Needles Max asked about
        needles = ["Alfa Romeo", "Aston Martin", "Mercedes-Benz",
                   "Land Rover", "Rolls-Royce", "McLaren",
                   "Azure Dynamics", "BMW Alpina",
                   "Mobility Ventures", "Bugatti Rimac",
                   "Ineos Automotive", "Ruf Automobile",
                   "Saleen Performance", "Roush Performance",
                   "Tecstar LP", "London Taxi"]
        import re as _re
        def _norm(s): return _re.sub(r"[^a-z0-9]+", "",
                                      (s or "").lower())
        norm_set = {_norm(m): m for m in makes}
        print()
        print("Look-ups (normalized match -> Marketcheck's "
              "canonical string):")
        for n in needles:
            v = norm_set.get(_norm(n))
            print(f"  {n!r} -> {v!r}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
