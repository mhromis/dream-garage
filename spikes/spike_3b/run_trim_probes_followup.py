"""Two unfiltered facet calls to resolve open questions from the first
trim-probe batch (Max, 2026-11-12):

  A. Ferrari / 360 / 1999-2005, no trim filter, trim facet -- learns the
     spelling MC uses for Challenge Stradale (if any).
  B. BMW / 3 Series / 2020-2026, no trim filter, trim facet -- learns
     whether MC splits 'M340i' from 'M340i xDrive' and whatever else.

Rules: same 1s throttle, same budget. Each row is append-only. These two
rows have query_trim null; they are generation-level counts, not trim-
level ones, so they get generation_id set and variant_id null.

Does NOT touch the existing probe rows and does NOT re-query the
Ferrari CS filtered row (still suspect_zero).
"""
from __future__ import annotations

import json
import sys
from typing import Any

from .common import MC_DIR, ensure_dirs, load_web_env
from .run_trim_probes import FACET_SPEC, _dump, _facet_near, _status
from ..spike_3 import marketcheck
from ..spike_3.budget import status


FOLLOWUPS: list[dict[str, Any]] = [
    # (A) Ferrari 360 all-trims facet
    {"idx": "A", "vin": "ZFFDU57A640620134",
     "query_make": "Ferrari", "query_model": "360",
     "query_trim": None, "year_min": 1999, "year_max": 2005},
    # (B) BMW 3 Series 2020-2026 all-trims facet
    {"idx": "B", "vin": "3MW5U7J05M8B33699",
     "query_make": "BMW",     "query_model": "3 Series",
     "query_trim": None, "year_min": 2020, "year_max": 2026},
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

    out = MC_DIR / "trim_probes_followup.json"
    out.write_text(json.dumps({"rows": rows}, indent=2, default=str), encoding="utf-8")
    print(f"\nwrote {out}")
    s = status("marketcheck")
    print(f"budget AFTER:  used {s['callsToday']}/{s['dailyCap']} today "
          f"(remaining={s['remainingToday']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
