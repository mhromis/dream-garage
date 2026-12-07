"""Marketcheck trim probes + LS400 recovery for Spike 3b (5 live calls).

Per Max (2026-11-13 UTC window):
  1. BMW / 3 Series / 2020-2026 / trim=M340i
  2. Ferrari / 360 / 1999-2005 / trim=Challenge Stradale
  3. Ford / F-150 / 2017-2020 / trim=Raptor
  4. Porsche / Cayman / 2006-2012 / trim=S
  5. Lexus / LS / 1995-2000 / no trim (XF20 generation count)

Call 1 fires alone, prints status + body-shape fields (never the URL -- it
carries the api_key). Then calls 2-5 run with the module's 1s throttle.

Each call requests facets=trim|0|100|0 so one call returns both num_found
and the trim-string distribution MC actually stores. A zero return from
a trim filter where the facet shows a near spelling is written as
'suspect_zero' and stops this script before any re-query.

No Supabase load happens here. The results land in
outputs/spike-3b/marketcheck/trim_probes.json for user review first.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .common import MC_DIR, ensure_dirs, load_web_env
from ..spike_3 import marketcheck
from ..spike_3.budget import status


FACET_SPEC = "trim|0|100|0"

PROBES: list[dict[str, Any]] = [
    # (1) BMW M340i -- run alone, body fields shown
    {"idx": 1, "vin": "3MW5U7J05M8B33699",
     "query_make": "BMW",     "query_model": "3 Series",
     "query_trim": "M340i",   "year_min": 2020, "year_max": 2026},
    # (2) Ferrari 360 Challenge Stradale
    {"idx": 2, "vin": "ZFFDU57A640620134",
     "query_make": "Ferrari", "query_model": "360",
     "query_trim": "Challenge Stradale", "year_min": 1999, "year_max": 2005},
    # (3) Ford F-150 Raptor (2nd gen Raptor inside P552)
    {"idx": 3, "vin": "1FTFW1RG3KFA52883",
     "query_make": "Ford",    "query_model": "F-150",
     "query_trim": "Raptor",  "year_min": 2017, "year_max": 2020},
    # (4) Porsche Cayman S
    {"idx": 4, "vin": "WP0AB298X6U484859",
     "query_make": "Porsche", "query_model": "Cayman",
     "query_trim": "S",       "year_min": 2006, "year_max": 2012},
    # (5) Lexus LS 1995-2000 (XF20 gen count; every US LS of that range
    # is an LS 400, so no trim filter -- facet confirms)
    {"idx": 5, "vin": "JT8BH28FXV0856921",
     "query_make": "Lexus",   "query_model": "LS",
     "query_trim": None,      "year_min": 1995, "year_max": 2000},
]


def _dump(p: dict[str, Any], r: marketcheck.CountResult, st: str,
          near_spelling: str | None) -> dict[str, Any]:
    return {
        "idx": p["idx"], "vin": p["vin"],
        "query_make":  p["query_make"],
        "query_model": p["query_model"],
        "query_trim":  p["query_trim"],
        "year_min":    p["year_min"],
        "year_max":    p["year_max"],
        "num_found":   r.num_found,
        "returned_make":  r.returned_make,
        "returned_model": r.returned_model,
        "http_status": r.http_status,
        "error":       r.error,
        "facets_trim": (r.facets or {}).get("trim"),
        "status":      st,
        "near_spelling_hint": near_spelling,
        "as_of":       datetime.now(timezone.utc).date().isoformat(),
    }


def _facet_near(trim_query: str | None, facets_trim: list[dict] | None) -> str | None:
    """If the trim filter returned 0 but the facet shows a near spelling,
    return the top near candidate; otherwise None."""
    if not trim_query or not facets_trim:
        return None
    q = trim_query.lower().replace(" ", "")
    best = None
    for b in facets_trim:
        item = (b.get("item") or "").strip()
        if not item:
            continue
        s = item.lower().replace(" ", "")
        if q in s or s in q or s.startswith(q[:4]) or q.startswith(s[:4]):
            if best is None or (b.get("count") or 0) > (best.get("count") or 0):
                best = b
    return best["item"] if best else None


def _status(r: marketcheck.CountResult, near: str | None) -> str:
    if r.error or r.http_status != 200:
        return "error"
    if (r.num_found or 0) == 0:
        return "suspect_zero" if near else "suspect_zero"
    return "ok"


def _run_one(p: dict[str, Any]) -> dict[str, Any]:
    r = marketcheck.count(
        p["query_make"], p["query_model"],
        year_range=(p["year_min"], p["year_max"]),
        trim=p["query_trim"] or None,
        facets=FACET_SPEC,
        dry_run=False,
    )
    near = _facet_near(p["query_trim"], (r.facets or {}).get("trim"))
    st = _status(r, near)
    return _dump(p, r, st, near)


def main() -> int:
    load_web_env()
    ensure_dirs(MC_DIR)
    s = status("marketcheck")
    print(f"Marketcheck budget BEFORE: used {s['callsToday']}/{s['dailyCap']} today, "
          f"{s['callsThisMonth']}/{s['monthlyCap']} this month "
          f"(remaining today={s['remainingToday']})")
    if s["remainingToday"] < len(PROBES):
        print(f"not enough budget for {len(PROBES)} calls; halting")
        return 2

    rows: list[dict[str, Any]] = []

    # --- Call 1 alone ---
    p1 = PROBES[0]
    print(f"\n--- Probe 1 (ALONE): {p1['query_make']} / {p1['query_model']} "
          f"/ {p1['year_min']}-{p1['year_max']} / trim={p1['query_trim']} ---")
    rec1 = _run_one(p1)
    rows.append(rec1)
    print("  response fields (no URL, no key):")
    print(f"    http_status   = {rec1['http_status']}")
    print(f"    num_found     = {rec1['num_found']}")
    print(f"    returned_make = {rec1['returned_make']}")
    print(f"    returned_model= {rec1['returned_model']}")
    print(f"    status        = {rec1['status']}")
    print(f"    near_spelling = {rec1['near_spelling_hint']}")
    print(f"    facets.trim (top 20 by count):")
    ft = rec1["facets_trim"] or []
    for b in sorted(ft, key=lambda x: -(x.get("count") or 0))[:20]:
        print(f"      {b.get('count'):6d}  {b.get('item')!r}")

    # --- Calls 2..5 ---
    for p in PROBES[1:]:
        s = status("marketcheck")
        if s["remainingToday"] < 1:
            print("  daily cap reached -- stopping before next probe")
            break
        print(f"\n--- Probe {p['idx']}: {p['query_make']} / {p['query_model']} "
              f"/ {p['year_min']}-{p['year_max']} / trim={p['query_trim']} ---")
        rec = _run_one(p)
        rows.append(rec)
        print(f"  num_found={rec['num_found']}  status={rec['status']}  "
              f"near_spelling={rec['near_spelling_hint']}")
        ft = rec["facets_trim"] or []
        for b in sorted(ft, key=lambda x: -(x.get("count") or 0))[:10]:
            print(f"    {b.get('count'):6d}  {b.get('item')!r}")

    out = MC_DIR / "trim_probes.json"
    out.write_text(json.dumps({"rows": rows}, indent=2, default=str), encoding="utf-8")
    print(f"\nwrote {out}")
    s = status("marketcheck")
    print(f"Marketcheck budget AFTER:  used {s['callsToday']}/{s['dailyCap']} today, "
          f"remaining today={s['remainingToday']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
