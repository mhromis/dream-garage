"""Load Spike 3b into Supabase.

Order (brand_countries first so the generations FK resolves, then
generations, variants and vin_patterns, then commonness):

  1. brand_countries   (upsert on make)
  2. generations       (upsert on (make, model_family, generation_code))
  3. variants          (upsert on (generation_id, year, trim, body, drivetrain, displacement_l))
  4. vin_patterns      (upsert on vin_pattern)
  5. commonness_snapshots (upsert with ignore_duplicates on the 6-col query key)

Dry-run default; --live writes. Credentials come from web/.env.local at
runtime via python-dotenv; never printed.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any

from .common import (
    GEN_DIR, MC_DIR, OUTPUT_DIR, env_status_line, load_web_env,
)
from ..spike_3.common import BRAND_COUNTRIES_FILE
from ..spike_3.sample import build_sample
from .run_mc import GEN_QUERIES


SAMPLE_SPECS: dict[str, dict] = {
    # (make, model_family, chassis_code hints per Spike 3b fixes)
    "3MW5U7J05M8B33699": {"model_family": "3 Series",   "chassis_code": None,    "trim_variant": "M340i"},
    "KMTG54TE8PU522961": {"model_family": "G70",        "chassis_code": None,    "trim_variant": "3.3T"},
    "JTEBU4BF6EK194983": {"model_family": "FJ Cruiser", "chassis_code": "GSJ15", "trim_variant": None},
    "WBY2Z2C52GV906292": {"model_family": "i8",         "chassis_code": "I12",   "trim_variant": None},
    "JN1AR54F59M287205": {"model_family": "GT-R",       "chassis_code": None,    "trim_variant": "Premium"},
    "1FTFW1RG3KFA52883": {"model_family": "F-150",      "chassis_code": None,    "trim_variant": "Raptor"},
    "3VWJL7AT4DM874624": {"model_family": "Beetle",     "chassis_code": None,    "trim_variant": "TDI"},
    "WVG5WVEB2SH609456": {"model_family": "ID. Buzz",   "chassis_code": None,    "trim_variant": "1st Edition"},
    "WA18AAF46RA982022": {"model_family": "A4 allroad", "chassis_code": None,    "trim_variant": None},
    "ZFFDU57A640620134": {"model_family": "360",        "chassis_code": None,    "trim_variant": "Challenge Stradale"},
    "1B3JZ65Z58V312254": {"model_family": "Viper",      "chassis_code": None,    "trim_variant": "SRT-10"},
    "WZ1DB2G08PW367900": {"model_family": "Supra",      "chassis_code": None,    "trim_variant": "2.0"},
    "WP0AB298X6U484859": {"model_family": "Cayman",     "chassis_code": None,    "trim_variant": "S"},
    "JT8BH28FXV0856921": {"model_family": "LS",         "chassis_code": "UCF20", "trim_variant": "LS400"},
}


def _supabase_client():
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_KEY")
    if not url or not key:
        raise SystemExit("SUPABASE_URL or SUPABASE_KEY missing (expected in web/.env.local).")
    from supabase import create_client  # type: ignore
    return create_client(url, key)


def _load_brand_rows() -> list[dict[str, Any]]:
    raw = json.loads(BRAND_COUNTRIES_FILE.read_text(encoding="utf-8"))
    out = []
    for k, v in raw.items():
        if k.startswith("_") or not isinstance(v, str):
            continue
        out.append({"make": k.upper(), "country": v})
    return out


def _vin_pattern(vin: str) -> str:
    return (vin[:8] + vin[9]).upper()


def _load_car_spec(vin: str) -> dict[str, Any]:
    """Fetch the Spike 3 catalog row for this VIN (HP, curb, body, etc.)."""
    row_path = OUTPUT_DIR.parent / "spike-3" / "catalog_rows.jsonl"
    if row_path.exists():
        for line in row_path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                if r.get("vin_pattern") == _vin_pattern(vin):
                    return r
    return {}


def _load_gen_rec(vin: str) -> dict[str, Any]:
    p = GEN_DIR / f"{vin}.json"
    if not p.exists():
        return {}
    return json.loads(p.read_text(encoding="utf-8"))


def build_generation_rows(cars) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for c in cars:
        spec = SAMPLE_SPECS.get(c.vin, {})
        family = spec.get("model_family") or c.model
        g = _load_gen_rec(c.vin).get("parsed") or {}
        code = g.get("generation_code")
        if not code:
            continue
        make = c.make.upper()
        key = (make, family, code)
        if key in seen:
            continue
        seen.add(key)
        rows.append({
            "make": make,
            "model_family": family,
            "generation_code": code,
            "generation_name": g.get("generation_name"),
            "year_start": g.get("year_start"),
            "year_end": g.get("year_end"),
            "body_styles": [],
            "provenance": {
                "generation_code": {
                    "source": "ai_web_estimate",
                    "confidence": g.get("confidence"),
                    "check_me": bool(g.get("check_me")),
                    "urls": (_load_gen_rec(c.vin).get("cited_urls") or [])[:3],
                    "notes": g.get("notes"),
                    "fixes": _load_gen_rec(c.vin).get("fixes"),
                },
            },
        })
    return rows


def build_variant_rows(cars, gen_id_lookup) -> list[dict[str, Any]]:
    """gen_id_lookup: (make, model_family, generation_code) -> id."""
    rows: list[dict[str, Any]] = []
    for c in cars:
        spec = SAMPLE_SPECS.get(c.vin, {})
        family = spec.get("model_family") or c.model
        g = (_load_gen_rec(c.vin).get("parsed") or {})
        gen_id = gen_id_lookup.get((c.make.upper(), family, g.get("generation_code")))
        if not gen_id:
            print(f"  skip variant for {c.vin}: no generation id")
            continue
        csr = _load_car_spec(c.vin)
        rows.append({
            "generation_id": gen_id,
            "year": c.year,
            "trim": spec.get("trim_variant") or c.trim,
            "phase": g.get("phase"),
            "body": csr.get("body"),
            "doors": csr.get("doors"),
            "drivetrain": csr.get("drivetrain"),
            "fuel_type": csr.get("fuel_type"),
            "engine": None,
            "cylinders": csr.get("cylinders"),
            "displacement_l": csr.get("displacement_l"),
            "horsepower": csr.get("horsepower"),
            "curb_weight_lb": csr.get("curb_weight_lb"),
            "chassis_code": spec.get("chassis_code"),
            "transmissions_available": csr.get("transmissions_available") or [],
            "manufacturer": csr.get("manufacturer"),
            "recall_count": csr.get("recall_count"),
            "complaint_count": csr.get("complaint_count"),
            "epa_vehicle_ids": [],
            "provenance": (csr.get("provenance") or {}),
        })
    return rows


def build_vin_pattern_rows(cars, variant_id_lookup) -> list[dict[str, Any]]:
    """variant_id_lookup: vin -> variant id."""
    rows: list[dict[str, Any]] = []
    for c in cars:
        vid = variant_id_lookup.get(c.vin)
        csr = _load_car_spec(c.vin)
        rows.append({
            "vin_pattern": _vin_pattern(c.vin),
            "variant_id": vid,
            "candidate_variant_ids": [],
            "match_confidence": "high" if vid else "low",
            "plant_country": csr.get("plant_country"),
            "vpic_make_id": csr.get("vpic_make_id"),
            "vpic_model_id": csr.get("vpic_model_id"),
            "provenance": {"vin_pattern": {"source": "vpic", "fetched_at": None}},
        })
    return rows


def build_commonness_rows(cars, gen_id_lookup, variant_id_lookup) -> list[dict[str, Any]]:
    """Map each MC row from outputs/spike-3b/marketcheck/mc_batch.json to
    (generation_id, variant_id) when we can."""
    mc = json.loads((MC_DIR / "mc_batch.json").read_text(encoding="utf-8"))
    out: list[dict[str, Any]] = []
    # Map vin -> gen key for the GEN_QUERIES rows
    vin_to_key: dict[str, tuple[str, str, str]] = {}
    for c in cars:
        spec = SAMPLE_SPECS.get(c.vin, {})
        family = spec.get("model_family") or c.model
        g = (_load_gen_rec(c.vin).get("parsed") or {})
        vin_to_key[c.vin] = (c.make.upper(), family, g.get("generation_code"))

    for i, r in enumerate(mc["rows"]):
        kind = r.get("kind")
        gen_id = None
        if kind == "generation":
            key = vin_to_key.get(r.get("vin"))
            gen_id = gen_id_lookup.get(key) if key else None
        if not r.get("as_of"):
            raise SystemExit(
                f"mc_batch.json row {i} ({r.get('query_make')}/{r.get('query_model')}) "
                f"missing 'as_of'; refusing to fall back to DB default"
            )
        out.append({
            "query_make":  r.get("query_make") or r.get("make"),
            "query_model": r.get("query_model") or r.get("model"),
            "query_trim":  r.get("query_trim"),
            "year_min":    r.get("year_min"),
            "year_max":    r.get("year_max"),
            "generation_id": gen_id,
            "variant_id":    None,     # generation-level counts only this run
            "active_count":  r.get("num_found"),
            "status":        r.get("status", "ok"),
            "source":        "marketcheck",
            "as_of":         r["as_of"],
        })
    return out


def _chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    args = ap.parse_args()

    env = load_web_env()
    print(f"Env: {env_status_line(env)}")
    cars = build_sample()

    brand_rows = _load_brand_rows()
    gen_rows   = build_generation_rows(cars)
    print(f"brand_countries rows: {len(brand_rows)}")
    print(f"generations rows:     {len(gen_rows)}")

    if not args.live:
        print("\n(dry run) -- pass --live to upsert.")
        for r in gen_rows[:3]:
            print(" sample gen:", {k: r.get(k) for k in ("make", "model_family", "generation_code", "generation_name", "year_start", "year_end")})
        return 0

    sb = _supabase_client()

    # 1. brand_countries
    print("\nUpserting brand_countries (FK target for generations)...")
    for chunk in _chunks(brand_rows, 100):
        sb.table("brand_countries").upsert(chunk, on_conflict="make").execute()
        print(f"  upserted {len(chunk)} brand rows")

    # 2. generations
    print("\nUpserting generations...")
    for chunk in _chunks(gen_rows, 50):
        sb.table("generations").upsert(
            chunk,
            on_conflict="make,model_family,generation_code",
        ).execute()
        print(f"  upserted {len(chunk)} generation rows")

    # Re-fetch to get ids
    gresp = sb.table("generations").select(
        "id,make,model_family,generation_code"
    ).execute()
    gen_id_lookup = {(r["make"], r["model_family"], r["generation_code"]): r["id"]
                     for r in (gresp.data or [])}
    print(f"  gen id map: {len(gen_id_lookup)} entries")

    # 3. variants. Build a per-car list so we can tie each returned id
    # back to its VIN by stable list order (chunk is sent in the same
    # order, and Postgrest returns the upserted rows in that order).
    car_order: list[str] = []
    var_rows = []
    for c in cars:
        spec = SAMPLE_SPECS.get(c.vin, {})
        family = spec.get("model_family") or c.model
        g = (_load_gen_rec(c.vin).get("parsed") or {})
        gid = gen_id_lookup.get((c.make.upper(), family, g.get("generation_code")))
        if not gid:
            print(f"  skip variant for {c.vin}: no generation id")
            continue
        csr = _load_car_spec(c.vin)
        var_rows.append({
            "generation_id": gid,
            "year": c.year,
            "trim": spec.get("trim_variant") or c.trim,
            "phase": g.get("phase"),
            "body": csr.get("body"),
            "doors": csr.get("doors"),
            "drivetrain": csr.get("drivetrain"),
            "fuel_type": csr.get("fuel_type"),
            "engine": None,
            "cylinders": csr.get("cylinders"),
            "displacement_l": csr.get("displacement_l"),
            "horsepower": csr.get("horsepower"),
            "curb_weight_lb": csr.get("curb_weight_lb"),
            "chassis_code": spec.get("chassis_code"),
            "transmissions_available": csr.get("transmissions_available") or [],
            "manufacturer": csr.get("manufacturer"),
            "recall_count": csr.get("recall_count"),
            "complaint_count": csr.get("complaint_count"),
            "epa_vehicle_ids": [],
            "provenance": (csr.get("provenance") or {}),
        })
        car_order.append(c.vin)

    print(f"\nUpserting variants ({len(var_rows)})...")
    variant_id_lookup: dict[str, int] = {}
    i = 0
    for chunk in _chunks(var_rows, 50):
        resp = sb.table("variants").upsert(
            chunk,
            on_conflict="generation_id,year,trim,body,drivetrain,displacement_l",
        ).execute()
        returned = resp.data or []
        print(f"  upserted {len(chunk)} variant rows (returned {len(returned)})")
        for r in returned:
            vin = car_order[i]
            variant_id_lookup[vin] = r["id"]
            i += 1
    print(f"  variant id map: {len(variant_id_lookup)}/{len(cars)}")

    # 4. vin_patterns
    vp_rows = build_vin_pattern_rows(cars, variant_id_lookup)
    print(f"\nUpserting vin_patterns ({len(vp_rows)})...")
    for chunk in _chunks(vp_rows, 50):
        sb.table("vin_patterns").upsert(chunk, on_conflict="vin_pattern").execute()
        print(f"  upserted {len(chunk)} vin_pattern rows")

    # 5. commonness_snapshots
    snap_rows = build_commonness_rows(cars, gen_id_lookup, variant_id_lookup)
    print(f"\nUpserting commonness_snapshots ({len(snap_rows)}; same-day dupes ignored)...")
    inserted = 0
    for chunk in _chunks(snap_rows, 100):
        resp = sb.table("commonness_snapshots").upsert(
            chunk,
            on_conflict="query_make,query_model,query_trim,year_min,year_max,as_of",
            ignore_duplicates=True,
        ).execute()
        n = len(getattr(resp, "data", []) or [])
        inserted += n
        print(f"  chunk size {len(chunk)}  new rows inserted: {n}")
    print(f"  commonness_snapshots: {inserted} new rows this run")

    print("\nDone.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
