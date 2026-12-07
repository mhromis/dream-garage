"""Marketcheck commonness batch for Spike 3b.

17 live calls: 1 preflight (Camry all-years) + 14 generation-level
counts + 2 controls (Honda Civic all-years, Toyota Camry year window).
Trim probes run after the UTC reset in a separate pass.

For each call: 1s throttle, Retry-After honored on 429, counted against
the shared marketcheck.json budget. A zero return for a car we know is
listed (every sample car) is written as status='suspect_zero'.

Queries carry the EXACT (query_make, query_model, year_min, year_max)
sent, so a zero is traceable later.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .common import GEN_DIR, MC_DIR, OUTPUT_DIR, ensure_dirs, load_web_env
from ..spike_3 import marketcheck
from ..spike_3.budget import status
from ..spike_3.sample import build_sample


# 14 generation-level queries. Model names use what Marketcheck actually
# stores (confirmed from Spike 3): for a car whose "model" in our sample
# is actually a trim (M340i, Challenge Stradale, LS400), we use the
# family name. year_min/year_max comes from the Spike 3b generation ID.
# Values drawn from the AI-with-web-search results in outputs/spike-3b/
# generation/*.json; frozen here for a stable run.
GEN_QUERIES: list[dict[str, Any]] = [
    # BMW M340i -> G20 3 Series, 2019+ (still in production)
    {"vin": "3MW5U7J05M8B33699", "query_make": "BMW",        "query_model": "3 Series",     "year_min": 2019, "year_max": 2026},
    # Genesis G70 -> IK, 2019+
    {"vin": "KMTG54TE8PU522961", "query_make": "GENESIS",    "query_model": "G70",          "year_min": 2019, "year_max": 2026},
    # Toyota FJ Cruiser -> GSJ15, 2007-2014
    {"vin": "JTEBU4BF6EK194983", "query_make": "TOYOTA",     "query_model": "FJ Cruiser",   "year_min": 2007, "year_max": 2014},
    # BMW i8 -> I12, 2014-2020
    {"vin": "WBY2Z2C52GV906292", "query_make": "BMW",        "query_model": "i8",           "year_min": 2014, "year_max": 2020},
    # Nissan GT-R -> R35, 2009-2025 (still shipping)
    {"vin": "JN1AR54F59M287205", "query_make": "NISSAN",     "query_model": "GT-R",         "year_min": 2009, "year_max": 2026},
    # Ford F-150 -> P552 (13th gen), 2015-2020
    {"vin": "1FTFW1RG3KFA52883", "query_make": "FORD",       "query_model": "F-150",        "year_min": 2015, "year_max": 2020},
    # VW Beetle -> A5/5C, 2012-2019
    {"vin": "3VWJL7AT4DM874624", "query_make": "VOLKSWAGEN", "query_model": "Beetle",       "year_min": 2012, "year_max": 2019},
    # VW ID. Buzz -> 1st gen (no official code), 2024+
    {"vin": "WVG5WVEB2SH609456", "query_make": "VOLKSWAGEN", "query_model": "ID. Buzz",     "year_min": 2024, "year_max": 2026},
    # Audi A4 allroad -> B9/B9.5, 2016-2024
    {"vin": "WA18AAF46RA982022", "query_make": "AUDI",       "query_model": "A4 allroad",   "year_min": 2016, "year_max": 2024},
    # Ferrari 360 -> gen (Modena 1999-2005; CS is a 2003-2004 variant)
    {"vin": "ZFFDU57A640620134", "query_make": "FERRARI",    "query_model": "360",          "year_min": 1999, "year_max": 2005},
    # Dodge Viper -> ZB II (4th gen), 2008-2010
    {"vin": "1B3JZ65Z58V312254", "query_make": "DODGE",      "query_model": "Viper",        "year_min": 2008, "year_max": 2010},
    # Toyota Supra -> A90, 2020-2026
    {"vin": "WZ1DB2G08PW367900", "query_make": "TOYOTA",     "query_model": "Supra",        "year_min": 2020, "year_max": 2026},
    # Porsche Cayman -> 987 (987.1 + 987.2), 2006-2012
    {"vin": "WP0AB298X6U484859", "query_make": "PORSCHE",    "query_model": "Cayman",       "year_min": 2006, "year_max": 2012},
    # Lexus LS 400 -> XF20/UCF20 (2nd gen), 1995-2000. MC likely stores
    # this as "LS" with trim="LS400"; we query model="LS400" first and
    # record what comes back (a 0 here is expected and will be a
    # suspect_zero we recover by querying "LS" in the trim probes pass).
    {"vin": "JT8BH28FXV0856921", "query_make": "LEXUS",      "query_model": "LS400",        "year_min": 1995, "year_max": 2000},
]

# Controls
CONTROLS: list[dict[str, Any]] = [
    {"query_make": "HONDA",  "query_model": "Civic", "year_min": None, "year_max": None},
    {"query_make": "TOYOTA", "query_model": "Camry", "year_min": 2020, "year_max": 2024},
]


def _dump(r: marketcheck.CountResult) -> dict[str, Any]:
    return {
        "query_make":  r.make,
        "query_model": r.model,
        "query_trim":  None,
        "year_min":    (r.year_range[0] if r.year_range else r.year),
        "year_max":    (r.year_range[1] if r.year_range else r.year),
        "num_found":   r.num_found,
        "returned_make":  r.returned_make,
        "returned_model": r.returned_model,
        "http_status": r.http_status,
        "error":       r.error,
        "as_of":       datetime.now(timezone.utc).date().isoformat(),
    }


def _status(r: marketcheck.CountResult, is_sample_car: bool) -> str:
    if r.error or r.http_status != 200:
        return "error"
    if r.num_found == 0 and is_sample_car:
        return "suspect_zero"
    return "ok"


def main() -> int:
    env = load_web_env()
    ensure_dirs(MC_DIR)
    print("Marketcheck budget BEFORE:", status("marketcheck"))

    # Preflight
    print("\n--- Preflight: Camry all-years ---")
    pre = marketcheck.count("Toyota", "Camry", dry_run=False)
    pre_rec = _dump(pre)
    print(f"  num_found={pre_rec['num_found']} returned_make={pre_rec['returned_make']} "
          f"returned_model={pre_rec['returned_model']} http={pre_rec['http_status']} err={pre_rec['error']}")
    if pre.http_status != 200 or (pre.num_found or 0) < 10000:
        print("  preflight did not clear sanity bar -- halting")
        (MC_DIR / "preflight.json").write_text(json.dumps(pre_rec, indent=2), encoding="utf-8")
        return 2

    rows: list[dict[str, Any]] = []
    rows.append({"kind": "preflight", "is_sample_car": False, "status": "ok", **pre_rec})

    # 14 generation-level queries
    print("\n--- Generation counts (14) ---")
    for q in GEN_QUERIES:
        r = marketcheck.count(q["query_make"], q["query_model"],
                              year_range=(q["year_min"], q["year_max"]), dry_run=False)
        rec = _dump(r)
        st = _status(r, is_sample_car=True)
        rows.append({"kind": "generation", "vin": q["vin"], "is_sample_car": True,
                     "status": st, **rec})
        # Guard: stop if we're one away from the daily cap, leaving a
        # cushion for the two controls below.
        s = status("marketcheck")
        print(f"  {q['query_make']:12s} {q['query_model']:16s} "
              f"{q['year_min']}-{q['year_max']}  num_found={rec['num_found']}  status={st}  "
              f"(used {s['callsToday']}/{s['dailyCap']})")
        if s["remainingToday"] <= 2 and len(rows) < 1 + len(GEN_QUERIES):
            print("  near daily cap -- stopping gen batch here")
            break

    # Controls
    s = status("marketcheck")
    if s["remainingToday"] >= 2:
        print("\n--- Controls ---")
        for q in CONTROLS:
            kwargs = {"dry_run": False}
            if q["year_min"] is not None and q["year_max"] is not None:
                kwargs["year_range"] = (q["year_min"], q["year_max"])
            r = marketcheck.count(q["query_make"], q["query_model"], **kwargs)
            rec = _dump(r)
            st = "ok" if r.http_status == 200 and not r.error else "error"
            rows.append({"kind": "control", "is_sample_car": False, "status": st, **rec})
            s = status("marketcheck")
            print(f"  {q['query_make']:8s} {q['query_model']:8s}  num_found={rec['num_found']}  "
                  f"(used {s['callsToday']}/{s['dailyCap']})")
    else:
        print("\n  not enough budget for controls; deferring to UTC reset")

    out = MC_DIR / "mc_batch.json"
    out.write_text(json.dumps({"rows": rows}, indent=2, default=str), encoding="utf-8")
    print(f"\nwrote {out}")
    print("Marketcheck budget AFTER:", status("marketcheck"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
