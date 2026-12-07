"""Spike 3 orchestrator.

Modes:
  --dry-run (default): prints the exact planned call count per provider,
                       downloads EPA TCL files (free), and exits. No paid
                       calls are made.
  --live:              performs Marketcheck count calls, Auto.dev /specs,
                       and (if ANTHROPIC_API_KEY is set) the AI estimate.
                       Every paid call reserves a slot in the budget guard.

Order of operations:
  1. Load environment via dotenv from web/.env.local (plus any shell env).
  2. Build the 14-car sample (free; from Spike 2 outputs + garage + fetched
     14th listing).
  3. Download EPA TCL for every needed year (free).
  4. (--live only) Marketcheck: 2 calls per unique (make,model) + 4 control
     calls (Camry all-years, Camry single year, Civic same shape). Year-
     range syntax is probed on the FIRST call; if it fails we fall back
     to single-year.
  5. (--live only) Auto.dev: one /specs/<vin> per unique VIN.
  6. (--live only, if ANTHROPIC_API_KEY set) AI estimate per unique VIN.
  7. Write a collected.json capturing everything for the inventory step.
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Any

from . import autodev, ai_estimate, epa_tcl, marketcheck
from .budget import status
from .common import (
    OUTPUT_DIR, env_status_line, ensure_dirs, load_web_env, mask_vin,
)
from .sample import SampleCar, build_sample, unique_models, model_years


CONTROL_MODELS = [("Toyota", "Camry"), ("Honda", "Civic")]
CONTROL_YEARS = {"Toyota Camry": 2022, "Honda Civic": 2022}  # arbitrary recent anchor


def plan(cars: list[SampleCar]) -> dict[str, Any]:
    models = unique_models(cars)
    years = model_years(cars)
    # 2 MC calls per unique model (all-years + year-window) + 2 per control
    mc_sample = 2 * len(models)
    mc_controls = 2 * len(CONTROL_MODELS)
    autodev_calls = len(cars)
    ai_calls = len(cars) if ai_estimate.available() else 0
    return {
        "unique_vins": len(cars),
        "unique_models": len(models),
        "model_years": years,
        "epa_files_to_download": years,
        "marketcheck_calls": mc_sample + mc_controls,
        "mc_sample_calls": mc_sample,
        "mc_control_calls": mc_controls,
        "autodev_calls": autodev_calls,
        "ai_estimate_calls": ai_calls,
        "ai_available": ai_estimate.available(),
    }


def _print_plan(p: dict[str, Any], env: dict[str, str | None]) -> None:
    print("=" * 60)
    print("SPIKE 3 DRY-RUN PLAN")
    print("=" * 60)
    print(f"Sample size:        {p['unique_vins']} unique VINs")
    print(f"Unique (make,model): {p['unique_models']}")
    print(f"Model years:        {p['model_years']}")
    print(f"EPA TCL files:      {len(p['epa_files_to_download'])} (free)")
    print()
    print("Paid-call plan:")
    print(f"  Marketcheck:  {p['marketcheck_calls']} calls")
    print(f"      sample (2 per model, {p['unique_models']} models): {p['mc_sample_calls']}")
    print(f"      controls (Camry + Civic, 2 each):               {p['mc_control_calls']}")
    print(f"      approved cap this session: ~40 (headroom {40 - p['marketcheck_calls']})")
    print(f"  Auto.dev:    {p['autodev_calls']} calls (/specs/<vin>, one per VIN)")
    print(f"      approved cap this session: ~15 (headroom {15 - p['autodev_calls']})")
    print(f"  AI estimate: {p['ai_estimate_calls']} calls "
          f"({'ANTHROPIC_API_KEY present' if p['ai_available'] else 'ANTHROPIC_API_KEY MISSING — will be skipped and reported'})")
    print()
    print(f"Env status: {env_status_line(env)}")
    print()
    print("Budget counters at start:")
    for prov in ("marketcheck", "autodev", "anthropic"):
        s = status(prov)
        print(f"  {prov:12s} today {s['callsToday']}/{s['dailyCap']}"
              f"   month {s['callsThisMonth']}/{s['monthlyCap']}")


def run_live(cars: list[SampleCar]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "mc_sample": [],
        "mc_controls": [],
        "autodev": {},
        "ai_estimate": {},
        "epa_match": {},
    }

    # ----- Marketcheck: probe year_range on the first call -----
    year_range_supported: bool | None = None
    models = unique_models(cars)
    # Keep the first probe narrow: all-years count for the first model.
    for i, (make, model) in enumerate(models):
        # All-years count.
        r_all = marketcheck.count(make, model, dry_run=False)
        out["mc_sample"].append({"kind": "all_years", **_mc_to_json(r_all)})

        # Year-window count. Use the first sample-car year that matches
        # this model as the anchor.
        anchor_year = _anchor_year(cars, make, model)
        if year_range_supported is None:
            r_range = marketcheck.count(make, model, year_range=(anchor_year - 2, anchor_year + 2), dry_run=False)
            if r_range.num_found is None or (r_range.http_status and r_range.http_status >= 400):
                year_range_supported = False
                # Fall back to single-year.
                r_window = marketcheck.count(make, model, year=anchor_year, dry_run=False)
                out["mc_sample"].append({"kind": "year_fallback", "note": "year_range probe failed",
                                         **_mc_to_json(r_window)})
            else:
                year_range_supported = True
                out["mc_sample"].append({"kind": "year_range", **_mc_to_json(r_range)})
        else:
            if year_range_supported:
                r_range = marketcheck.count(make, model, year_range=(anchor_year - 2, anchor_year + 2), dry_run=False)
                out["mc_sample"].append({"kind": "year_range", **_mc_to_json(r_range)})
            else:
                r_window = marketcheck.count(make, model, year=anchor_year, dry_run=False)
                out["mc_sample"].append({"kind": "year_fallback", **_mc_to_json(r_window)})

    # Controls
    for make, model in CONTROL_MODELS:
        r_all = marketcheck.count(make, model, dry_run=False)
        out["mc_controls"].append({"kind": "all_years", **_mc_to_json(r_all)})
        anchor = CONTROL_YEARS[f"{make} {model}"]
        if year_range_supported:
            r = marketcheck.count(make, model, year_range=(anchor - 2, anchor + 2), dry_run=False)
            out["mc_controls"].append({"kind": "year_range", **_mc_to_json(r)})
        else:
            r = marketcheck.count(make, model, year=anchor, dry_run=False)
            out["mc_controls"].append({"kind": "year_fallback", **_mc_to_json(r)})

    # ----- Auto.dev -----
    for car in cars:
        resp = autodev.specs(car.vin, dry_run=False)
        picked = autodev.pick_fields(resp.get("body"))
        out["autodev"][car.vin] = {"picked": picked, "cached": resp.get("cached"), "error": resp.get("error")}

    # ----- AI estimate -----
    if ai_estimate.available():
        for car in cars:
            r = ai_estimate.estimate(car.vin, car.year, car.make, car.model, car.trim, dry_run=False)
            out["ai_estimate"][car.vin] = r
    else:
        out["ai_skipped_reason"] = "ANTHROPIC_API_KEY missing — AI estimate step skipped"

    return out


def _anchor_year(cars: list[SampleCar], make: str, model: str) -> int:
    for c in cars:
        if c.make.upper() == make.upper() and c.model.upper() == model.upper():
            return c.year
    return 2020


def _mc_to_json(r: marketcheck.CountResult) -> dict[str, Any]:
    return {
        "make": r.make, "model": r.model,
        "year": r.year, "year_range": list(r.year_range) if r.year_range else None,
        "num_found": r.num_found,
        "returned_make": r.returned_make, "returned_model": r.returned_model,
        "http_status": r.http_status, "error": r.error,
        "used_param_name": r.used_param_name,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="Actually make paid calls.")
    ap.add_argument("--skip-epa", action="store_true", help="Skip EPA downloads.")
    args = ap.parse_args()

    env = load_web_env()
    cars = build_sample()
    p = plan(cars)
    _print_plan(p, env)

    ensure_dirs(OUTPUT_DIR)

    # EPA downloads are free; do them in both modes unless skipped.
    if not args.skip_epa:
        print()
        print("Downloading EPA Test Car List files…")
        results = epa_tcl.download_all(p["epa_files_to_download"])
        for r in results:
            if r.get("ok"):
                tag = "cached" if r.get("cached") else f"{r.get('bytes',0)}B"
                print(f"  {r['year']}  {tag}  -> {r['path']}")
            else:
                print(f"  {r['year']}  FAILED  {r.get('reason')}")

    if not args.live:
        print()
        print("DRY RUN only. Re-run with --live to make paid calls.")
        return 0

    # ----- Live -----
    # Confirmation banner: refuse to run if critical env is missing.
    missing = [k for k, v in env.items() if v is None and k in ("MARKETCHECK_API_KEY", "AUTODEV_API_KEY")]
    if missing:
        print(f"\nREFUSING --live: required env is missing: {missing}")
        return 2

    print()
    print("Running --live. All paid calls reserve against the budget guard.")
    collected = run_live(cars)
    out_path = OUTPUT_DIR / "collected.json"
    out_path.write_text(json.dumps(collected, indent=2, default=str), encoding="utf-8")
    print(f"wrote {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
