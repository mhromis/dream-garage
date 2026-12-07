"""Sequentially walk `links.txt`, fetch each listing and the providers that
can speak to it, and dump the raw results under outputs/spike-2/<idx>/.

Writes (per listing):
  page_meta.json          — status + extracted sections (json_ld, next_data_paths,
                            og+meta, VIN candidates, page title)
  page.html               — raw HTML (for forensic lookups; gitignored)
  intake.json             — response from our /api/intake endpoint, if reachable
  vpic_decode.json        — DecodeVinValuesExtended (ALL variables)
  recalls.json            — NHTSA recalls by make/model/year
  nhtsa_safety.json       — SafetyRatings (NCAP overall + per-trim)
  nhtsa_complaints.json   — complaintsByVehicle
  epa_options.xml         — EPA menu/options XML
  epa_vehicle.xml         — EPA /vehicle/<id> for the chosen id (if any)
  summary.json            — short per-listing summary written at the end

No full URLs are printed; only idx + host + masked VIN.
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path
from typing import Any

from .common import LINKS_FILE, ensure_output_root, listing_dir, polite_label
from .extract_page import extract_all
from . import providers

DELAY_BETWEEN_LINKS_SEC = 2.0


def read_links() -> list[str]:
    if not LINKS_FILE.exists():
        print(f"no links file at {LINKS_FILE}")
        return []
    out: list[str] = []
    for line in LINKS_FILE.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        out.append(s)
    return out


def _pick_vin(candidates: list[str]) -> str | None:
    if not candidates:
        return None
    # Prefer a single candidate; if many, return the first (the real page has
    # usually one actual VIN, the rest are tail-fragments of similar listings).
    return candidates[0]


def _pick_intake_vehicle(intake: dict[str, Any] | None) -> dict[str, Any]:
    """Pick year/make/model/trim/vin from an /api/intake response for the
    downstream NHTSA and EPA calls."""
    if not intake or "car" not in intake:
        return {}
    car = intake["car"] or {}
    def val(k: str) -> Any:
        v = car.get(k)
        return v.get("value") if isinstance(v, dict) else v
    return {
        "vin": car.get("vin"),
        "year": val("year"),
        "make": val("make"),
        "model": val("model"),
        "trim": val("trim"),
    }


def _pick_first_epa_id(body: str) -> int | None:
    """EPA /menu/options may return XML or JSON. Handle both."""
    if not body:
        return None
    m = re.search(r"<value>(\d+)</value>", body)
    if m:
        return int(m.group(1))
    m = re.search(r'"value"\s*:\s*"?(\d+)"?', body)
    return int(m.group(1)) if m else None


def process_one(idx: int, url: str) -> dict[str, Any]:
    dir_ = listing_dir(idx)

    # 1) Raw HTML
    print(polite_label(idx, url) + "  fetching page…", flush=True)
    try:
        page = providers.fetch_html(url)
    except Exception as e:
        print(polite_label(idx, url) + f"  fetch failed: {type(e).__name__}")
        (dir_ / "page_error.json").write_text(json.dumps({"error": type(e).__name__}))
        return {"idx": idx, "status": "fetch_failed"}

    (dir_ / "page.html").write_text(page["html"], encoding="utf-8")

    extracted = extract_all(page["html"])
    extracted["final_url_host"] = (page["final_url"].split("/")[2] if page["final_url"].startswith("http") else "")
    extracted["status"] = page["status"]
    extracted["redirects"] = page["redirects"]
    (dir_ / "page_meta.json").write_text(json.dumps(extracted, indent=2, default=str))

    # 2) Intake pipeline
    intake = providers.call_intake(url)
    if intake is not None:
        (dir_ / "intake.json").write_text(json.dumps(intake, indent=2, default=str))

    merged = _pick_intake_vehicle(intake)
    vin = merged.get("vin") or _pick_vin(extracted["vin_candidates"])
    year = merged.get("year")
    make = merged.get("make")
    model = merged.get("model")

    print(polite_label(idx, url, vin) + f"  vin={vin and vin[-6:]} year={year} make={make} model={model}", flush=True)

    # 3) NHTSA vPIC extended decode
    if vin and len(vin) == 17:
        try:
            v = providers.vpic_decode_extended(vin)
            (dir_ / "vpic_decode.json").write_text(json.dumps(v, indent=2, default=str))
        except Exception as e:
            (dir_ / "vpic_decode_error.json").write_text(json.dumps({"error": type(e).__name__}))

    # 4) NHTSA recalls + safety + complaints (need year/make/model)
    if year and make and model:
        try:
            (dir_ / "recalls.json").write_text(json.dumps(providers.vpic_recalls(make, model, int(year)), indent=2, default=str))
        except Exception as e:
            (dir_ / "recalls_error.json").write_text(json.dumps({"error": type(e).__name__}))
        time.sleep(0.5)
        try:
            (dir_ / "nhtsa_safety.json").write_text(json.dumps(providers.nhtsa_safety(int(year), make, model), indent=2, default=str))
        except Exception as e:
            (dir_ / "nhtsa_safety_error.json").write_text(json.dumps({"error": type(e).__name__}))
        time.sleep(0.5)
        try:
            (dir_ / "nhtsa_complaints.json").write_text(json.dumps(providers.nhtsa_complaints(make, model, int(year)), indent=2, default=str))
        except Exception as e:
            (dir_ / "nhtsa_complaints_error.json").write_text(json.dumps({"error": type(e).__name__}))

    # 5) EPA options + chosen vehicle
    if year and make and model:
        try:
            opts = providers.epa_options(int(year), make, model)
            (dir_ / "epa_options.xml").write_text(opts["xml"], encoding="utf-8")
            epa_id = _pick_first_epa_id(opts["xml"])
            if epa_id is not None:
                time.sleep(0.5)
                veh = providers.epa_vehicle(epa_id)
                (dir_ / "epa_vehicle.xml").write_text(veh["xml"], encoding="utf-8")
        except Exception as e:
            (dir_ / "epa_error.json").write_text(json.dumps({"error": type(e).__name__}))

    summary = {
        "idx": idx,
        "host": extracted.get("final_url_host"),
        "status": page["status"],
        "vin": vin,
        "year": year, "make": make, "model": model,
        "intake_ok": intake is not None and "car" in (intake or {}),
    }
    (dir_ / "summary.json").write_text(json.dumps(summary, indent=2, default=str))
    return summary


def main() -> int:
    ensure_output_root()
    links = read_links()
    if not links:
        print(f"no links to process; paste them into {LINKS_FILE}")
        return 1
    print(f"processing {len(links)} links")
    for i, url in enumerate(links, start=1):
        try:
            process_one(i, url)
        except Exception as e:
            print(f"[{i:02d}] unexpected error: {type(e).__name__}")
        if i < len(links):
            time.sleep(DELAY_BETWEEN_LINKS_SEC)
    print("done.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
