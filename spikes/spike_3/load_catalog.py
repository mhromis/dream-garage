"""Load the Spike 3 spec catalog into Supabase.

Reads outputs/spike-3/catalog_rows.jsonl (produced by inventory.py) and
data/reference/brand-countries.json, then upserts both tables.

Env loaded at runtime via python-dotenv from web/.env.local; keys are
never printed or logged. The key used is SUPABASE_KEY (the server-side
secret, never NEXT_PUBLIC_).

Default is dry-run (prints the row counts and the first row's shape,
no network). Pass --live to actually upsert. Upsert is by primary key:
  - spec_catalog: vin_pattern
  - brand_countries: make
so re-runs are idempotent.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any

from .common import (
    BRAND_COUNTRIES_FILE, CATALOG_ROWS_FILE, OUTPUT_DIR, env_status_line, load_web_env,
)

COMMONNESS_ROWS_FILE = OUTPUT_DIR / "commonness_snapshots.jsonl"


def _load_jsonl(path) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                out.append(json.loads(line))
    return out


def _load_rows() -> list[dict[str, Any]]:
    return _load_jsonl(CATALOG_ROWS_FILE)


def _load_brand_rows() -> list[dict[str, Any]]:
    raw = json.loads(BRAND_COUNTRIES_FILE.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    for k, v in raw.items():
        if k.startswith("_") or not isinstance(v, str):
            continue
        rows.append({"make": k.upper(), "country": v})
    return rows


def _supabase_client():
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_KEY")
    if not url or not key:
        raise SystemExit("SUPABASE_URL or SUPABASE_KEY missing in environment (expected in web/.env.local).")
    try:
        from supabase import create_client  # type: ignore
    except Exception as e:
        raise SystemExit("supabase-py is required: pip install supabase") from e
    return create_client(url, key)


def _chunks(seq: list[dict[str, Any]], n: int):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true",
                    help="Actually upsert into Supabase. Default is dry-run.")
    args = ap.parse_args()

    env = load_web_env()
    print(f"Env: {env_status_line(env)}")
    rows = _load_rows()
    brand_rows = _load_brand_rows()
    snap_rows = _load_jsonl(COMMONNESS_ROWS_FILE)
    print(f"spec_catalog rows: {len(rows)}")
    print(f"brand_countries rows: {len(brand_rows)}")
    print(f"commonness_snapshots rows: {len(snap_rows)}")
    if rows:
        sample = rows[0]
        print(f"First row keys: {sorted(sample.keys())}")
        print(f"First row vin_pattern={sample.get('vin_pattern')} make={sample.get('make')} "
              f"model={sample.get('model')} family={sample.get('model_family')} "
              f"hp={sample.get('horsepower')} curb={sample.get('curb_weight_lb')}")

    if not args.live:
        print("\n(dry run) — pass --live to upsert.")
        return 0

    if not env.get("SUPABASE_URL") or not env.get("SUPABASE_KEY"):
        print("REFUSING to go live: SUPABASE_URL/SUPABASE_KEY missing.")
        return 2

    sb = _supabase_client()

    print("\nUpserting brand_countries...")
    for chunk in _chunks(brand_rows, 100):
        sb.table("brand_countries").upsert(chunk, on_conflict="make").execute()
        print(f"  upserted {len(chunk)} brand rows")

    print("\nUpserting spec_catalog...")
    for chunk in _chunks(rows, 50):
        sb.table("spec_catalog").upsert(chunk, on_conflict="vin_pattern").execute()
        print(f"  upserted {len(chunk)} spec rows")

    print("\nUpserting commonness_snapshots (append-only, ignore same-day dupes)...")
    # The table has UNIQUE NULLS NOT DISTINCT on
    # (make, model_family, year_min, year_max, as_of). Using upsert
    # with ignore_duplicates=True makes a second same-day run insert 0
    # new rows and raise nothing.
    inserted_total = 0
    for chunk in _chunks(snap_rows, 100):
        resp = sb.table("commonness_snapshots").upsert(
            chunk,
            on_conflict="make,model_family,year_min,year_max,as_of",
            ignore_duplicates=True,
        ).execute()
        n = len(getattr(resp, "data", []) or [])
        inserted_total += n
        print(f"  chunk size {len(chunk)}  new rows inserted: {n}")
    print(f"  commonness_snapshots: {inserted_total} new rows this run")

    print("\nDone.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
