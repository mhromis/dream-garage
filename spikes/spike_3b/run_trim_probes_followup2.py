"""Two queued unfiltered facet calls run after the UTC reset (Max,
2026-11-13 UTC window):

  C. Ford / F-150 / 2017-2020, no trim filter, trim facet -- reveals
     MC's trim vocabulary for P552 (Raptor, Lariat, XLT, King Ranch, ...).
  D. Porsche / Cayman / 2006-2012, no trim filter, trim facet -- reveals
     MC's trim vocabulary for 987 (S, R, GTS, Black Edition, ...).

Same rules as the first follow-up batch: 1s throttle, append-only rows,
query_trim null with generation_id set and variant_id null. Does not
touch any prior probe rows.
"""
from __future__ import annotations

import json
import sys
from typing import Any

from .common import MC_DIR, ensure_dirs, load_web_env
from .run_trim_probes import FACET_SPEC, _dump, _facet_near
from ..spike_3 import marketcheck
from ..spike_3.budget import status


FOLLOWUPS: list[dict[str, Any]] = [
    # (C) Ford F-150 2017-2020 all-trims facet
    {"idx": "C", "vin": "1FTFW1RG3KFA52883",
     "query_make": "Ford",    "query_model": "F-150",
     "query_trim": None, "year_min": 2017, "year_max": 2020},
    # (D) Porsche Cayman 2006-2012 all-trims facet
    {"idx": "D", "vin": "WP0AB298X6U484859",
     "query_make": "Porsche", "query_model": "Cayman",
     "query_trim": None, "year_min": 2006, "year_max": 2012},
]


def main() -> int:
    load_web_env()
    ensure_dirs(MC_DIR)
    s = status("marketcheck")
    print(f"budget BEFORE: used {s['callsToday']}/{s['dailyCap']} today "
          f"(remaining={s['remainingToday']})")
    if s["remainingToday"] < len(FOLLOWUPS):
        print(f"not enough budget for {len(FOLLOWUPS)} calls; halting")
        return 2

    rows: list[dict[str, Any]] = []
    for p in FOLLOWUPS:
        print(f"\n--- Follow-up {p['idx']}: {p['query_make']} / {p['query_model']} "
              f"/ {p['year_min']}-{p['year_max']} (no trim filter) ---")
        r = marketcheck.count(
            p["query_make"], p["query_model"],
            year_range=(p["year_min"], p["year_max"]),
            trim=None, facets=FACET_SPEC, dry_run=False,
        )
        near = _facet_near(p["query_trim"], (r.facets or {}).get("trim"))
        st = "ok" if r.http_status == 200 and not r.error else "error"
        rec = _dump(p, r, st, near)
        rows.append(rec)
        print(f"  http_status={rec['http_status']}  num_found={rec['num_found']}  status={rec['status']}")
        print(f"  facets.trim (full, by count desc):")
        ft = sorted((rec["facets_trim"] or []),
                    key=lambda x: -(x.get("count") or 0))
        for b in ft:
            item = b.get("item")
            label = repr(item) if item not in ("", None) else "<blank>"
            print(f"    {b.get('count'):6d}  {label}")

    out = MC_DIR / "trim_probes_followup2.json"
    out.write_text(json.dumps({"rows": rows}, indent=2, default=str), encoding="utf-8")
    print(f"\nwrote {out}")
    s = status("marketcheck")
    print(f"budget AFTER:  used {s['callsToday']}/{s['dailyCap']} today "
          f"(remaining={s['remainingToday']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
