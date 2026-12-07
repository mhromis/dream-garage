"""Second-pass live run.

Order (each stage preflights with one call, inspects, then batches):
  1. EPA: re-download the 3 fixed URLs (free).
  2. Marketcheck preflight: one call (Camry all-years) to confirm the
     response shape.
  3. Marketcheck batch: only the queries that failed or weren't attempted
     on the first pass (Cayman year_range, LS 400 x2, 7 retries of
     HTTP 429 failures, 3 remaining controls), plus up to 4 trim probes
     for M340i and Challenge Stradale.
  4. Anthropic AI estimate preflight: one call on a known car, inspect
     the response for cited URLs and parsed HP/weight fields.
  5. Anthropic AI estimate batch: one call per sample car (14 total).

Writes outputs/spike-3/collected_v2.json. Merged with v1 by the inventory
step; nothing is overwritten in place.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from . import ai_estimate, epa_tcl, marketcheck
from .budget import status
from .common import OUTPUT_DIR, env_status_line, ensure_dirs, load_web_env, mask_vin
from .sample import SampleCar, build_sample


# Queries that failed or were skipped on run 1 (from collected.json).
# (make, model, year, year_range) — exactly one of year / year_range non-None.
RETRY_QUEUE: list[tuple[str, str, int | None, tuple[int, int] | None]] = [
    # HTTP 429 failures on run 1 — retry these.
    ("BMW", "i8", None, None),                   # all_years
    ("TOYOTA", "FJ Cruiser", None, (2012, 2016)),
    ("VOLKSWAGEN", "Beetle", None, None),
    ("VOLKSWAGEN", "Beetle", None, (2011, 2015)),
    ("VOLKSWAGEN", "ID. Buzz", None, None),
    ("DODGE", "Viper", None, None),
    ("DODGE", "Viper", None, (2006, 2010)),
    ("TOYOTA", "Supra", None, None),
    # Not attempted on run 1 (daily cap hit mid-batch).
    ("PORSCHE", "Cayman", None, (2004, 2008)),
    ("LEXUS", "LS400", None, None),
    ("LEXUS", "LS400", None, (1995, 1999)),
    # Remaining controls (Camry all-years is the preflight; the other 3 run here).
    ("Toyota", "Camry", 2022, None),
    ("Honda", "Civic", None, None),
    ("Honda", "Civic", 2022, None),
]

# Up to 4 model-family / trim probes for the two zero-result models.
TRIM_PROBES: list[dict[str, Any]] = [
    {"make": "BMW",     "model": "3 Series", "year": 2021, "trim": "M340i"},
    {"make": "BMW",     "model": "3 Series", "year": 2021, "trim": None},  # family-level sanity
    {"make": "FERRARI", "model": "360",      "year": 2004, "trim": "Challenge Stradale"},
    {"make": "FERRARI", "model": "360",      "year": 2004, "trim": None},
]


def _print_plan(cars: list[SampleCar], env: dict[str, str | None]) -> None:
    print("=" * 60)
    print("SPIKE 3 SECOND-PASS PLAN")
    print("=" * 60)
    print(f"Sample: {len(cars)} unique VINs")
    print(f"Env: {env_status_line(env)}")
    s = status("marketcheck")
    print(f"Marketcheck today {s['callsToday']}/{s['dailyCap']}  month {s['callsThisMonth']}/{s['monthlyCap']}")
    s = status("anthropic")
    print(f"Anthropic    today {s['callsToday']}/{s['dailyCap']}  month {s['callsThisMonth']}/{s['monthlyCap']}")
    mc_count = 1 + len(RETRY_QUEUE) + len(TRIM_PROBES)  # +1 preflight
    print()
    print("Plan:")
    print("  EPA re-download: 3 files (free)")
    print(f"  Marketcheck:     1 preflight + {len(RETRY_QUEUE)} retries + {len(TRIM_PROBES)} trim probes = {mc_count} calls")
    print(f"  Anthropic:       1 preflight + {len(cars)} cars = {len(cars) + 1} calls")


def _mc_dump(r: marketcheck.CountResult) -> dict[str, Any]:
    return {
        "make": r.make, "model": r.model,
        "year": r.year, "year_range": list(r.year_range) if r.year_range else None,
        "num_found": r.num_found,
        "returned_make": r.returned_make, "returned_model": r.returned_model,
        "http_status": r.http_status, "error": r.error,
        "used_param_name": r.used_param_name,
    }


def run_epa() -> list[dict[str, Any]]:
    print("\n--- EPA re-download ---")
    out = []
    for y in (2019, 2023, 2025):
        r = epa_tcl.download_year(y)
        tag = "cached" if r.get("cached") else (f"{r.get('bytes',0)}B" if r.get("ok") else f"FAILED {r.get('reason')}")
        print(f"  {y}  {tag}")
        out.append(r)
    return out


def run_mc(live: bool) -> dict[str, Any]:
    print("\n--- Marketcheck preflight ---")
    preflight = marketcheck.count("Toyota", "Camry", dry_run=not live)
    pre = _mc_dump(preflight)
    print(f"  preflight: num_found={pre['num_found']} returned_make={pre['returned_make']} returned_model={pre['returned_model']} err={pre['error']}")
    if not live:
        return {"preflight": pre, "retries": [], "trim_probes": []}
    # Sanity gate: Camry all-years should be a large number; if the API
    # responded 200 with num_found >= 10000, we proceed. Otherwise stop
    # and let the caller inspect.
    if preflight.http_status != 200 or (preflight.num_found or 0) < 10000:
        print("  preflight did not clear sanity bar — halting MC batch")
        return {"preflight": pre, "halted": True}

    print("\n--- Marketcheck retries + probes ---")
    retries: list[dict[str, Any]] = []
    for make, model, year, year_range in RETRY_QUEUE:
        r = marketcheck.count(make, model, year=year, year_range=year_range, dry_run=False)
        retries.append(_mc_dump(r))

    probes: list[dict[str, Any]] = []
    for probe in TRIM_PROBES:
        r = marketcheck.count(probe["make"], probe["model"], year=probe["year"],
                              trim=probe["trim"], dry_run=False)
        probes.append({"probe_trim": probe["trim"], **_mc_dump(r)})

    return {"preflight": pre, "retries": retries, "trim_probes": probes}


def run_ai(cars: list[SampleCar], live: bool) -> dict[str, Any]:
    if not ai_estimate.available():
        return {"skipped": True, "reason": ai_estimate.unavailable_reason()}
    print("\n--- Anthropic preflight ---")
    # Preflight on a well-known car (BMW M340i) so we can eyeball the
    # response shape before spending the batch.
    pre_car = next((c for c in cars if c.make == "BMW" and c.model == "M340i"), cars[0])
    pre = ai_estimate.estimate(pre_car.vin, pre_car.year, pre_car.make, pre_car.model,
                               pre_car.trim, dry_run=not live)
    parsed = pre.get("parsed") or {}
    print(f"  preflight: {pre_car.year} {pre_car.make} {pre_car.model}")
    print(f"    hp={parsed.get('horsepower')} weight={parsed.get('curb_weight_lb')} "
          f"confidence={parsed.get('confidence')} urls={len(pre.get('cited_urls') or [])} "
          f"err={pre.get('error')} web_search_err={pre.get('web_search_error')}")

    if not live:
        return {"preflight": pre, "batch": {}}

    if pre.get("error") or pre.get("web_search_error"):
        print("  preflight failed — halting AI batch")
        return {"preflight": pre, "halted": True}

    print("\n--- Anthropic batch ---")
    batch: dict[str, Any] = {pre_car.vin: pre}
    for c in cars:
        if c.vin == pre_car.vin:
            continue
        r = ai_estimate.estimate(c.vin, c.year, c.make, c.model, c.trim, dry_run=False)
        p = r.get("parsed") or {}
        print(f"  {c.year} {c.make} {c.model}  hp={p.get('horsepower')} weight={p.get('curb_weight_lb')} "
              f"urls={len(r.get('cited_urls') or [])} err={r.get('error')}")
        batch[c.vin] = r
    return {"preflight": pre, "batch": batch}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--only", choices=["epa", "mc", "ai"], default=None,
                    help="Run only one stage.")
    args = ap.parse_args()

    env = load_web_env()
    cars = build_sample()
    _print_plan(cars, env)

    ensure_dirs(OUTPUT_DIR)

    out: dict[str, Any] = {}
    if args.only in (None, "epa"):
        out["epa"] = run_epa()
    if args.only in (None, "mc"):
        out["marketcheck"] = run_mc(args.live)
    if args.only in (None, "ai"):
        out["ai_estimate"] = run_ai(cars, args.live)

    path = OUTPUT_DIR / "collected_v2.json"
    path.write_text(json.dumps(out, indent=2, default=str), encoding="utf-8")
    print(f"\nwrote {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
