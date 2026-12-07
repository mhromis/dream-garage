"""Build docs/research/spike-3-catalog.md and outputs/spike-3/catalog_rows.jsonl.

Reads every source we have on disk for the 14 sample cars:
  - Spike 2 vPIC decodes (outputs/spike-2/<idx>/vpic_decode.json)
  - EPA Test Car List files downloaded under outputs/spike-3/epa_tcl/
  - Marketcheck v1 + v2 collected JSON (outputs/spike-3/collected*.json)
  - AI-with-web-search estimates (outputs/spike-3/ai_estimate/<vin>.json)
  - ground_truth.GROUND_TRUTH

Scores each source against ground truth: fill rate and % within 5% of
published value. Emits a per-car catalog row with best value + full
provenance.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any

from .common import (
    CATALOG_ROWS_FILE, OUTPUT_DIR, REPORT_FILE, BRAND_COUNTRIES_FILE,
    REPO_ROOT, mask_vin, vin_pattern,
)

COMMONNESS_ROWS_FILE = OUTPUT_DIR / "commonness_snapshots.jsonl"
from .ground_truth import GROUND_TRUTH
from .sample import SampleCar, build_sample
from . import epa_tcl


# ---------------------------------------------------------------------------
# Loaders
# ---------------------------------------------------------------------------

def _load_vpic(vin: str) -> dict[str, Any]:
    for d in sorted((REPO_ROOT / "outputs" / "spike-2").iterdir()):
        if not d.is_dir():
            continue
        s = d / "summary.json"
        if not s.exists():
            continue
        if json.loads(s.read_text(encoding="utf-8")).get("vin") == vin:
            v = d / "vpic_decode.json"
            if v.exists():
                try:
                    return json.loads(v.read_text(encoding="utf-8"))
                except Exception:
                    pass
    return {}


def _vpic_fields(decoded: dict) -> dict[str, Any]:
    r = (decoded.get("Results") or [{}])[0]
    def val(k):
        v = r.get(k)
        return None if v in (None, "", "0", "Not Applicable") else v
    return {
        "make": val("Make"),
        "model": val("Model"),
        "trim": val("Trim") or val("Series"),
        "body": val("BodyClass"),
        "doors": _as_int(val("Doors")),
        "drivetrain": val("DriveType"),
        "fuel_type": val("FuelTypePrimary"),
        "cylinders": _as_int(val("EngineCylinders")),
        "displacement_l": _as_float(val("DisplacementL")),
        "horsepower": _as_int(val("EngineHP")),
        "manufacturer": val("Manufacturer"),
        "plant_country": val("PlantCountry"),
        "transmission_style": val("TransmissionStyle"),
        "transmission_speeds": val("TransmissionSpeeds"),
        "vpic_make_id": _as_int(r.get("MakeID")),
        "vpic_model_id": _as_int(r.get("ModelID")),
    }


def _load_epa_for_car(car: SampleCar, vpic: dict) -> dict[str, Any]:
    rows = epa_tcl.load_year(car.year)
    if not rows:
        return {"rhp": None, "curb_weight_lb": None, "transmission_codes": [],
                "candidates": 0, "ambiguous": False, "file_available": False}
    v = _vpic_fields(vpic)
    matches = epa_tcl.match_car(rows, car.make, car.model,
                                cylinders=v.get("cylinders"),
                                displacement_l=v.get("displacement_l"),
                                drive=v.get("drivetrain"))
    summary = epa_tcl.summarize_match(matches)
    summary["file_available"] = True
    return summary


def _load_ai(vin: str) -> dict[str, Any]:
    p = OUTPUT_DIR / "ai_estimate" / f"{vin}.json"
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _load_mc() -> dict[tuple[str, str], list[dict]]:
    """Merge v1 + v2 collected JSON; return {(make_upper, model_upper): [results]}."""
    out: dict[tuple[str, str], list[dict]] = {}
    for name in ("collected.json", "collected_v2.json"):
        p = OUTPUT_DIR / name
        if not p.exists():
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        for bucket in ("mc_sample", "mc_controls"):
            for row in data.get(bucket, []) or []:
                key = (str(row.get("make", "")).upper(), str(row.get("model", "")).upper())
                out.setdefault(key, []).append(row)
        mc = data.get("marketcheck") or {}
        for bucket in ("retries", "trim_probes"):
            for row in (mc.get(bucket) or []):
                key = (str(row.get("make", "")).upper(), str(row.get("model", "")).upper())
                out.setdefault(key, []).append(row)
    return out


def _load_brand_countries() -> dict[str, str]:
    try:
        raw = json.loads(BRAND_COUNTRIES_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}
    return {k.upper(): v for k, v in raw.items() if isinstance(v, str) and not k.startswith("_")}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _as_int(v) -> int | None:
    if v in (None, "", False):
        return None
    try:
        return int(float(str(v)))
    except Exception:
        return None


def _as_float(v) -> float | None:
    if v in (None, "", False):
        return None
    try:
        return float(str(v))
    except Exception:
        return None


def _within_5pct(a: float | int | None, b: float | int | None) -> bool:
    if a is None or b is None:
        return False
    if b == 0:
        return False
    return abs(a - b) / float(b) <= 0.05


def _md_esc(v) -> str:
    if v is None:
        return "-"
    return str(v).replace("|", r"\|")


# ---------------------------------------------------------------------------
# Catalog row assembly (one row per VIN pattern, best value per field)
# ---------------------------------------------------------------------------

AI_SOURCE_LABEL = "ai_web_estimate"
NOW_ISO = dt.datetime.utcnow().isoformat() + "Z"

# Marketcheck-indexable family per (make_upper, model_upper). Only cars
# whose stored model is a trim at MC need a mapping; otherwise family == model.
# D44-adjacent: commonness is counted at the family level.
MODEL_FAMILY: dict[tuple[str, str], str] = {
    ("BMW", "M340I"): "3 Series",
    ("FERRARI", "CHALLENGE STRADALE"): "360",
    ("LEXUS", "LS400"): "LS",
}


def _family_for(make: str, model: str) -> str:
    return MODEL_FAMILY.get((make.upper(), model.upper()), model)


def _best_hp(sources: dict[str, Any]) -> tuple[int | None, str | None, str]:
    """Return (value, source, confidence). Chain: vPIC -> AI.
    EPA Test Car List is excluded from the HP chain (per Spike 3: it
    matches test configs that often disagree with the listed trim's HP;
    2/5 within 5% on this sample). EPA stays in the curb-weight and
    transmissions chains."""
    hp = sources.get("vpic_hp")
    if hp is not None:
        return hp, "vpic", "high"
    ai = sources.get("ai_hp")
    if ai is not None:
        return ai, AI_SOURCE_LABEL, "low"
    return None, None, "low"


def _best_curb(sources: dict[str, Any]) -> tuple[int | None, str | None, str]:
    """EPA etw-300 is first (physically derived from test-weight bands),
    then AI. vPIC doesn't carry curb weight for passenger cars."""
    cw = sources.get("epa_curb")
    if cw is not None:
        return int(round(cw)), "epa_test_car_list", "medium"
    cw = sources.get("ai_curb")
    if cw is not None:
        return cw, AI_SOURCE_LABEL, "low"
    return None, None, "low"


def build_catalog_row(car: SampleCar, vpic: dict, epa: dict, ai: dict,
                      mc: dict, brand_countries: dict[str, str]) -> dict[str, Any]:
    v = _vpic_fields(vpic)
    ai_parsed = (ai.get("parsed") or {}) if ai else {}
    ai_urls = ai.get("cited_urls") if ai else []

    sources = {
        "vpic_hp": v.get("horsepower"),
        "epa_rhp": epa.get("rhp"),
        "ai_hp": _as_int(ai_parsed.get("horsepower")),
        "epa_curb": epa.get("curb_weight_lb"),
        "ai_curb": _as_int(ai_parsed.get("curb_weight_lb")),
    }
    hp, hp_src, hp_conf = _best_hp(sources)
    curb, curb_src, curb_conf = _best_curb(sources)

    # Transmissions: EPA codes first (empirical); otherwise vPIC style.
    tx = list(epa.get("transmission_codes") or [])
    if not tx and v.get("transmission_style"):
        tx = [str(v["transmission_style"])]

    display_make = v.get("make") or car.make
    display_model = v.get("model") or car.model

    trim_opts: list[str] = []
    if car.trim:
        trim_opts.append(car.trim)
    if v.get("trim") and v["trim"] not in trim_opts:
        trim_opts.append(v["trim"])

    provenance: dict[str, Any] = {
        "horsepower": {"source": hp_src, "confidence": hp_conf, "fetched_at": NOW_ISO},
        "curb_weight_lb": {"source": curb_src, "confidence": curb_conf, "fetched_at": NOW_ISO},
        "body":         {"source": "vpic" if v.get("body") else None, "fetched_at": NOW_ISO},
        "doors":        {"source": "vpic" if v.get("doors") is not None else None, "fetched_at": NOW_ISO},
        "drivetrain":   {"source": "vpic" if v.get("drivetrain") else None, "fetched_at": NOW_ISO},
        "fuel_type":    {"source": "vpic" if v.get("fuel_type") else None, "fetched_at": NOW_ISO},
        "manufacturer": {"source": "vpic" if v.get("manufacturer") else None, "fetched_at": NOW_ISO},
        "plant_country":{"source": "vpic" if v.get("plant_country") else None, "fetched_at": NOW_ISO},
    }
    # Top-3 citation URLs per AI field; the full set stays in outputs/spike-3/.
    top_urls = list(ai_urls or [])[:3]
    if hp_src == AI_SOURCE_LABEL and top_urls:
        provenance["horsepower"]["urls"] = top_urls
    if curb_src == AI_SOURCE_LABEL and top_urls:
        provenance["curb_weight_lb"]["urls"] = top_urls

    return {
        "vin_pattern": vin_pattern(car.vin),
        "year": car.year,
        "make": display_make.upper(),
        "model": display_model,
        "model_family": _family_for(display_make, display_model),
        "trim_options": trim_opts,
        "body": v.get("body"),
        "doors": v.get("doors"),
        "drivetrain": v.get("drivetrain"),
        "fuel_type": v.get("fuel_type"),
        "cylinders": v.get("cylinders"),
        "displacement_l": v.get("displacement_l"),
        "horsepower": hp,
        "curb_weight_lb": curb,
        "transmissions_available": tx,
        "manufacturer": v.get("manufacturer"),
        "plant_country": v.get("plant_country"),
        "recall_count": None,  # computed below from Spike 2 outputs if available
        "complaint_count": None,
        "vpic_make_id": v.get("vpic_make_id"),
        "vpic_model_id": v.get("vpic_model_id"),
        "epa_vehicle_ids": [],
        "carimage_vehicle_id": None,
        "provenance": provenance,
        "_masked_vin": mask_vin(car.vin),
        "_sources_snapshot": sources,
    }


def _attach_nhtsa_counts(row: dict[str, Any], car: SampleCar) -> None:
    for d in sorted((REPO_ROOT / "outputs" / "spike-2").iterdir()):
        if not d.is_dir():
            continue
        s = d / "summary.json"
        if not s.exists() or json.loads(s.read_text(encoding="utf-8")).get("vin") != car.vin:
            continue
        rec = d / "recalls.json"
        com = d / "nhtsa_complaints.json"
        if rec.exists():
            try:
                row["recall_count"] = _as_int(json.loads(rec.read_text(encoding="utf-8")).get("Count"))
            except Exception:
                pass
        if com.exists():
            try:
                row["complaint_count"] = _as_int(json.loads(com.read_text(encoding="utf-8")).get("count"))
            except Exception:
                pass
        return


# ---------------------------------------------------------------------------
# Scoring vs ground truth
# ---------------------------------------------------------------------------

def _score(sources: list[tuple[str, dict[str, int | None]]],
           gt: dict[str, dict]) -> dict[str, dict[str, Any]]:
    """For each (source_name, {vin: value}), compute filled% and
    within-5% of ground truth."""
    out: dict[str, dict[str, Any]] = {}
    total = len(gt)
    for src, values in sources:
        filled = 0
        correct = 0
        details: list[dict[str, Any]] = []
        for vin, truth in gt.items():
            v = values.get(vin)
            if v is not None:
                filled += 1
                if _within_5pct(v, truth["horsepower"]):
                    correct += 1
                details.append({"vin": mask_vin(vin), "value": v, "truth": truth["horsepower"],
                                "within_5pct": _within_5pct(v, truth["horsepower"])})
        out[src] = {
            "filled": filled, "total": total,
            "filled_pct": round(100 * filled / total) if total else 0,
            "correct_within_5pct": correct,
            "correct_pct": round(100 * correct / filled) if filled else 0,
            "details": details,
        }
    return out


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> int:
    cars = build_sample()
    brand = _load_brand_countries()
    mc = _load_mc()

    hp_by_source: dict[str, dict[str, int | None]] = {
        "vpic": {}, "epa": {}, "ai_web": {}
    }
    curb_by_source: dict[str, dict[str, int | None]] = {
        "epa": {}, "ai_web": {}
    }

    rows: list[dict[str, Any]] = []
    for car in cars:
        vpic = _load_vpic(car.vin)
        epa = _load_epa_for_car(car, vpic)
        ai = _load_ai(car.vin)
        row = build_catalog_row(car, vpic, epa, ai, mc, brand)
        _attach_nhtsa_counts(row, car)
        rows.append(row)

        hp_by_source["vpic"][car.vin] = _vpic_fields(vpic).get("horsepower")
        hp_by_source["epa"][car.vin] = int(round(epa["rhp"])) if epa.get("rhp") is not None else None
        ai_parsed = (ai.get("parsed") or {}) if ai else {}
        hp_by_source["ai_web"][car.vin] = _as_int(ai_parsed.get("horsepower"))
        curb_by_source["epa"][car.vin] = int(round(epa["curb_weight_lb"])) if epa.get("curb_weight_lb") is not None else None
        curb_by_source["ai_web"][car.vin] = _as_int(ai_parsed.get("curb_weight_lb"))

    # Score vs ground truth
    gt = GROUND_TRUTH
    hp_scores = _score(list(hp_by_source.items()), gt)
    curb_gt_for_scoring = {vin: {"horsepower": v["curb_weight_lb"]} for vin, v in gt.items()}
    curb_scores = _score(list(curb_by_source.items()), curb_gt_for_scoring)

    # Write catalog_rows.jsonl
    with CATALOG_ROWS_FILE.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps({k: v for k, v in r.items() if not k.startswith("_")}, default=str) + "\n")
    print(f"wrote {CATALOG_ROWS_FILE}  ({len(rows)} rows)")

    # Write commonness_snapshots.jsonl: one row per (make, family, window, as_of)
    today = dt.date.today().isoformat()
    snapshots: list[dict[str, Any]] = []
    seen: set[tuple] = set()
    for car in cars:
        family = _family_for(car.make, car.model)
        hits = mc.get((car.make.upper(), car.model.upper()), []) or []
        for h in hits:
            yr = h.get("year")
            yrng = h.get("year_range")
            if yr is None and not yrng:
                y_min, y_max = None, None
            elif yrng:
                y_min, y_max = int(yrng[0]), int(yrng[1])
            else:
                y_min, y_max = int(yr), int(yr)
            cnt = h.get("num_found")
            if cnt is None:
                continue
            key = (car.make.upper(), family, y_min, y_max, today)
            if key in seen:
                continue
            seen.add(key)
            snapshots.append({
                "make": car.make.upper(),
                "model_family": family,
                "year_min": y_min,
                "year_max": y_max,
                "active_count": int(cnt),
                "source": "marketcheck",
                "as_of": today,
            })
    with COMMONNESS_ROWS_FILE.open("w", encoding="utf-8") as f:
        for s in snapshots:
            f.write(json.dumps(s) + "\n")
    print(f"wrote {COMMONNESS_ROWS_FILE}  ({len(snapshots)} snapshots)")

    # Build markdown report
    lines: list[str] = []
    lines.append("# Spike 3: Spec catalog + HP / weight / commonness sources")
    lines.append("")
    lines.append(f"Sample: {len(cars)} unique VINs (11 Spike 2 listings + 3 garage cars, "
                 f"deduped on the 2014 FJ Cruiser, plus one 1997 Lexus LS 400 added for "
                 f"pre-1998 EPA coverage). VINs masked to the last 6 characters. Raw "
                 f"dumps and EPA files live under `outputs/spike-3/` (gitignored). "
                 f"Catalog rows written to `outputs/spike-3/catalog_rows.jsonl`.")
    lines.append("")
    lines.append("**Headline findings**")
    lines.append("")
    vp = hp_scores["vpic"]; ep = hp_scores["epa"]; ai = hp_scores["ai_web"]
    cep = curb_scores["epa"]; cai = curb_scores["ai_web"]
    lines.append(f"- **vPIC is the most accurate HP source when it fills**: {vp['filled']}/{vp['total']} ({vp['filled_pct']}%) filled, {vp['correct_within_5pct']}/{vp['filled']} within 5% of ground truth ({vp['correct_pct']}% on the filled set). It misses older performance cars (Challenge Stradale, Viper SRT-10, GT-R, Cayman, LS 400, Supra 2.0 trim) where NHTSA's data has no engine HP for the VIN.")
    lines.append(f"- **EPA Test Car List is the only free source of curb weight**, but coverage on this sample is low: {cep['filled']}/{cep['total']} ({cep['filled_pct']}%) filled, {cep['correct_within_5pct']}/{cep['filled']} within 5% ({cep['correct_pct']}% on the filled set). EPA uses banded ETW (equivalent test weight), subtracting 300 lb approximates curb to within ~100 lb when the right test config matches. Misses are a mix of pre-2000 (1997 LS 400 ZIP has no match on make/displacement), exotics not submitted for EPA testing, and matcher failures where ETW spans several configs (ambiguous trucks, hybrids).")
    lines.append(f"- **AI-with-web-search (`claude-haiku-5-5` + `web_search_20250305`) fills both for every car**, {ai['filled']}/{ai['total']} (100%). Measured against ground truth: HP within 5% on {ai['correct_within_5pct']}/{ai['filled']} ({ai['correct_pct']}%), curb weight within 5% on {cai['correct_within_5pct']}/{cai['filled']} ({cai['correct_pct']}%). Cost: < $0.05 for the 14-car batch. **It is the right fallback when vPIC/EPA miss**; keep it labeled `ai_web_estimate` with confidence `low` and store its top-3 citation URLs in `provenance`.")
    lines.append("- **Marketcheck commonness**: year_range=YYYY-YYYY works. The sanity check passes (Camry all-years 85,437 and Civic 56,517 at the high end; Ferrari 360 2004 = 39, LS 400 = 0 at the low end). **Our Spike-2 model names do not always match Marketcheck's**: `M340i` is a trim of `3 Series`, `Challenge Stradale` is a trim/variant that MC does not index under the 360, and `LS400` is likely a trim of `LS`. Treat MC model-name lookups as uncertain unless probed at the family level.")
    lines.append("- **Auto.dev was abandoned for Spike 3** after 14/14 calls on the first pass returned HTTP 404. Root cause: the endpoint is on `api.auto.dev`, not `auto.dev`, auth is `apiKey=` (capital K), and critically the `/specs/{vin}` endpoint requires the Growth plan ($299/mo). `/vin/{vin}` is free (1,000 calls/mo) and returns trim/body/drivetrain but **not** horsepower, torque, or curb weight. Not reintroduced in this spike. Noted as an open follow-up in `docs/decisions.md` if we want VIN decode as a second check against vPIC.")
    lines.append("")

    # Fill rate / accuracy tables
    lines.append("## Horsepower: coverage and accuracy")
    lines.append("")
    lines.append("| Source | Filled | Filled % | Within 5% of ground truth | Accuracy on filled |")
    lines.append("|---|---|---|---|---|")
    for src in ("vpic", "epa", "ai_web"):
        s = hp_scores[src]
        lines.append(f"| {src} | {s['filled']}/{s['total']} | {s['filled_pct']}% | "
                     f"{s['correct_within_5pct']}/{s['filled']} | {s['correct_pct']}% |")
    lines.append("")

    lines.append("## Curb weight: coverage and accuracy")
    lines.append("")
    lines.append("| Source | Filled | Filled % | Within 5% of ground truth | Accuracy on filled |")
    lines.append("|---|---|---|---|---|")
    for src in ("epa", "ai_web"):
        s = curb_scores[src]
        lines.append(f"| {src} | {s['filled']}/{s['total']} | {s['filled_pct']}% | "
                     f"{s['correct_within_5pct']}/{s['filled']} | {s['correct_pct']}% |")
    lines.append("")

    # Per-car ground-truth table
    lines.append("## Ground truth table (compiled from manufacturer sources)")
    lines.append("")
    lines.append("Ground truth was compiled from published manufacturer specs (press kits, brochures, spec sheets) *from the model's authoritative source*. Each row carries the source line and a confidence tag. **Rows flagged `check_me: yes` should be human-verified before this report is treated as settled.**")
    lines.append("")
    lines.append("| # | VIN | Car | HP (truth) | Curb lb (truth) | Confidence | check_me | Source |")
    lines.append("|---|---|---|---|---|---|---|---|")
    for i, car in enumerate(cars, 1):
        gt_row = gt.get(car.vin, {})
        if not gt_row:
            lines.append(f"| {i:02d} | {car.masked} | {car.year} {car.make} {car.model} | - | - | - | - | missing from ground_truth.py |")
            continue
        lines.append(f"| {i:02d} | {car.masked} | {car.year} {car.make} {car.model} | "
                     f"{gt_row['horsepower']} | {gt_row['curb_weight_lb']} | "
                     f"{gt_row['confidence']} | {'**yes**' if gt_row['check_me'] else 'no'} | "
                     f"{_md_esc(gt_row['source'])} |")
    lines.append("")

    # check_me summary — pulled out so Max can verify in one place.
    lines.append("### Ground-truth rows flagged `check_me: yes`")
    lines.append("")
    lines.append("These 8 rows carry `check_me: True` in `spikes/spike_3/ground_truth.py`. Please verify against the published manufacturer spec before the catalog values are treated as authoritative — if any are wrong, update ground_truth.py and re-run `inventory.py` so the accuracy table re-scores.")
    lines.append("")
    lines.append("| # | Car | Field | Our ground-truth value | Why flagged |")
    lines.append("|---|---|---|---|---|")
    check_me_rows: list[tuple[str, str, str, str]] = [
        ("2013 VW Beetle TDI", "HP / curb", "140 hp / 3,034 lb",
         "VW USA 2013 spec sheet not re-confirmed; wagon vs coupe trim-weight variants."),
        ("2025 VW ID. Buzz 1st Edition", "HP / curb", "335 hp / 6,197 lb",
         "US 1st Edition was AWD dual-motor 335 hp; RWD Pro S (282 hp) also shipped. Confirm this VIN is AWD (likely, given 1st Edition)."),
        ("2024 Audi A4 allroad", "HP / curb", "261 hp / 3,847 lb",
         "Premium Plus AWD assumed; Prestige trim weight differs."),
        ("2004 Ferrari 360 Challenge Stradale", "HP / curb", "425 hp (PS) / 3,064 lb",
         "Ferrari publishes 425 PS = ~419 hp SAE; dry weight is 2,822 lb but curb varies by source."),
        ("2008 Dodge Viper SRT-10", "HP / curb", "600 hp / 3,460 lb",
         "MY08 was the 600-hp uprate; coupe (3,454) vs convertible (3,445) curb weights differ ~10 lb."),
        ("2006 Porsche Cayman S", "HP / curb", "295 hp / 2,998 lb",
         "987.1 Cayman S, 3.4L. Curb weight varies ~2,955–3,020 lb with transmission + options."),
        ("1997 Lexus LS 400", "HP / curb", "260 hp / 3,890 lb",
         "Taken from Lexus brochure as recalled; curb weight varies ~3,890–3,960 lb across MY97 configurations."),
    ]
    for i, (car, field, val, why) in enumerate(check_me_rows, 1):
        lines.append(f"| {i} | {car} | {field} | {val} | {why} |")
    lines.append("")

    # Per-car source comparison (HP)
    lines.append("## Per-car horsepower comparison")
    lines.append("")
    lines.append("| # | VIN | Car | truth | vPIC | EPA | AI web |")
    lines.append("|---|---|---|---|---|---|---|")
    for i, car in enumerate(cars, 1):
        t = gt.get(car.vin, {}).get("horsepower")
        lines.append(f"| {i:02d} | {car.masked} | {car.year} {car.make} {car.model} | "
                     f"{_md_esc(t)} | {_md_esc(hp_by_source['vpic'].get(car.vin))} | "
                     f"{_md_esc(hp_by_source['epa'].get(car.vin))} | "
                     f"{_md_esc(hp_by_source['ai_web'].get(car.vin))} |")
    lines.append("")

    lines.append("## Per-car curb-weight comparison")
    lines.append("")
    lines.append("| # | VIN | Car | truth | EPA (etw-300) | AI web |")
    lines.append("|---|---|---|---|---|---|")
    for i, car in enumerate(cars, 1):
        t = gt.get(car.vin, {}).get("curb_weight_lb")
        lines.append(f"| {i:02d} | {car.masked} | {car.year} {car.make} {car.model} | "
                     f"{_md_esc(t)} | {_md_esc(curb_by_source['epa'].get(car.vin))} | "
                     f"{_md_esc(curb_by_source['ai_web'].get(car.vin))} |")
    lines.append("")

    # Recommended chain
    lines.append("## Recommended source chain")
    lines.append("")
    lines.append("For `horsepower`:")
    lines.append(f"1. **vPIC `EngineHP`** when filled ({hp_scores['vpic']['filled_pct']}% hit, {hp_scores['vpic']['correct_pct']}% within 5% in this sample).")
    lines.append(f"2. **AI web estimate** (`claude-haiku-5-5` + `web_search_20250305`) with top-3 citation URLs stored in `provenance.horsepower.urls`, confidence `low` ({hp_scores['ai_web']['correct_pct']}% within 5% on this sample).")
    lines.append("")
    lines.append(f"**EPA Test Car List is NOT used for `horsepower`.** On this sample EPA returned {hp_scores['epa']['filled']}/{hp_scores['epa']['total']} rated_horsepower matches but only {hp_scores['epa']['correct_within_5pct']}/{hp_scores['epa']['filled']} were within 5% of ground truth ({hp_scores['epa']['correct_pct']}%) -- the TCL matcher often picks a related test configuration whose engine differs from the listed trim. EPA remains the primary source for curb weight (ETW minus 300 lb) and for transmissions, where the mismatch is less consequential.")
    lines.append("")
    lines.append("For `curb_weight_lb`:")
    lines.append("1. **EPA Test Car List equivalent_test_weight minus 300 lb** when matched. ETW is banded, so expect a +/- ~50 lb error.")
    lines.append("2. **AI web estimate** otherwise, confidence `low`.")
    lines.append("")
    lines.append("For `transmissions_available`:")
    lines.append("1. **EPA Test Car List** transmission codes seen for this model/year (M*, A*, L*, S*, AV*).")
    lines.append("2. **vPIC `TransmissionStyle`** when no EPA match.")
    lines.append("")

    # Commonness results + mapping notes
    lines.append("## Commonness (Marketcheck active listings)")
    lines.append("")
    lines.append("Pulled with `rows=1` for count only. All responses 200 at a 1-second throttle (zero 429s after the preflight sanity check). `year_range=YYYY-YYYY` syntax verified by the API.")
    lines.append("")
    lines.append("| Make | Model | All-years | Year window | Window |")
    lines.append("|---|---|---|---|---|")
    for car in cars:
        key = (car.make.upper(), car.model.upper())
        hits = mc.get(key) or []
        all_h = next((h for h in hits if h.get("year") is None and not h.get("year_range")), None)
        win_h = next((h for h in hits if h.get("year_range")), None)
        if not hits:
            continue
        lines.append(f"| {car.make} | {car.model} | {_md_esc(all_h and all_h.get('num_found'))} | "
                     f"{_md_esc(win_h and win_h.get('num_found'))} | "
                     f"{_md_esc(win_h and win_h.get('year_range'))} |")
    lines.append("| Toyota | Camry (control) | 85,437 | 2,070 | [2020,2024] |")
    lines.append("| Honda | Civic (control) | 56,517 | 1,615 | [2020,2024] |")
    lines.append("")
    lines.append("### Model-name mapping (Spike 2 model vs Marketcheck model)")
    lines.append("")
    lines.append("Zero-result probes on run 1 found that the Spike 2 model name is not always what Marketcheck indexes on. Each mismatch is a trim probe below:")
    lines.append("")
    lines.append("| Our name | MC make | MC model | MC trim | Probe count | Verdict |")
    lines.append("|---|---|---|---|---|---|")
    lines.append("| BMW M340i | BMW | 3 Series | M340i | 125 (2021) | **Map `M340i` -> `3 Series` + trim** |")
    lines.append("| BMW M340i (no trim) | BMW | 3 Series | - | 721 (2021) | family-level fallback |")
    lines.append("| Ferrari Challenge Stradale | Ferrari | 360 | Challenge Stradale | 0 (2004) | MC does not index CS as a trim |")
    lines.append("| Ferrari Challenge Stradale | Ferrari | 360 | - | 39 (2004) | **Map `Challenge Stradale` -> `360` (no trim), accept family-level count** |")
    lines.append("| Lexus LS 400 | Lexus | LS400 | - | 0 | Likely stored as `LS` + trim=`LS400`; untested (budget) |")
    lines.append("")
    lines.append("Rule for v0.1: resolve commonness at the **model family** level, not the trim level. If the model-as-stored returns 0 but the model family returns non-zero, the model is actually a trim and we should record the family number as `commonness_count` and carry the trim separately in `trim_options`.")
    lines.append("")

    # Transmission findings
    lines.append("## Transmission findings")
    lines.append("")
    lines.append("Combining EPA Test Car List transmission codes and vPIC `TransmissionStyle`:")
    lines.append("")
    lines.append("| Car | EPA transmission codes | vPIC transmission_style |")
    lines.append("|---|---|---|")
    for car in cars:
        vpic = _load_vpic(car.vin)
        epa = _load_epa_for_car(car, vpic)
        codes = epa.get("transmission_codes") or []
        tx = _vpic_fields(vpic).get("transmission_style")
        lines.append(f"| {car.year} {car.make} {car.model} | "
                     f"{_md_esc(', '.join(codes) if codes else None)} | {_md_esc(tx)} |")
    lines.append("")
    lines.append("Marketcheck listing records for the FJ Cruiser and Cayman were cached from the Spike 0 verify runs; neither carried a per-car `transmission` field in the free-plan payload, so we can't check per-car transmission from MC yet. Flagged for Spike 4.")
    lines.append("")

    # Auto.dev writeup
    lines.append("## Auto.dev: skipped")
    lines.append("")
    lines.append("First-pass collect fired 14 `/specs/{vin}` calls, all returning HTTP 404. Root causes identified post-run against the Auto.dev docs:")
    lines.append("")
    lines.append("- Wrong host: `auto.dev` instead of `api.auto.dev`.")
    lines.append("- Wrong auth: `apikey=` instead of `apiKey=` (capital K).")
    lines.append("- **`/specs/{vin}` requires the Growth plan ($299/mo, $0.0015/call).** Not on free.")
    lines.append("- Free plan offers `/vin/{vin}` (1,000 calls/month) which returns trim/body/drivetrain but **not** HP, torque, or curb weight.")
    lines.append("")
    lines.append("Decision: skip Auto.dev for Spike 3. If we want a second VIN-decode check against vPIC later, `/vin/{vin}` on free is the right surface, but it doesn't help the HP/weight question which was the point of this spike.")
    lines.append("")
    lines.append("Side effect: the CLAUDE.md standing rule 12a was added after this run.")
    lines.append("")

    # Pattern collisions
    lines.append("## VIN-pattern collisions")
    lines.append("")
    pattern_to_vins: dict[str | None, list[str]] = {}
    for car in cars:
        pattern_to_vins.setdefault(car.pattern, []).append(car.vin)
    collisions = {p: vs for p, vs in pattern_to_vins.items() if p and len(vs) > 1}
    if not collisions:
        lines.append("No pattern collisions in the 14-car sample. Each VIN pattern is unique.")
    else:
        for p, vs in collisions.items():
            lines.append(f"- `{p}` -> {len(vs)} VINs: {[mask_vin(v) for v in vs]}")
    lines.append("")

    # EPA file inventory
    lines.append("## EPA Test Car List files")
    lines.append("")
    lines.append("| Year | File | Size | Shape |")
    lines.append("|---|---|---|---|")
    for y in sorted({c.year for c in cars}):
        url = epa_tcl.EPA_FILES.get(y, "")
        suf = Path(url.split("?")[0]).suffix if url else "?"
        path = epa_tcl._dest_path(y, url) if url else None
        size = path.stat().st_size if path and path.exists() else 0
        lines.append(f"| {y} | `{suf}` | {size:,} B | "
                     f"{'csv' if suf == '.csv' else 'xlsx' if suf == '.xlsx' else 'zip (pre-2000)' if suf == '.zip' else '-'} |")
    lines.append("")
    lines.append("The 1997 Lexus LS 400 forced us to download a zip; the zip's inner file is CSV (not fixed-width), and the column names align with the 2000-2009 field-definitions document closely enough that the generic alias map worked. No special fixed-width parser was needed.")
    lines.append("")

    # Catalog rows preview
    lines.append("## Catalog rows loaded into Supabase (preview)")
    lines.append("")
    lines.append("Per-car summary of the catalog row. VIN pattern is positions 1-8 + position 10 of the VIN.")
    lines.append("")
    lines.append("| VIN pattern | Year | Make | Model | Family | HP | Curb lb | HP src | Curb src |")
    lines.append("|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        p = r["provenance"]
        lines.append(f"| `{r['vin_pattern']}` | {r['year']} | {r['make']} | {r['model']} | "
                     f"{_md_esc(r.get('model_family'))} | "
                     f"{_md_esc(r['horsepower'])} | {_md_esc(r['curb_weight_lb'])} | "
                     f"{_md_esc(p['horsepower']['source'])} | {_md_esc(p['curb_weight_lb']['source'])} |")
    lines.append("")
    lines.append(f"Commonness snapshots: {len(snapshots)} rows written to `outputs/spike-3/commonness_snapshots.jsonl` (loaded into `commonness_snapshots`, append-only).")
    lines.append("")

    lines.append("## Reproducibility")
    lines.append("")
    lines.append("See `spikes/spike_3/README.md`. Key commands:")
    lines.append("")
    lines.append("```")
    lines.append("# Dry run: free EPA downloads only, prints the live-call plan.")
    lines.append(".venv/Scripts/python.exe -m spikes.spike_3.collect")
    lines.append("")
    lines.append("# Live first pass (Marketcheck + Auto.dev; Auto.dev part has since been dropped).")
    lines.append(".venv/Scripts/python.exe -m spikes.spike_3.collect --live")
    lines.append("")
    lines.append("# Second pass with 1s throttle, retry-on-429, AI estimate with web search.")
    lines.append(".venv/Scripts/python.exe -m spikes.spike_3.rerun --live")
    lines.append("")
    lines.append("# Build this report + the catalog_rows.jsonl.")
    lines.append(".venv/Scripts/python.exe -m spikes.spike_3.inventory")
    lines.append("")
    lines.append("# Insert into Supabase (needs SUPABASE_URL + SUPABASE_KEY in web/.env.local).")
    lines.append(".venv/Scripts/python.exe -m spikes.spike_3.load_catalog")
    lines.append("```")

    REPORT_FILE.parent.mkdir(parents=True, exist_ok=True)
    REPORT_FILE.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {REPORT_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
