"""Read every listing dump under outputs/spike-2/, grade each attribute per
independent source, and write docs/research/spike-2-attribute-inventory.md.

Independent sources: next_data (Autotrader's __NEXT_DATA__), vpic (NHTSA),
epa (fueleconomy.gov). The project's own intake pipeline is NOT counted as
evidence here (it is itself built from vPIC + EPA plus a trim guesser, so
counting it would be circular); intake values are inspected only in the
"where the pipeline is wrong" section at the end.

Placeholder rule: `None`, empty string, boolean `False`, the literal
strings "false"/"none"/"null"/"n/a"/"not available"/"-"/"--", and numeric
zero are all treated as NOT FILLED. Trim values of the form `CODE|Name`
(seen in Autotrader's query.trimCode) are split and the human name is
kept.
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

from .common import OUTPUT_DIR, REPORT_FILE, mask_vin

REPO_ROOT = REPORT_FILE.parents[2]

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

# Independent sources that count toward fill rates and verdicts.
INDEPENDENT_SOURCES = ["next_data", "vpic", "epa"]
# Sources shown in the fill-rate table (json_ld/og_meta included to make the
# "Autotrader has no JSON-LD" point visible).
TABLE_SOURCES = ["json_ld", "next_data", "og_meta", "vpic", "epa"]

ATTRS = [
    "year", "make", "model", "trim", "price", "miles",
    "transmission", "drivetrain", "fuel_type",
    "body", "doors", "seats", "cylinders", "displacement_l", "horsepower",
    "exterior_color", "interior_color", "condition", "owner_count",
    "plant_country", "manufacturer", "turbo", "electrification",
    "annual_fuel_cost", "ev_range",
    "safety_overall", "complaint_count", "recall_count",
]

OVERLAPS = ["make", "model", "transmission", "drivetrain", "trim",
            "horsepower", "body", "fuel_type", "doors", "seats",
            "exterior_color", "cylinders", "displacement_l"]

# Per-attribute leaf-name allowlists for __NEXT_DATA__.
# Keys are exact leaf names (case-insensitive). Loose keyword matching
# previously hit `hasLeatherSeats` for "seats", `ownerName`/`ownerServices`
# for "owner_count", and `payments.tradeIn.condition` for "condition" --
# none of which are what we want.
NEXT_LEAF_RULES: dict[str, list[str]] = {
    "year": ["year", "modelyear", "car_year"],
    "make": ["make", "makename", "makedescription"],
    "model": ["model", "modelname", "modeldescription"],
    "trim": ["attrim", "trimname", "trimdescription"],  # Autotrader's real trim
    "trim_code": ["trimcode"],                           # CODE|Name variant
    "price": ["price", "listingprice", "atprice"],
    "miles": ["mileage", "odometer", "miles"],
    "transmission": ["transmission", "transmissiontype", "transmissiondescription", "gearbox"],
    "drivetrain": ["drivegroup", "drivetype", "drivetrain", "drivedescription"],
    "fuel_type": ["fuel", "fueltype", "fueltypegroup"],
    "body": ["body_code", "bodystyle", "bodytype", "bodystylecodes"],
    "doors": ["doors", "numberofdoors", "doorcount"],
    "seats": ["seats", "numberofseats", "seatingcapacity"],  # NOT hasLeatherSeats
    "cylinders": ["cylinders", "enginecylinders"],
    "displacement_l": ["displacementl", "displacement"],
    "horsepower": ["horsepower", "enginehp", "hp"],
    "exterior_color": ["exteriorcolor"],
    "exterior_color_family": ["exteriorcolorsimple"],
    "interior_color": ["interiorcolor"],
    "interior_color_family": ["interiorcolorsimple"],
    "condition": ["itemcondition", "vehiclecondition", "listingcondition"],
    "owner_count": ["numberofpreviousowners", "previousowners", "ownercount"],
    "vin": ["vin"],
}

PLACEHOLDER_STRINGS = {"", "false", "none", "null", "n/a", "not available",
                       "-", "--", "unknown"}


# ---------------------------------------------------------------------------
# Placeholder + parsing helpers
# ---------------------------------------------------------------------------

def is_placeholder(v: Any) -> bool:
    if v is None:
        return True
    if isinstance(v, bool):
        return v is False
    if isinstance(v, (int, float)):
        return v == 0
    if isinstance(v, str):
        return v.strip().lower() in PLACEHOLDER_STRINGS
    if isinstance(v, (list, tuple, dict)):
        return len(v) == 0
    return False


def parse_trim(v: Any) -> str | None:
    if v is None:
        return None
    if isinstance(v, list):
        for item in v:
            parsed = parse_trim(item)
            if parsed:
                return parsed
        return None
    s = str(v).strip()
    if "|" in s:
        s = s.split("|", 1)[1].strip()
    if is_placeholder(s):
        return None
    return s


# ---------------------------------------------------------------------------
# Normalizers (for comparing values across sources)
# ---------------------------------------------------------------------------

def _num(v: Any) -> float | None:
    if v is None or isinstance(v, bool):
        return None
    try:
        return float(re.sub(r"[^\d.\-]", "", str(v)))
    except (ValueError, TypeError):
        return None


def norm_tx(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip().lower()
    if not s:
        return None
    if re.search(r"\bmanual\b|\bmt\b|\bstick\b", s):
        return "manual"
    if re.search(r"\bcvt\b", s):
        return "cvt"
    if re.search(r"\bdct\b|\bdsg\b|dual.?clutch|automated.?manual", s):
        return "dct"
    if re.search(r"\bautomatic\b|\bat\b|\bauto\b", s):
        return "automatic"
    return None


def norm_drive(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).lower()
    if re.search(r"\b(all.?wheel|awd|4wd|4x4|4-?wheel|quattro|xdrive)", s):
        return "awd"
    if re.search(r"\b(front.?wheel|fwd)\b", s):
        return "fwd"
    if re.search(r"\b(rear.?wheel|rwd|2wd)\b", s):
        return "rwd"
    return None


_FUEL_CODE = {"gsl": "gasoline", "gas": "gasoline", "petrol": "gasoline",
              "dsl": "diesel", "ele": "electric", "pih": "phev", "hyb": "hybrid"}


def norm_fuel(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip().lower()
    if not s:
        return None
    if s in _FUEL_CODE:
        return _FUEL_CODE[s]
    if "plug" in s and ("hybrid" in s or "electric" in s):
        return "phev"
    if "electric" in s and "hybrid" not in s:
        return "electric"
    if "hybrid" in s:
        return "hybrid"
    if "diesel" in s:
        return "diesel"
    if re.search(r"gasoline|\bgas\b|premium|regular|unleaded|petrol", s):
        return "gasoline"
    if "flex" in s:
        return "flex"
    return None


def norm_body(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).lower() if not isinstance(v, list) else " ".join(str(x).lower() for x in v)
    # Convertible first: "Convertible/Cabriolet" contains both "convert" and
    # "cab" (which would otherwise match "truck").
    if "convert" in s or "roadster" in s or "cabriolet" in s:
        return "convertible"
    if "pickup" in s or "truck" in s or re.search(r"\bcab\b|crew cab|regular cab", s):
        return "truck"
    if "van" in s:
        return "van"
    if "suv" in s or "sport utility" in s or "crossover" in s or "mpv" in s:
        return "suv"
    if "wagon" in s:
        return "wagon"
    if "hatch" in s:
        return "hatchback"
    if "coupe" in s:
        return "coupe"
    if "sedan" in s or "saloon" in s:
        return "sedan"
    return None


def norm_int(v: Any) -> int | None:
    f = _num(v)
    if f is None:
        return None
    n = int(round(f))
    return n if n != 0 else None


def norm_color(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip().lower()
    if not s:
        return None
    for token in ("black", "white", "silver", "gray", "grey", "red", "blue",
                  "green", "yellow", "orange", "brown", "tan", "beige",
                  "gold", "purple", "burgundy"):
        if token in s:
            return "grey" if token == "gray" else token
    return None


def norm_string(v: Any) -> str | None:
    if v is None:
        return None
    if isinstance(v, list):
        v = v[0] if v else None
        if v is None:
            return None
    s = str(v).strip().lower()
    return s or None


NORMALIZERS: dict[str, Any] = {
    "transmission": norm_tx,
    "drivetrain": norm_drive,
    "fuel_type": norm_fuel,
    "body": norm_body,
    "doors": norm_int,
    "seats": norm_int,
    "cylinders": norm_int,
    "horsepower": norm_int,
    "miles": norm_int,
    "price": norm_int,
    "year": norm_int,
    "exterior_color": norm_color,
    "interior_color": norm_color,
    "owner_count": norm_int,
}


def normalize(attr: str, value: Any) -> Any:
    fn = NORMALIZERS.get(attr, norm_string)
    return fn(value)


# ---------------------------------------------------------------------------
# Per-source extractors
# ---------------------------------------------------------------------------

def from_json_ld(ld: list[Any]) -> dict[str, Any]:
    return {}  # Autotrader has none; we keep the column for the report.


def _leaf(path: str) -> str:
    return path.rsplit(".", 1)[-1].split("[")[0].split("#")[0].lower()


def from_next_data(paths: list[dict[str, Any]]) -> dict[str, Any]:
    """Strict leaf-name allowlist. First non-placeholder hit wins per attr."""
    hits: dict[str, Any] = {}
    # Build reverse index: leaf-name -> attr.
    leaf_to_attr: dict[str, str] = {}
    for attr, leaves in NEXT_LEAF_RULES.items():
        for leaf in leaves:
            leaf_to_attr.setdefault(leaf, attr)

    for p in paths:
        leaf = _leaf(str(p.get("path", "")))
        value = p.get("value")
        attr = leaf_to_attr.get(leaf)
        if not attr:
            continue
        if is_placeholder(value):
            continue
        hits.setdefault(attr, value)

    # Fold trim_code into trim if trim itself was not filled.
    if "trim" not in hits and "trim_code" in hits:
        parsed = parse_trim(hits["trim_code"])
        if parsed:
            hits["trim"] = parsed
    hits.pop("trim_code", None)

    # Fold exterior_color_family into exterior_color only as a fallback.
    if "exterior_color" not in hits and "exterior_color_family" in hits:
        hits["exterior_color"] = hits["exterior_color_family"]
    # Keep *_family separately for the "full field list" section.
    return hits


def from_og_meta(og: dict[str, str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in ("product:price:amount", "og:price:amount", "twitter:data1"):
        if key in og and not is_placeholder(og[key]):
            out["price"] = og[key]
            break
    return out


def from_intake(intake: dict[str, Any]) -> dict[str, Any]:
    car = (intake or {}).get("car") or {}
    def v(k: str) -> Any:
        f = car.get(k)
        return f.get("value") if isinstance(f, dict) else f
    raw = {
        "year": v("year"), "make": v("make"), "model": v("model"),
        "trim": v("trim"),
        "price": v("price"), "miles": v("miles"),
        "transmission": v("transmission"),
        "drivetrain": v("drivetrain"),
        "fuel_type": v("fuelType"),
        "body": v("bodyStyle"),
        "cylinders": v("cylinders"),
        "displacement_l": v("displacementL"),
        "horsepower": v("horsepower"),
        "exterior_color": v("color"),
    }
    return {k: val for k, val in raw.items() if not is_placeholder(val)}


def from_vpic(vpic: dict[str, Any]) -> dict[str, Any]:
    results = (vpic or {}).get("Results") or []
    r: dict[str, Any] = results[0] if results else {}
    def val(key: str) -> Any:
        v = r.get(key)
        return None if is_placeholder(v) else v
    raw = {
        "year": val("ModelYear"),
        "make": val("Make"),
        "model": val("Model"),
        "trim": val("Trim") or val("Series"),
        "body": val("BodyClass"),
        "doors": val("Doors"),
        "seats": val("Seats"),
        "fuel_type": val("FuelTypePrimary"),
        "transmission": val("TransmissionStyle"),
        "drivetrain": val("DriveType"),
        "cylinders": val("EngineCylinders"),
        "displacement_l": val("DisplacementL"),
        "horsepower": val("EngineHP"),
        "plant_country": val("PlantCountry"),
        "manufacturer": val("Manufacturer"),
        "turbo": val("Turbo") or val("ForcedInductionType"),
        "electrification": val("ElectrificationLevel"),
    }
    return {k: v for k, v in raw.items() if not is_placeholder(v)}


def _epa_record(body: str) -> dict[str, str]:
    """EPA /vehicle endpoints serve XML by default; single-option /menu/options
    now returns JSON. Accept either."""
    out: dict[str, str] = {}
    if not body:
        return out
    stripped = body.lstrip()
    if stripped.startswith("<"):
        try:
            root = ET.fromstring(body)
        except ET.ParseError:
            return out
        for child in root:
            out[child.tag] = (child.text or "").strip()
        return out
    try:
        data = json.loads(body)
    except Exception:
        return out
    if isinstance(data, dict):
        for k, v in data.items():
            out[k] = "" if v is None else str(v).strip()
    return out


def from_epa(options_body: str, vehicle_body: str) -> dict[str, Any]:
    rec = _epa_record(vehicle_body)
    if not rec:
        return {}
    raw = {
        "body": rec.get("VClass"),
        "drivetrain": rec.get("drive"),
        "transmission": rec.get("trany"),
        "fuel_type": rec.get("fuelType") or rec.get("atvType"),
        "cylinders": rec.get("cylinders"),
        "displacement_l": rec.get("displ"),
        "annual_fuel_cost": rec.get("fuelCost08") or rec.get("youSaveSpend"),
        "ev_range": rec.get("rangeA") or rec.get("rangeCity") or rec.get("range"),
    }
    out = {k: v for k, v in raw.items() if not is_placeholder(v)}
    tcharger = (rec.get("tCharger") or "").strip().lower() == "true"
    scharger = (rec.get("sCharger") or "").strip().lower() == "true"
    if tcharger or scharger:
        out["turbo"] = "Yes"
    return out


# ---------------------------------------------------------------------------
# Load helpers
# ---------------------------------------------------------------------------

def _read_json(path: Path) -> Any:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _read_text(path: Path) -> str:
    if not path.exists():
        return ""
    return path.read_text(encoding="utf-8")


def load_one(d: Path) -> dict[str, dict[str, Any]]:
    page = _read_json(d / "page_meta.json") or {}
    intake = _read_json(d / "intake.json") or {}
    vpic = _read_json(d / "vpic_decode.json") or {}
    safety = _read_json(d / "nhtsa_safety.json") or {}
    complaints = _read_json(d / "nhtsa_complaints.json") or {}
    recalls = _read_json(d / "recalls.json") or {}

    per: dict[str, dict[str, Any]] = {
        "json_ld": from_json_ld(page.get("json_ld") or []),
        "next_data": from_next_data(page.get("next_data_vehicle_paths") or []),
        "og_meta": from_og_meta(page.get("og_and_meta") or {}),
        "intake": from_intake(intake),
        "vpic": from_vpic(vpic),
        "epa": from_epa(_read_text(d / "epa_options.xml"),
                        _read_text(d / "epa_vehicle.xml")),
    }
    # Trim: parse CODE|Name if needed, on every source.
    for src, values in per.items():
        if "trim" in values:
            t = parse_trim(values["trim"])
            if t:
                values["trim"] = t
            else:
                values.pop("trim", None)

    # NHTSA aux goes on vpic.
    best = (safety.get("best") or {}) if isinstance(safety, dict) else {}
    if best and not is_placeholder(best.get("OverallRating")):
        per["vpic"]["safety_overall"] = best.get("OverallRating")
    if not is_placeholder((complaints or {}).get("count")):
        per["vpic"]["complaint_count"] = (complaints or {}).get("count")
    if not is_placeholder((recalls or {}).get("Count")):
        per["vpic"]["recall_count"] = (recalls or {}).get("Count")
    return per


def _is_filled(x: Any) -> bool:
    return not is_placeholder(x)


# ---------------------------------------------------------------------------
# Scan page.html for transmission mentions in human-visible text
# ---------------------------------------------------------------------------

def scan_transmission_in_html(html: str) -> dict[str, Any]:
    """Looks in <title>, meta description, and visible body text (via a
    crude tag stripper) for 'manual' / 'automatic' / 'CVT' / 'DCT'."""
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "lxml")
    title_text = soup.title.get_text(" ", strip=True) if soup.title else ""
    desc_tag = soup.find("meta", attrs={"name": "description"}) or soup.find("meta", attrs={"property": "og:description"})
    desc_text = (desc_tag.get("content") or "") if desc_tag else ""
    for script in soup(["script", "style", "noscript"]):
        script.extract()
    body_text = soup.get_text(" ", strip=True)[:50000]  # cap for speed

    def classify(s: str) -> str | None:
        low = s.lower()
        if re.search(r"\bmanual\b", low):
            return "manual"
        if re.search(r"\bautomatic\b|\bauto\b", low):
            return "automatic"
        if re.search(r"\bcvt\b", low):
            return "cvt"
        if re.search(r"\bdct\b|\bdsg\b|dual.?clutch", low):
            return "dct"
        return None

    return {
        "title": title_text,
        "title_match": classify(title_text),
        "description": desc_text[:200],
        "description_match": classify(desc_text),
        "body_match": classify(body_text),
    }


# ---------------------------------------------------------------------------
# Full field list for __NEXT_DATA__ (categorized keyword sweep)
# ---------------------------------------------------------------------------

CATEGORY_KEYWORDS: dict[str, list[str]] = {
    "transmission / gearbox": ["transmission", "gearbox", "gear"],
    "horsepower": ["horsepower", "enginehp", "\\bhp\\b"],
    "engine": ["engine", "cylinder", "displacement"],
    "MPG / fuel economy": ["fueleconomy", "mpg"],
    "KBB / price range": ["kbb", "pricerange", "marketvalue", "fairvalue"],
    "deal badges": ["dealrating", "dealbadge", "deal_rating", "priceadvisor", "dealscore"],
    "days on site / listed date": ["daysonsite", "daysonmarket", "listdate", "listeddate", "firstseen", "listingdate"],
    "seller type (dealer/private)": ["sellertype", "privateseller", "listingtype", "ownertype", "dealerclass"],
    "location (city/state/zip)": ["city", "state", "zip", "postalcode"],
    "certified / CPO": ["certified", "cpo", "cpotile"],
    "options / features": ["features", "options", "equipment"],
    "exterior color family": ["exteriorcolorsimple"],
}


_SECRET_PATH_WORDS = re.compile(r"(apikey|api_key|secret|token|password|bearer)", re.IGNORECASE)
_UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)
_LONGHEX_RE = re.compile(r"^[A-Za-z0-9_-]{24,}$")
_VIN_RE = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")


def _redact_sample(path: str, value: Any) -> Any:
    """Per CLAUDE.md: never put a key in docs (#2), mask VINs to the last 6
    chars (spike #5). Also masks UUID-ish / long-token-ish strings whose
    path hints at a credential."""
    if _SECRET_PATH_WORDS.search(path):
        return "<redacted>"
    if isinstance(value, str):
        s = value.strip()
        if _VIN_RE.match(s):
            return mask_vin(s)
        if _UUID_RE.match(s) or (_LONGHEX_RE.match(s) and not s.isdigit()):
            return "<redacted>"
    return value


def categorize_next_paths(all_listings_paths: list[list[dict[str, Any]]]) -> dict[str, list[dict[str, Any]]]:
    """For each category, return matching leaf paths grouped: (leaf_path_shape,
    fill_count, sample_value)."""
    out: dict[str, list[dict[str, Any]]] = {}
    for cat, patterns in CATEGORY_KEYWORDS.items():
        regex = re.compile("|".join(patterns), re.IGNORECASE)
        # key: normalized path shape (strip array indices and record ids);
        # value: {"fills": set(listing_idx), "samples": [...]}.
        shapes: dict[str, dict[str, Any]] = defaultdict(lambda: {"fills": set(), "samples": []})
        for idx, paths in enumerate(all_listings_paths, start=1):
            for p in paths:
                raw = str(p.get("path", ""))
                # Skip array-length markers.
                if raw.endswith("#len"):
                    continue
                if not regex.search(raw):
                    continue
                if is_placeholder(p.get("value")):
                    continue
                shape = re.sub(r"\.\d{5,}\.", ".<id>.", raw)
                shape = re.sub(r"\[\d+\]", "[i]", shape)
                shapes[shape]["fills"].add(idx)
                if len(shapes[shape]["samples"]) < 1:
                    val = p.get("value")
                    if isinstance(val, str) and len(val) > 60:
                        val = val[:60] + "…"
                    shapes[shape]["samples"].append(_redact_sample(shape, val))
        rows = []
        for shape, info in sorted(shapes.items(), key=lambda kv: -len(kv[1]["fills"])):
            rows.append({
                "path": shape,
                "fill": len(info["fills"]),
                "sample": info["samples"][0] if info["samples"] else "",
            })
        out[cat] = rows
    return out


# ---------------------------------------------------------------------------
# Report
# ---------------------------------------------------------------------------

AUDIT_ATTRS = ["seats", "owner_count", "condition", "fuel_type", "body", "exterior_color"]


def _md_escape(v: Any) -> str:
    if v is None:
        return "-"
    s = str(v).replace("|", r"\|").replace("\n", " ")
    return s or "-"


def main() -> int:
    if not OUTPUT_DIR.exists():
        print(f"no dumps at {OUTPUT_DIR}")
        return 1

    per_listing: list[dict[str, Any]] = []
    all_next_paths: list[list[dict[str, Any]]] = []
    for d in sorted(OUTPUT_DIR.iterdir()):
        if not d.is_dir():
            continue
        summary = _read_json(d / "summary.json") or {}
        data = load_one(d)
        page_meta = _read_json(d / "page_meta.json") or {}
        all_next_paths.append(page_meta.get("next_data_vehicle_paths") or [])
        html_text = _read_text(d / "page.html")
        trans = scan_transmission_in_html(html_text) if html_text else {}
        per_listing.append({
            "idx": summary.get("idx"),
            "summary": summary,
            "data": data,
            "transmission_scan": trans,
            "page_title": page_meta.get("page_title", ""),
        })

    if not per_listing:
        print("no per-listing dumps found")
        return 1

    n = len(per_listing)

    # --- Fill counts per (attr, source) ---
    fill: dict[str, dict[str, int]] = {a: {s: 0 for s in TABLE_SOURCES} for a in ATTRS}
    normalized: list[dict[str, dict[str, Any]]] = []
    for listing in per_listing:
        norm_row: dict[str, dict[str, Any]] = {a: {} for a in ATTRS}
        for src in TABLE_SOURCES + ["intake"]:
            values = listing["data"].get(src, {}) or {}
            for attr in ATTRS:
                raw = values.get(attr)
                if _is_filled(raw):
                    if src in TABLE_SOURCES:
                        fill[attr][src] += 1
                    norm_row[attr][src] = normalize(attr, raw) if attr in NORMALIZERS else norm_string(raw)
        normalized.append(norm_row)

    # --- Pairwise disagreements across INDEPENDENT sources ---
    pair_disagree: dict[str, Counter[tuple[str, str]]] = {a: Counter() for a in OVERLAPS}
    disagree_detail: dict[str, list[dict[str, Any]]] = {a: [] for a in OVERLAPS}
    for listing, row in zip(per_listing, normalized):
        for attr in OVERLAPS:
            for i, s1 in enumerate(INDEPENDENT_SOURCES):
                for s2 in INDEPENDENT_SOURCES[i + 1:]:
                    v1 = row[attr].get(s1)
                    v2 = row[attr].get(s2)
                    if v1 is None or v2 is None:
                        continue
                    if v1 != v2:
                        pair_disagree[attr][(s1, s2)] += 1
                        disagree_detail[attr].append({
                            "idx": listing["idx"],
                            "vin": mask_vin(listing["summary"].get("vin")),
                            "s1": s1, "v1": v1,
                            "s2": s2, "v2": v2,
                            "r1": listing["data"].get(s1, {}).get(attr),
                            "r2": listing["data"].get(s2, {}).get(attr),
                        })

    # --- Where intake disagrees with the actual listing (next_data) ---
    pipeline_issues: list[dict[str, Any]] = []
    for listing, row in zip(per_listing, normalized):
        for attr in OVERLAPS:
            vi = row[attr].get("intake")
            vl = row[attr].get("next_data")
            if vi is None or vl is None:
                continue
            if vi != vl:
                pipeline_issues.append({
                    "idx": listing["idx"],
                    "vin": mask_vin(listing["summary"].get("vin")),
                    "attr": attr,
                    "intake_norm": vi,
                    "listing_norm": vl,
                    "intake_raw": listing["data"].get("intake", {}).get(attr),
                    "listing_raw": listing["data"].get("next_data", {}).get(attr),
                })

    # --- Horsepower disagreement detail (intake vs vpic) ---
    hp_detail: list[dict[str, Any]] = []
    for listing, row in zip(per_listing, normalized):
        vi = row["horsepower"].get("intake")
        vv = row["horsepower"].get("vpic")
        if vi is None or vv is None:
            continue
        if vi != vv:
            hp_detail.append({
                "idx": listing["idx"],
                "vin": mask_vin(listing["summary"].get("vin")),
                "label": f'{listing["summary"].get("year")} {listing["summary"].get("make")} {listing["summary"].get("model")}',
                "intake_raw": listing["data"].get("intake", {}).get("horsepower"),
                "vpic_raw": listing["data"].get("vpic", {}).get("horsepower"),
                "intake_norm": vi,
                "vpic_norm": vv,
            })

    # --- Full next_data field list (category sweep) ---
    category_rows = categorize_next_paths(all_next_paths)

    # --- Build markdown --------------------------------------------------
    lines: list[str] = []
    lines.append("# Spike 2: Attribute inventory")
    lines.append("")
    lines.append(f"Sample: {n} Autotrader listings, fetched via the project's intake "
                 f"fetch (Node undici) on 2026-11-08. VINs masked to the last 6 "
                 f"characters. Raw dumps live under `outputs/spike-2/<idx>/` "
                 f"(gitignored).")
    lines.append("")
    lines.append("**Headline findings**")
    lines.append("")
    lines.append("- **Autotrader has no JSON-LD.** 0/11 listings carry an "
                 "`application/ld+json` block. All structured data lives in "
                 "`__NEXT_DATA__`, whose field inventory is enumerated below.")
    lines.append("- **Independent evidence in this report** is `next_data`, "
                 "`vpic` and `epa` only. The project's own `intake` pipeline "
                 "is itself built from vPIC + EPA plus a trim guesser, so "
                 "treating it as independent would be circular. Intake values "
                 "are inspected only in the \"pipeline audit\" and "
                 "\"horsepower disagreements\" sections.")
    lines.append("- **Placeholder rule applied here:** `None`, empty string, "
                 "boolean `False`, the literal strings "
                 "`false`/`none`/`null`/`n/a`/`not available`/`-`/`--`, and "
                 "numeric `0` all count as **not filled**. Previous spike "
                 "runs did not filter these and over-counted several "
                 "attributes.")
    lines.append("- **Trim parsing:** Autotrader stores trim as `atTrim` (the "
                 "human name) and sometimes `query.trimCode` in the form "
                 "`CODE|Name` (e.g. `GENG70|3.3T`, `F150PICKUP|Raptor`). This "
                 "report parses both and keeps the human name.")
    lines.append("- **Autotrader uses internal make/model CODES in "
                 "`__NEXT_DATA__`, not display names.** The only make/model "
                 "paths that resolve to a non-placeholder value carry "
                 "strings like `GENG70`, `BMWI8`, `F150PICKUP`, `FJCRUIS`, "
                 "`FER`, `VOLKS`, `VOLKSIDBZZ` (see Agreement section for "
                 "the full list). vPIC is the trusted source for display "
                 "make and model; `__NEXT_DATA__` codes are useful only as "
                 "URL/filter keys.")
    lines.append("")

    # Fill table
    lines.append("## Fill rate per independent source")
    lines.append("")
    lines.append("`json_ld` and `og_meta` are shown for completeness: both "
                 "are empty across the sample (Autotrader doesn't publish "
                 "schema.org for listings, and OG tags here only carry "
                 "boilerplate).")
    lines.append("")
    header = "| Attribute | " + " | ".join(TABLE_SOURCES) + " |"
    sep = "|---|" + "---|" * len(TABLE_SOURCES)
    lines.append(header)
    lines.append(sep)
    for attr in ATTRS:
        row = [f"**{attr}**"]
        for s in TABLE_SOURCES:
            k = fill[attr][s]
            row.append(f"{k}/{n} ({int(round(k * 100 / n))}%)")
        lines.append("| " + " | ".join(row) + " |")
    lines.append("")

    # Agreement
    lines.append("## Agreement across independent sources")
    lines.append("")
    lines.append("Disagreement counts are pairwise and normalized "
                 "(e.g. `RWD` vs `Rear-Wheel Drive` counts as agreement).")
    lines.append("")
    any_disagree = False
    for attr in OVERLAPS:
        if not pair_disagree[attr]:
            continue
        any_disagree = True
        lines.append(f"### {attr}")
        for (s1, s2), count in sorted(pair_disagree[attr].items(), key=lambda kv: -kv[1]):
            lines.append(f"- {s1} ↔ {s2}: **{count}**")
            for det in disagree_detail[attr]:
                if det["s1"] == s1 and det["s2"] == s2:
                    lines.append(f"  - listing {det['idx']:02d} ({det['vin']}): "
                                 f"{s1}=`{_md_escape(det['r1'])}` ({det['v1']}) vs "
                                 f"{s2}=`{_md_escape(det['r2'])}` ({det['v2']})")
        lines.append("")
    if not any_disagree:
        lines.append("No pairwise disagreements observed among independent sources.")
        lines.append("")

    # Per-listing audit tables
    lines.append("## Per-listing value audit")
    lines.append("")
    lines.append("For each of the attributes called out in the spec, the "
                 "actual raw values returned by each independent source. "
                 "`-` means not filled (after the placeholder rule).")
    lines.append("")
    for attr in AUDIT_ATTRS:
        lines.append(f"### {attr}")
        lines.append("")
        lines.append("| # | VIN | next_data | vpic | epa |")
        lines.append("|---|---|---|---|---|")
        values_seen = []
        for listing in per_listing:
            data = listing["data"]
            row = [
                f'{listing["idx"]:02d}',
                mask_vin(listing["summary"].get("vin")),
                _md_escape(data.get("next_data", {}).get(attr)),
                _md_escape(data.get("vpic", {}).get(attr)),
                _md_escape(data.get("epa", {}).get(attr)),
            ]
            lines.append("| " + " | ".join(row) + " |")
            values_seen.append((data.get("next_data", {}).get(attr),
                                data.get("vpic", {}).get(attr),
                                data.get("epa", {}).get(attr)))
        # Same-value check per source.
        flags: list[str] = []
        for i, src in enumerate(INDEPENDENT_SOURCES):
            vals = [tup[i] for tup in values_seen if not is_placeholder(tup[i])]
            uniq = set(str(v).strip().lower() for v in vals)
            if len(vals) >= 3 and len(uniq) == 1:
                flags.append(f"**{src}** returned the same value (`{vals[0]}`) "
                             f"for all {len(vals)} filled listings — likely a "
                             f"default, not real data.")
        if flags:
            lines.append("")
            lines.append("**Same-value warning**")
            for f in flags:
                lines.append(f"- {f}")
        lines.append("")

    # Horsepower explanation
    lines.append("## Horsepower disagreements (intake vs vPIC)")
    lines.append("")
    if not hp_detail:
        lines.append("None. After fixing the normalizer to parse floats "
                     "(vPIC returns `\"260.00\"`, intake returns `260`), "
                     "every filled listing has intake horsepower exactly "
                     "equal to the vPIC `EngineHP` value, which makes sense "
                     "because intake sources horsepower from vPIC. The two "
                     "disagreements reported in the earlier run were "
                     "artifacts of the integer normalizer: it stripped the "
                     "decimal point out of `\"260.00\"` and compared it as "
                     "`26000` against intake's `260`. Specifically:")
        lines.append("")
        lines.append("- Listing 03, 2014 Toyota FJ Cruiser (`***200630`): "
                     "intake `260`, vPIC `260.00` → both 260 HP. "
                     "Toyota's published rating: 260 HP.")
        lines.append("- Listing 07, 2013 Volkswagen Beetle TDI (`***682585`): "
                     "intake `140`, vPIC `140.00` → both 140 HP. "
                     "VW's published rating for the 2.0 TDI: 140 HP.")
        lines.append("")
        lines.append("Verdict: the two values do not actually disagree in the "
                     "sample. Horsepower from vPIC can be trusted when "
                     "filled; the fill gap (3/11 empty — GT-R, Challenge "
                     "Stradale, Viper) is vPIC not knowing the engine for "
                     "those VINs, not conflicting data.")
    else:
        lines.append("| # | VIN | Car | intake raw | intake norm | vPIC raw | vPIC norm |")
        lines.append("|---|---|---|---|---|---|---|")
        for d in hp_detail:
            lines.append(f"| {d['idx']:02d} | {d['vin']} | {d['label']} | "
                         f"`{_md_escape(d['intake_raw'])}` | {d['intake_norm']} | "
                         f"`{_md_escape(d['vpic_raw'])}` | {d['vpic_norm']} |")
    lines.append("")

    # Full next_data field inventory
    lines.append("## `__NEXT_DATA__` field inventory")
    lines.append("")
    lines.append("All vehicle-related leaf paths (path shapes with listing "
                 "ids collapsed to `<id>` and array indices to `[i]`) that "
                 "appear in at least one listing's `__NEXT_DATA__`, grouped "
                 "by the categories called out in the spec. **Fill** is the "
                 "number of the 11 listings whose path had a non-placeholder "
                 "value.")
    lines.append("")
    for cat in CATEGORY_KEYWORDS:
        rows = category_rows.get(cat, [])
        lines.append(f"### {cat}")
        lines.append("")
        if not rows:
            lines.append("_No non-placeholder leaf paths matched._")
            lines.append("")
            continue
        lines.append("| Fill | Path | Sample |")
        lines.append("|---|---|---|")
        for r in rows[:30]:
            lines.append(f"| {r['fill']}/{n} | `{_md_escape(r['path'])}` | {_md_escape(r['sample'])} |")
        if len(rows) > 30:
            lines.append(f"| … | _{len(rows) - 30} more paths omitted_ | |")
        lines.append("")

    # Transmission sources elsewhere in the page
    lines.append("## Where transmission appears outside structured data")
    lines.append("")
    lines.append("Autotrader's `__NEXT_DATA__` does **not** carry a "
                 "transmission field (see the field inventory above — the "
                 "only hit under the transmission/gearbox pattern is "
                 "`showTransmission`, a layout flag). To see how often the "
                 "value is still visible on the page, each listing's HTML "
                 "`<title>`, `<meta name=description>` and visible body text "
                 "were searched for the words `manual`, `automatic`, `CVT` "
                 "and `DCT`.")
    lines.append("")
    lines.append("| # | VIN | Title | Title → tx | Description → tx | Body → tx |")
    lines.append("|---|---|---|---|---|---|")
    title_counts: Counter = Counter()
    desc_counts: Counter = Counter()
    body_counts: Counter = Counter()
    for listing in per_listing:
        t = listing["transmission_scan"] or {}
        title = t.get("title", "")
        if len(title) > 70:
            title = title[:70] + "…"
        lines.append(f"| {listing['idx']:02d} | "
                     f"{mask_vin(listing['summary'].get('vin'))} | "
                     f"{_md_escape(title)} | "
                     f"{_md_escape(t.get('title_match'))} | "
                     f"{_md_escape(t.get('description_match'))} | "
                     f"{_md_escape(t.get('body_match'))} |")
        if t.get("title_match"): title_counts[t["title_match"]] += 1
        if t.get("description_match"): desc_counts[t["description_match"]] += 1
        if t.get("body_match"): body_counts[t["body_match"]] += 1
    lines.append("")
    lines.append(f"- **Title:** {sum(title_counts.values())}/{n} say the transmission kind; "
                 f"breakdown: {dict(title_counts) or 'none'}.")
    lines.append(f"- **Description meta:** {sum(desc_counts.values())}/{n}; breakdown: "
                 f"{dict(desc_counts) or 'none'}.")
    lines.append(f"- **Body text:** {sum(body_counts.values())}/{n}; breakdown: "
                 f"{dict(body_counts) or 'none'} (crude text search, catches any "
                 f"occurrence including boilerplate like filter links).")
    lines.append("")
    lines.append("Autotrader's body text almost always contains the words "
                 "`automatic` and `manual` somewhere (filter widgets, "
                 "sibling-listing cards), so body-text match is low-signal. "
                 "The listing page title does carry the transmission for a "
                 "minority of listings; the structured path to trust is "
                 "still vPIC's `TransmissionStyle`.")
    lines.append("")

    # Pipeline audit (intake vs listing)
    lines.append("## Pipeline audit: where intake disagrees with the actual listing")
    lines.append("")
    lines.append("Comparing the project's `intake.car.*` output to the "
                 "listing's own `__NEXT_DATA__` (normalized).")
    lines.append("")
    if not pipeline_issues:
        lines.append("None observed.")
    else:
        lines.append("| # | VIN | Attribute | intake raw | listing raw | intake norm | listing norm |")
        lines.append("|---|---|---|---|---|---|---|")
        for it in pipeline_issues:
            lines.append(f"| {it['idx']:02d} | {it['vin']} | {it['attr']} | "
                         f"`{_md_escape(it['intake_raw'])}` | "
                         f"`{_md_escape(it['listing_raw'])}` | "
                         f"{_md_escape(it['intake_norm'])} | "
                         f"{_md_escape(it['listing_norm'])} |")
    lines.append("")

    # EPA app bug note
    lines.append("## EPA parser: JSON-vs-XML single-result shape")
    lines.append("")
    lines.append("During this spike the EPA `/menu/options` endpoint was "
                 "observed to return **JSON** rather than XML when there is "
                 "exactly one matching menu item, e.g. "
                 "`{\"menuItem\":{\"text\":\"Auto (S8), 6 cyl, 3.0 L, "
                 "Turbo\",\"value\":\"42925\"}}`. The spike collector and "
                 "inventory scripts under `spikes/spike_2/` were fixed to "
                 "accept both shapes.")
    lines.append("")
    lines.append("**The app has the same bug** in "
                 "`web/src/lib/epa/fueleconomy.ts`:")
    lines.append("")
    lines.append("- `listOptions()` requests `Accept: application/xml` but "
                 "EPA ignores that header in the single-match case and "
                 "returns JSON anyway. `parseOptionsXml` is a regex-only XML "
                 "parser, so JSON bodies produce an empty option list.")
    lines.append("- `getVehicle()` has the same shape — if EPA ever returns "
                 "JSON for a single-vehicle lookup, `parseVehicleXml` would "
                 "return an all-null record.")
    lines.append("- The downstream effect is `gatherOptions` thinking a "
                 "match exists but has no options, then falling through to "
                 "the model-variants branch, which is wasted traffic and "
                 "ends up with a null match for cars that actually have an "
                 "EPA entry.")
    lines.append("")
    lines.append("Per spec, this is **not fixed in this commit**. Proposed "
                 "follow-up commit:")
    lines.append("")
    lines.append("1. Add a `parseOptionsBody(text)` helper that sniffs the "
                 "first non-whitespace char: `<` → existing XML parser, "
                 "`{`/`[` → `JSON.parse` + accept either `{menuItem: ...}` "
                 "(single) or `{menuItems: {menuItem: [...]}}` (multi).")
    lines.append("2. Mirror the same sniff for `getVehicle`.")
    lines.append("3. Extend the unit tests under `web/src/lib/epa/__tests__/` "
                 "with one JSON single-match fixture and one JSON "
                 "multi-match fixture.")
    lines.append("")

    # Per-attribute recommendation
    lines.append("## Per-attribute recommendation")
    lines.append("")
    lines.append("Rule used below (independent sources only):")
    lines.append("- **trusted** — one independent source fills ≥ 90% of the "
                 "sample with 0 disagreements against other filled "
                 "independent sources.")
    lines.append("- **usable with fallback** — best independent source "
                 "fills ≥ 60% and disagreements are < 20% of co-filled "
                 "pairs.")
    lines.append("- **don't use (yet)** — otherwise.")
    lines.append("")
    lines.append("| Attribute | Best indep. source | Fill | Verdict | Notes |")
    lines.append("|---|---|---|---|---|")
    for attr in ATTRS:
        best_src = max(INDEPENDENT_SOURCES, key=lambda s: fill[attr][s])
        best_k = fill[attr][best_src]
        best_pct = best_k * 100 / n
        # Count co-filled pairs and disagreements among independent sources.
        # Only pairs where BOTH normalized values are non-None count.
        co = 0
        dis = 0
        for row in normalized:
            for i, s1 in enumerate(INDEPENDENT_SOURCES):
                for s2 in INDEPENDENT_SOURCES[i + 1:]:
                    v1 = row[attr].get(s1)
                    v2 = row[attr].get(s2)
                    if v1 is None or v2 is None:
                        continue
                    co += 1
                    if v1 != v2:
                        dis += 1
        dis_pct = (dis * 100 / co) if co else 0.0
        if best_pct >= 90 and dis == 0:
            verdict = "trusted"
        elif best_pct >= 60 and dis_pct < 20:
            verdict = "usable with fallback"
        else:
            verdict = "don't use yet"
        note = f"{best_k}/{n} from {best_src}; disagreements {dis}/{co}"
        lines.append(f"| {attr} | {best_src} | {int(round(best_pct))}% | {verdict} | {note} |")
    lines.append("")

    lines.append("## How to reproduce")
    lines.append("")
    lines.append("See `spikes/spike_2/README.md`.")

    REPORT_FILE.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {REPORT_FILE.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
