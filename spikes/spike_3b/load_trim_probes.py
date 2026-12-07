"""Append the trim-probe + follow-up commonness rows to Supabase.

Reads:
  outputs/spike-3b/marketcheck/trim_probes.json         (5 rows)
  outputs/spike-3b/marketcheck/trim_probes_followup.json (2 rows)

Writes to commonness_snapshots only. All other tables untouched.

Row mapping:
  - For each row, look up the sample VIN's variant_id via vin_patterns.
  - A trim-level row (query_trim set) gets variant_id set.
  - A generation-level row (query_trim null) gets variant_id null
    and generation_id = the variant's generation_id.

The existing LS400 suspect_zero row (from mc_batch.json's run_mc.py) stays
untouched: the new LS row has query_trim null while the old row was
query_model='LS400' with query_trim null too -- but query_model differs
('LS' vs 'LS400'), so the unique key ('LS','', None, 1995, 2000, as_of)
does not collide with ('LS400','', None, 1995, 2000, as_of).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any

from .common import MC_DIR, env_status_line, load_web_env
from .load import _supabase_client, _chunks, _vin_pattern


def _read_probes() -> list[dict[str, Any]]:
    sources = [
        ("trim_probes.json",           True),
        ("trim_probes_followup.json",  True),
        ("trim_probes_followup2.json", False),
    ]
    out: list[dict[str, Any]] = []
    for name, required in sources:
        p = MC_DIR / name
        if not p.exists():
            if required:
                raise SystemExit(f"required probe file missing: {p}")
            continue
        rows = json.loads(p.read_text(encoding="utf-8"))["rows"]
        for i, r in enumerate(rows):
            if not r.get("as_of"):
                raise SystemExit(
                    f"{name} row {i} ({r.get('query_make')}/{r.get('query_model')}) "
                    f"missing 'as_of'; refusing to fall back to DB default"
                )
        out.extend(rows)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

    env = load_web_env()
    print(f"Env: {env_status_line(env)}")
    probes = _read_probes()
    print(f"loaded {len(probes)} probe rows ({len([p for p in probes if p.get('query_trim')])} trim-level, "
          f"{len([p for p in probes if not p.get('query_trim')])} generation-level)")

    if not args.live:
        print("\n(dry run) -- pass --live to upsert.")
        for p in probes:
            print(f"  {p['query_make']:10s} {p['query_model']:12s} trim={p.get('query_trim') or '-':20s} "
                  f"{p['year_min']}-{p['year_max']}  num={p.get('num_found')}  status={p.get('status')}")
        return 0

    sb = _supabase_client()

    # Look up (variant_id, generation_id) for each sample VIN via vin_patterns.
    vins = sorted({p["vin"] for p in probes})
    patterns = [_vin_pattern(v) for v in vins]
    vp_resp = sb.table("vin_patterns").select("vin_pattern,variant_id").in_("vin_pattern", patterns).execute()
    pat_to_var = {r["vin_pattern"]: r["variant_id"] for r in (vp_resp.data or [])}
    vin_to_var = {v: pat_to_var.get(_vin_pattern(v)) for v in vins}

    var_ids = sorted({vid for vid in vin_to_var.values() if vid})
    v_resp = sb.table("variants").select("id,generation_id").in_("id", var_ids).execute()
    var_to_gen = {r["id"]: r["generation_id"] for r in (v_resp.data or [])}
    print(f"  resolved variant_id for {sum(1 for v in vin_to_var.values() if v)}/{len(vins)} VINs")

    rows_out: list[dict[str, Any]] = []
    for p in probes:
        vid = vin_to_var.get(p["vin"])
        gid = var_to_gen.get(vid) if vid else None
        is_trim = bool(p.get("query_trim"))
        rows_out.append({
            "query_make":    p["query_make"],
            "query_model":   p["query_model"],
            "query_trim":    p.get("query_trim"),
            "year_min":      p.get("year_min"),
            "year_max":      p.get("year_max"),
            "generation_id": gid,
            "variant_id":    vid if is_trim else None,
            "active_count":  p.get("num_found"),
            "status":        p.get("status", "ok"),
            "source":        "marketcheck",
            "as_of":         p["as_of"],
        })

    print(f"\nUpserting commonness_snapshots ({len(rows_out)}; same-day dupes ignored)...")
    inserted = 0
    for chunk in _chunks(rows_out, 100):
        resp = sb.table("commonness_snapshots").upsert(
            chunk,
            on_conflict="query_make,query_model,query_trim,year_min,year_max,as_of",
            ignore_duplicates=True,
        ).execute()
        n = len(getattr(resp, "data", []) or [])
        inserted += n
        print(f"  chunk size {len(chunk)}  new rows inserted: {n}")
    print(f"commonness_snapshots: {inserted} new rows this run")
    return 0


if __name__ == "__main__":
    sys.exit(main())
