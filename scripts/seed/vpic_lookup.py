"""Seed Build Stage 1c: vPIC model lookup + match to families.

Free, no keys. Calls NHTSA vPIC's year-less
`GetModelsForMakeId/{makeId}` for every EPA make (86), caches
each response under `outputs/seed/vpic/`, then matches vPIC
models against the ADJUSTED family set (output of Stage 1b's
`apply_decisions.py`).

Matching tiers (first hit wins; tier recorded on every row):
  1. `exact_model_raw` - vPIC model name exact-normalized
     matches an EPA `model_raw` for the same make, and every
     such row maps to a single adjusted base_model. Catches
     cases like vPIC "328i" -> EPA model_raw "328i" (now in
     "3 Series" after BMW M was dissolved).
  2. `exact_normalized` - vPIC model name exact-normalized
     matches an adjusted `base_model` for the make.
  3. `prefix` / `token_overlap` - never auto-accepted; go to
     the candidates file.
  4. `model_raw_ambiguous` - vPIC model name matches EPA
     model_raws in more than one adjusted family; candidates.

Rules (PLAN.md Q2, D61, Nov 18 Max reply):
  - Match against the adjusted families, not the originals.
  - Only tiers 1 and 2 are auto-accepted.
  - Each accepted row records match_tier, evidence_count, and
    source endpoint. No hand-typed lookups.

Why no vehicle-type filter: vPIC's year-less
`GetModelsForMakeId` returns rows with
`{Make_ID, Make_Name, Model_ID, Model_Name}` only; no
`VehicleType`. Filtering by type needs 3 extra calls per make,
over the "at most one extra call per make" budget. Fallback:
split unmatched into `no_epa` vs `other`.

Run:
    .venv/Scripts/python.exe -m scripts.seed.vpic_lookup
    .venv/Scripts/python.exe -m scripts.seed.vpic_lookup --live
        # --live enables the actual network fetch. Default is
        # dry (reads from the cache only; aborts if missing).
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BB = ROOT / "outputs" / "spike-4" / "backbone.csv"
# Stage 1c: match against the post under-merge family set; the
# Stage 1b adjusted file is kept for the earlier stage's view
# and for the coverage-before baseline.
FAMILIES_CSV = ROOT / "outputs" / "seed" / "families_final.csv"
FAMILIES_CSV_STAGE1B = ROOT / "outputs" / "seed" / "families_adjusted.csv"
VPIC_DIR = ROOT / "outputs" / "seed" / "vpic"
REVIEW_DIR = ROOT / "outputs" / "seed" / "review"
MAKE_MAP_CSV = ROOT / "data" / "seed" / "vpic_make_map.csv"
ALIASES_CSV = REVIEW_DIR / "vpic_family_aliases.csv"

USER_AGENT = "DreamGarage-seed-vpic/1.0"
ALLMAKES_CACHE = VPIC_DIR / "GetAllMakes.json"


# ---- vPIC network helpers -----------------------------------
def _fetch(url: str, timeout: int = 60) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def get_all_makes(live: bool) -> list[dict]:
    if ALLMAKES_CACHE.exists():
        return json.loads(ALLMAKES_CACHE.read_text(encoding="utf-8"))["Results"]
    if not live:
        raise SystemExit(f"missing {ALLMAKES_CACHE}; re-run with --live")
    VPIC_DIR.mkdir(parents=True, exist_ok=True)
    print("fetching GetAllMakes ...")
    j = _fetch("https://vpic.nhtsa.dot.gov/api/vehicles/GetAllMakes?format=json")
    ALLMAKES_CACHE.write_text(json.dumps(j), encoding="utf-8")
    time.sleep(1)
    return j["Results"]


def models_cache_path(make_id: int) -> Path:
    return VPIC_DIR / f"GetModelsForMakeId_{make_id}.json"


def get_models_for_make_id(make_id: int, live: bool) -> list[dict]:
    p = models_cache_path(make_id)
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))["Results"]
    if not live:
        raise SystemExit(f"missing {p}; re-run with --live")
    url = (
        f"https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeId/"
        f"{make_id}?format=json"
    )
    j = _fetch(url)
    p.write_text(json.dumps(j), encoding="utf-8")
    time.sleep(1)
    return j["Results"]


# ---- Normalization ------------------------------------------
_NON_ALNUM = re.compile(r"[^A-Z0-9]+")


def norm(s: str) -> str:
    return _NON_ALNUM.sub("", (s or "").upper())


# ---- Loaders ------------------------------------------------
def load_epa_makes_and_families() -> tuple[set[str], dict[str, list[dict]]]:
    """Return (set of make_norm from EPA 2000+, dict make_norm ->
    list of family dicts from families_adjusted.csv)."""
    makes: set[str] = set()
    with open(BB, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if int(r["year"]) >= 2000:
                makes.add(r["make_norm"])
    fams_by_make: dict[str, list[dict]] = {}
    with open(FAMILIES_CSV, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            fams_by_make.setdefault(r["make_norm"], []).append(r)
    return makes, fams_by_make


# Words to strip from an EPA model_raw before doing the body-
# and drivetrain-insensitive match. Compared on a whole-word
# basis (case-insensitive); other characters pass through
# unchanged and the result is then normalized with norm().
_STRIP_WORDS = [
    # body / variant
    "Coupe", "Convertible", "Gran Coupe", "Sedan", "Wagon",
    "Cabriolet", "Roadster", "Spider", "Hatchback",
    # drivetrain
    "xDrive", "sDrive", "quattro", "4matic", "AWD", "FWD",
    "RWD", "2WD", "4WD",
]
# Multi-word phrases first so a longer form wins over shorter.
_STRIP_WORDS.sort(key=lambda w: -len(w.split()))
_STRIP_RE = re.compile(
    r"\b(" + "|".join(re.escape(w) for w in _STRIP_WORDS) + r")\b",
    re.IGNORECASE,
)


def strip_body_dt(model_raw: str) -> str:
    """Strip body + drivetrain words from a model_raw, collapse
    whitespace. Case preserved; caller normalizes."""
    s = _STRIP_RE.sub("", model_raw or "")
    return re.sub(r"\s+", " ", s).strip()


def load_adjusted_row_views(
    assignments: dict[str, tuple[str, str] | None],
) -> tuple[
    dict[str, dict[str, set[str]]],
    dict[str, list[dict]],
    dict[str, dict[str, set[str]]],
]:
    """Return three per-make maps built from the ADJUSTED view:

      - model_raw_to_bases: {make_norm: {model_raw_norm: set of
        adjusted base_models}}  (only for rows still assigned)
      - adjusted_rows_by_make: {make_norm: [row dict with
        adjusted_base_model attached]}  (only kept rows; used
        for the unmatched/other split)
      - model_raw_stripped_to_bases: like model_raw_to_bases
        but keyed on norm(strip_body_dt(model_raw)); only
        populated when stripping changed the string, so this
        tier never duplicates exact_model_raw.
    """
    m_to_b: dict[str, dict[str, set[str]]] = {}
    m_to_b_stripped: dict[str, dict[str, set[str]]] = {}
    rows_by_make: dict[str, list[dict]] = {}
    with open(BB, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if int(r["year"]) < 2000:
                continue
            a = assignments.get(r["epa_id"])
            if a is None:
                continue
            make_adj, base_adj = a
            mr = r.get("model_raw") or ""
            mn = norm(mr)
            if mn:
                m_to_b.setdefault(make_adj, {}).setdefault(mn, set()).add(
                    base_adj
                )
                stripped = strip_body_dt(mr)
                sn = norm(stripped)
                if sn and sn != mn:
                    m_to_b_stripped.setdefault(make_adj, {}).setdefault(
                        sn, set()
                    ).add(base_adj)
            r2 = dict(r)
            r2["make_norm"] = make_adj
            r2["base_model"] = base_adj
            rows_by_make.setdefault(make_adj, []).append(r2)
    return m_to_b, rows_by_make, m_to_b_stripped


# ---- Matching -----------------------------------------------
_TRIVIAL_TOKENS = {
    "THE", "AND", "OF", "SERIES", "CLASS",
    # Common make-suffix noise that alone produces useless matches
    # (keep them inside shared sets only when something else also
    # overlaps).
    "AUTOMOTIVE", "AUTOMOBILE", "AUTO", "AUTOS",
    "MOTORS", "MOTOR", "GROUP", "CORP", "CORPORATION",
    "COMPANY", "INC", "LLC", "LTD", "LP",
    "PERFORMANCE", "VEHICLES", "VEHICLE",
    "INDUSTRY", "INDUSTRIES", "LIMITED",
}


def tokens(s: str) -> set[str]:
    return {t for t in re.split(r"[^A-Z0-9]+", s.upper()) if t and
            t not in _TRIVIAL_TOKENS and len(t) >= 2}


def classify_match(
    vpic_model: str,
    fams: list[dict],
    model_raw_to_bases: dict[str, set[str]],
    alias_to_base: dict[str, str] | None = None,
    model_raw_stripped_to_bases: dict[str, set[str]] | None = None,
) -> tuple[str, list[dict]]:
    """Return (tier, hit_family_dicts). Tiers (first hit wins):

      1. 'exact_model_raw'      vPIC name == EPA model_raw;
                                 maps to a single final
                                 base_model.
      2. 'model_raw_stripped'   vPIC name == EPA model_raw
                                 after stripping body +
                                 drivetrain words (Coupe,
                                 Convertible, Gran Coupe,
                                 Sedan, Wagon, Cabriolet,
                                 Roadster, Spider, Hatchback,
                                 xDrive, sDrive, quattro,
                                 4matic, AWD, FWD, RWD, 2WD,
                                 4WD), auto-accept only when
                                 all hits point to one family.
      3. 'model_raw_ambiguous'  model_raw match hits >1 bases;
                                 candidates.
      4. 'model_raw_stripped_ambiguous'
                                 stripped match hits >1 bases;
                                 candidates.
      5. 'exact_normalized'     vPIC name == final base_model.
      6. 'exact_alias'          vPIC name == a vpic_alias Max
                                 recorded for a family.
      7. 'prefix'               base_model prefix (either way).
      8. 'token_overlap'        shared non-trivial tokens.
      9. 'none'
    """
    vn = norm(vpic_model)
    if not vn:
        return "none", []

    # Tier 1 / 3 (ambiguous): model_raw lookup via the final view.
    bases = model_raw_to_bases.get(vn)
    if bases:
        hits = [f for f in fams if f["base_model"] in bases]
        if len(bases) == 1 and hits:
            return "exact_model_raw", hits
        if hits:
            return "model_raw_ambiguous", hits

    # Tier 2 / 4: stripped model_raw lookup.
    if model_raw_stripped_to_bases:
        sbases = model_raw_stripped_to_bases.get(vn)
        if sbases:
            hits = [f for f in fams if f["base_model"] in sbases]
            if len(sbases) == 1 and hits:
                return "model_raw_stripped", hits
            if hits:
                return "model_raw_stripped_ambiguous", hits

    # Tier 5: exact base_model.
    exact = [f for f in fams if norm(f["base_model"]) == vn]
    if exact:
        return "exact_normalized", exact

    # Tier 6: exact alias.
    if alias_to_base and vn in alias_to_base:
        tgt = alias_to_base[vn]
        hits = [f for f in fams if f["base_model"] == tgt]
        if hits:
            return "exact_alias", hits

    # Tier 4: prefix (either direction) on normalized strings.
    pfx = []
    for f in fams:
        fn = norm(f["base_model"])
        if not fn:
            continue
        if vn.startswith(fn) or fn.startswith(vn):
            pfx.append(f)
    if pfx:
        return "prefix", pfx

    # Tier 5: token overlap.
    vt = tokens(vpic_model)
    tok = []
    for f in fams:
        ft = tokens(f["base_model"])
        if vt & ft:
            tok.append(f)
    if tok:
        return "token_overlap", tok

    return "none", []


def appears_in_epa(
    vpic_model: str,
    adjusted_rows: list[dict],
) -> list[dict]:
    """Return EPA rows (ADJUSTED base_model attached) whose
    model_raw or adjusted base_model contains the normalized
    vPIC model string. Used for the unmatched 'other' split -
    so the base_model printed matches the family the row lives
    in after decisions, not the dissolved EPA label."""
    vn = norm(vpic_model)
    hits = []
    for r in adjusted_rows:
        if (vn in norm(r.get("model_raw") or "")
            or vn in norm(r.get("base_model") or "")):
            hits.append(r)
    return hits


# ---- Writers ------------------------------------------------
def write_matches(rows: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(REVIEW_DIR / "vpic_family_matches.csv",
              "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "make_norm", "base_model", "vpic_make_id", "vpic_make_name",
            "vpic_model_id", "vpic_model_name", "match_tier",
            "evidence_count", "source",
        ])
        w.writeheader()
        for r in rows:
            w.writerow(r)


def write_candidates(rows: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(REVIEW_DIR / "vpic_family_candidates.csv",
              "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "make_norm", "candidate_base_model", "vpic_make_id",
            "vpic_make_name", "vpic_model_id", "vpic_model_name",
            "match_tier", "shared_tokens", "evidence_count", "source",
        ])
        w.writeheader()
        for r in rows:
            w.writerow(r)


def write_make_candidates(rows: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(REVIEW_DIR / "vpic_make_candidates.csv",
              "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "epa_make_norm", "epa_row_count", "rule",
            "vpic_make_id", "vpic_make_name",
            "vpic_model_id", "vpic_model_name", "note",
        ])
        w.writeheader()
        for r in rows:
            w.writerow(r)


def write_coverage_report(
    coverage_after: dict[tuple[str, str], int],
    final_family_count: int | None = None,
    uncovered_year_2000_plus: int | None = None,
) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    focus_makes = ["BMW", "MERCEDESBENZ", "MAZDA", "SCION", "LEXUS"]

    per_a: dict[str, int] = {}
    for (mk, _bm), _ in coverage_after.items():
        per_a[mk] = per_a.get(mk, 0) + 1
    tot_a = len(coverage_after)

    lines: list[str] = []
    lines.append("# vPIC coverage report (Stage 1c)")
    lines.append("")
    lines.append(
        "Families with at least one auto-accepted vPIC model "
        "(tiers `exact_model_raw`, `model_raw_stripped`, "
        "`exact_normalized`, `exact_alias`). Each snapshot "
        "row is sourced from the "
        "`vpic_family_matches.csv` committed at that point."
    )
    lines.append("")
    if final_family_count is not None:
        lines.append(f"Total families in the current family set: "
                     f"**{final_family_count}**.")
    lines.append(f"Covered families now: **{tot_a}**.")
    if uncovered_year_2000_plus is not None:
        lines.append(f"Uncovered families with `year_max >= 2000`: "
                     f"**{uncovered_year_2000_plus}**.")
    lines.append("")
    header_makes = " | ".join(focus_makes)
    lines.append(f"| snapshot | total | {header_makes} |")
    lines.append("|---|---|" + "---|" * len(focus_makes))
    for snap in COVERAGE_SNAPSHOTS:
        row = [snap["label"], str(snap["total_families"])]
        for mk in focus_makes:
            row.append(str(snap["per_make"].get(mk, 0)))
        lines.append("| " + " | ".join(row) + " |")
    now_row = ["**now (post under-merge)**", f"**{tot_a}**"]
    for mk in focus_makes:
        now_row.append(f"**{per_a.get(mk, 0)}**")
    lines.append("| " + " | ".join(now_row) + " |")
    lines.append("")
    lines.append(
        "Coverage counts a family covered if one or more vPIC "
        "model rows land in `vpic_family_matches.csv` for it. "
        "The Stage 1c under-merge both shrinks the family set "
        "(many EPA fragments now merge into one family) and "
        "raises the per-family coverage via aliases and newly "
        "matched merged names."
    )
    (REVIEW_DIR / "vpic_coverage_report.md").write_text(
        "\n".join(lines) + "\n", encoding="utf-8"
    )


def write_unmatched(no_epa: list[dict], other: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(REVIEW_DIR / "vpic_family_unmatched_no_epa.csv",
              "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "make_norm", "vpic_make_id", "vpic_make_name",
            "vpic_model_id", "vpic_model_name", "normalized",
        ])
        w.writeheader()
        for r in no_epa:
            w.writerow(r)
    with open(REVIEW_DIR / "vpic_family_unmatched_other.csv",
              "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "make_norm", "vpic_make_id", "vpic_make_name",
            "vpic_model_id", "vpic_model_name", "epa_hit_count",
            "epa_example_model_raw", "epa_example_base_model",
        ])
        w.writeheader()
        for r in other:
            w.writerow(r)


def write_run_log(
    make_id_map: dict[str, int],
    epa_makes_no_vpic: set[str],
    per_make_counts: dict[int, int],
) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    lines = ["# vPIC lookup run log (Stage 1c)", ""]
    lines.append(f"EPA makes (2000+): **{len(make_id_map) + len(epa_makes_no_vpic)}**")
    lines.append(f"Resolved to a vPIC Make_ID: **{len(make_id_map)}**")
    lines.append(f"Not found in vPIC: **{len(epa_makes_no_vpic)}**")
    if epa_makes_no_vpic:
        lines.append("")
        lines.append("## EPA makes with no vPIC Make_ID")
        for m in sorted(epa_makes_no_vpic):
            lines.append(f"- {m}")
    lines.append("")
    lines.append("## vPIC models returned per make")
    lines.append("")
    lines.append("| make_norm | vpic_make_id | model_count |")
    lines.append("|---|---|---|")
    for make_norm, mid in sorted(make_id_map.items()):
        lines.append(f"| {make_norm} | {mid} | {per_make_counts.get(mid, 0)} |")
    (REVIEW_DIR / "vpic_run_log.md").write_text(
        "\n".join(lines) + "\n", encoding="utf-8"
    )


# ---- Main ---------------------------------------------------
def resolve_make_ids(
    epa_makes: set[str],
    all_makes: list[dict],
) -> tuple[dict[str, int], set[str]]:
    """Normalized-exact match EPA make_norm -> vPIC Make_ID.

    Returns (map, unmatched_epa_makes).
    """
    vpic_by_norm: dict[str, list[dict]] = {}
    for m in all_makes:
        vpic_by_norm.setdefault(norm(m["Make_Name"]), []).append(m)
    out: dict[str, int] = {}
    unmatched: set[str] = set()
    for em in sorted(epa_makes):
        vs = vpic_by_norm.get(norm(em), [])
        if len(vs) == 1:
            out[em] = vs[0]["Make_ID"]
        elif len(vs) > 1:
            # Pick the smallest id (older = more canonical in vPIC).
            out[em] = min(v["Make_ID"] for v in vs)
        else:
            unmatched.add(em)
    return out, unmatched


def load_make_map_overrides() -> dict[str, dict]:
    """Read data/seed/vpic_make_map.csv. Each non-empty row
    yields an override for how an EPA make is matched against
    vPIC. Rows with empty vpic_make_id or filter_type=='none' are
    recorded but produce no vPIC resolution.

    Returned dict: epa_make_norm -> {
      vpic_make_id:int|None, vpic_make_name:str, filter_type:str,
      filter_value:str, strip_prefix:str, note:str
    }
    """
    overrides: dict[str, dict] = {}
    if not MAKE_MAP_CSV.exists():
        return overrides
    with open(MAKE_MAP_CSV, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            mid_str = (r.get("vpic_make_id") or "").strip()
            mid: int | None = int(mid_str) if mid_str else None
            overrides[r["epa_make_norm"]] = {
                "vpic_make_id": mid,
                "vpic_make_name": r.get("vpic_make_name", ""),
                "filter_type": (r.get("filter_type") or "all").strip() or "all",
                "filter_value": (r.get("filter_value") or ""),
                "strip_prefix": (r.get("strip_prefix") or ""),
                "note": r.get("note", ""),
            }
    return overrides


def apply_override_filter(
    results: list[dict],
    override: dict,
) -> list[dict]:
    """Return the subset of vPIC results that satisfy the
    override's filter_type (`all`, `name_exact`, `name_prefix`,
    `name_contains`, `none`). If `strip_prefix` is set, return
    shallow-copied rows with Model_Name shortened accordingly so
    downstream matching sees the effective name."""
    ft = override["filter_type"]
    fv = override["filter_value"]
    sp = override["strip_prefix"]
    if ft == "none":
        return []
    def _keep(m: dict) -> bool:
        name = m.get("Model_Name", "") or ""
        if ft == "all":
            return True
        if ft == "name_exact":
            return name == fv
        if ft == "name_prefix":
            return name.startswith(fv)
        if ft == "name_contains":
            return fv in name
        return False
    kept = [m for m in results if _keep(m)]
    if sp:
        out = []
        for m in kept:
            m2 = dict(m)
            if m2.get("Model_Name", "").startswith(sp):
                m2["Model_Name"] = m2["Model_Name"][len(sp):]
            out.append(m2)
        return out
    return kept


# Coverage snapshots taken from git-committed
# vpic_family_matches.csv at each prior Stage 1c commit via:
#   git show <sha>:outputs/seed/review/vpic_family_matches.csv
#     | count distinct (make_norm, base_model)
# Recorded here so the progression shown in the coverage
# report is reproducible from the committed source.
COVERAGE_SNAPSHOTS = [
    {
        "label": "first run (commit 2cd6178)",
        "total_families": 720,
        "per_make": {"BMW": 21, "MERCEDESBENZ": 22, "MAZDA": 16,
                     "SCION": 0,  "LEXUS": 18},
    },
    {
        "label": "after model_raw tier (commit 5b54d40)",
        "total_families": 722,
        "per_make": {"BMW": 27, "MERCEDESBENZ": 22, "MAZDA": 16,
                     "SCION": 0,  "LEXUS": 18},
    },
    {
        "label": "after approved make map (commit 95bdc2c)",
        "total_families": 739,
        "per_make": {"BMW": 27, "MERCEDESBENZ": 22, "MAZDA": 16,
                     "SCION": 8,  "LEXUS": 18},
    },
]


def collect_make_candidates(
    epa_no_vpic: set[str],
    epa_rows_by_make_raw: dict[str, list[dict]],
    all_makes: list[dict],
    cached_models: dict[int, list[dict]],
) -> list[dict]:
    """Two sources for unresolved EPA makes:

      (a) Prefix / token candidates against vPIC's AllMakes.
      (b) Cross-make: vPIC models that look like they belong to
          an unresolved EPA brand, filed under another make's
          cache (Scion under Toyota, SRT under Dodge).

    No hand-typed lookups. No auto-accept.
    """
    out: list[dict] = []

    # (a) Make-name tiers.
    vpic_by_norm: dict[str, list[dict]] = {}
    for m in all_makes:
        vpic_by_norm.setdefault(norm(m["Make_Name"]), []).append(m)

    for em in sorted(epa_no_vpic):
        ev_count = len(epa_rows_by_make_raw.get(em, []))
        em_norm = norm(em)
        em_toks = tokens(em)

        # Prefix: vPIC Make_Name is a prefix of EPA, or vice versa.
        for m in all_makes:
            mn = norm(m["Make_Name"])
            if not mn or mn == em_norm:
                continue
            if em_norm.startswith(mn) or mn.startswith(em_norm):
                out.append({
                    "epa_make_norm": em,
                    "epa_row_count": ev_count,
                    "rule": "prefix",
                    "vpic_make_id": m["Make_ID"],
                    "vpic_make_name": m["Make_Name"],
                    "vpic_model_id": "",
                    "vpic_model_name": "",
                    "note": "vPIC Make_Name is a prefix of EPA "
                            "make, or vice versa",
                })

        # Token: shared non-trivial token with a vPIC Make_Name.
        # Exclude ones already caught by prefix.
        seen_prefix_ids = {
            r["vpic_make_id"] for r in out
            if r["epa_make_norm"] == em and r["rule"] == "prefix"
        }
        for m in all_makes:
            if m["Make_ID"] in seen_prefix_ids:
                continue
            mn_toks = tokens(m["Make_Name"])
            shared = em_toks & mn_toks
            if shared and norm(m["Make_Name"]) != em_norm:
                out.append({
                    "epa_make_norm": em,
                    "epa_row_count": ev_count,
                    "rule": "token",
                    "vpic_make_id": m["Make_ID"],
                    "vpic_make_name": m["Make_Name"],
                    "vpic_model_id": "",
                    "vpic_model_name": "",
                    "note": "shared token(s): " + ";".join(sorted(shared)),
                })

    # (b) Cross-make: scan cached model lists of makes that likely
    # absorbed an unresolved brand. We ONLY use already-cached
    # vPIC responses - no new live calls. Each target picks the
    # parent make's cached vPIC response and lists models whose
    # name contains the brand token or any of the EPA brand's own
    # model names.
    cross_targets = [
        # (epa_make, parent_make_name, needles) - parent_make_name
        # must match the vPIC AllMakes spelling exactly (uppercase
        # in the vPIC file).
        ("SCION",   ["TOYOTA"],            ["SCION"]),
        # SRT was a Dodge/Chrysler sub-brand; "Viper" is its best-
        # known model and may also live under Dodge/Chrysler.
        ("SRT",     ["DODGE", "CHRYSLER"], ["SRT", "VIPER"]),
    ]
    # Map parent make name -> make_id from AllMakes.
    parent_name_to_id: dict[str, int] = {}
    for m in all_makes:
        parent_name_to_id.setdefault(m["Make_Name"], m["Make_ID"])

    for epa_make, parent_names, needles in cross_targets:
        if epa_make not in epa_no_vpic:
            continue
        for parent_name in parent_names:
            parent_id = parent_name_to_id.get(parent_name)
            if parent_id is None:
                continue
            models = cached_models.get(parent_id, [])
            for v in models:
                mn = norm(v["Model_Name"])
                if any(norm(n) in mn for n in needles):
                    out.append({
                        "epa_make_norm": epa_make,
                        "epa_row_count": len(
                            epa_rows_by_make_raw.get(epa_make, [])
                        ),
                        "rule": "cross_make",
                        "vpic_make_id": v["Make_ID"],
                        "vpic_make_name": v["Make_Name"],
                        "vpic_model_id": v["Model_ID"],
                        "vpic_model_name": v["Model_Name"],
                        "note": f"vPIC files it under {parent_name} "
                                f"(Make_ID={parent_id})",
                    })

    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true",
                    help="Enable network fetches. Default reads cache only.")
    args = ap.parse_args()

    VPIC_DIR.mkdir(parents=True, exist_ok=True)

    # Final-assignment view (post Stage 1b over-merge AND
    # Stage 1c under-merge). apply_undermerge rewrote
    # families_final.csv for load_epa_makes_and_families below.
    from scripts.seed.apply_undermerge import (
        compute_final_assignments, load_aliases,
    )
    assignments = compute_final_assignments()
    aliases_by_fam = load_aliases()

    epa_makes, fams_by_make = load_epa_makes_and_families()
    m_to_bases, adjusted_rows_by_make, m_to_bases_stripped = (
        load_adjusted_row_views(assignments)
    )

    # Build per-make alias lookup: {make_norm: {norm(alias): base}}
    alias_by_make: dict[str, dict[str, str]] = {}
    for (mk, bm), als in aliases_by_fam.items():
        for a in als:
            if not a:
                continue
            alias_by_make.setdefault(mk, {})[norm(a)] = bm

    # Raw-make epa row count (for the make-candidates evidence col).
    epa_rows_by_make_raw: dict[str, list[dict]] = {}
    with open(BB, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if int(r["year"]) >= 2000:
                epa_rows_by_make_raw.setdefault(r["make_norm"], []).append(r)

    all_makes = get_all_makes(args.live)
    make_id_map, epa_no_vpic_initial = resolve_make_ids(epa_makes, all_makes)

    # Apply approved overrides: each row in data/seed/vpic_make_map.csv
    # either resolves a previously-unresolved EPA make to a vPIC
    # Make_ID (with an optional model filter / prefix strip) or
    # records that no vPIC mapping exists.
    overrides = load_make_map_overrides()
    epa_no_vpic = set(epa_no_vpic_initial)
    for em, cfg in overrides.items():
        if cfg["vpic_make_id"] is not None and cfg["filter_type"] != "none":
            make_id_map[em] = cfg["vpic_make_id"]
            epa_no_vpic.discard(em)
        # filter_type == "none" or no id -> keep unresolved

    print(f"EPA makes: {len(epa_makes)}; resolved: {len(make_id_map)}; "
          f"not found in vPIC: {len(epa_no_vpic)} "
          f"(overrides applied: {len([c for c in overrides.values() if c['vpic_make_id'] is not None and c['filter_type'] != 'none'])})")

    matches: list[dict] = []
    candidates: list[dict] = []
    unmatched_no_epa: list[dict] = []
    unmatched_other: list[dict] = []
    per_make_counts: dict[int, int] = {}
    # Keep cached models by make_id for cross-make scans.
    cached_models: dict[int, list[dict]] = {}

    for i, (make_norm, mid) in enumerate(sorted(make_id_map.items()), 1):
        p = models_cache_path(mid)
        if not p.exists():
            if not args.live:
                raise SystemExit(f"missing {p}; re-run with --live")
            print(f"[{i}/{len(make_id_map)}] fetching {make_norm} "
                  f"(Make_ID={mid}) ...")
        results = get_models_for_make_id(mid, args.live)
        per_make_counts[mid] = len(results)
        cached_models[mid] = results

        # If this EPA make has an approved override, apply the
        # model filter (and optional prefix strip) so matching
        # only sees the subset the override covers.
        override = overrides.get(make_norm)
        if override is not None:
            results = apply_override_filter(results, override)

        fams = fams_by_make.get(make_norm, [])
        m_to_b_for_make = m_to_bases.get(make_norm, {})
        m_to_b_stripped_for_make = m_to_bases_stripped.get(make_norm, {})
        adj_rows = adjusted_rows_by_make.get(make_norm, [])

        alias_lookup = alias_by_make.get(make_norm, {})
        for v in results:
            tier, hits = classify_match(
                v["Model_Name"], fams, m_to_b_for_make,
                alias_to_base=alias_lookup,
                model_raw_stripped_to_bases=m_to_b_stripped_for_make,
            )
            common = {
                "make_norm": make_norm,
                "vpic_make_id": v["Make_ID"],
                "vpic_make_name": v["Make_Name"],
                "vpic_model_id": v["Model_ID"],
                "vpic_model_name": v["Model_Name"],
            }
            if tier in ("exact_model_raw", "model_raw_stripped",
                        "exact_normalized", "exact_alias"):
                for h in hits:
                    matches.append({
                        **common,
                        "base_model": h["base_model"],
                        "match_tier": tier,
                        "evidence_count": h["row_count"],
                        "source": "GetModelsForMakeId",
                    })
            elif tier in ("prefix", "token_overlap",
                          "model_raw_ambiguous",
                          "model_raw_stripped_ambiguous"):
                for h in hits:
                    shared = sorted(tokens(v["Model_Name"])
                                    & tokens(h["base_model"]))
                    candidates.append({
                        **common,
                        "candidate_base_model": h["base_model"],
                        "match_tier": tier,
                        "shared_tokens": ";".join(shared),
                        "evidence_count": h["row_count"],
                        "source": "GetModelsForMakeId",
                    })
            else:
                hits_in_epa = appears_in_epa(v["Model_Name"], adj_rows)
                if hits_in_epa:
                    ex = hits_in_epa[0]
                    unmatched_other.append({
                        **common,
                        "epa_hit_count": len(hits_in_epa),
                        "epa_example_model_raw": ex["model_raw"],
                        "epa_example_base_model": ex.get("base_model", ""),
                    })
                else:
                    unmatched_no_epa.append({
                        **common,
                        "normalized": norm(v["Model_Name"]),
                    })

    coverage_after = {
        (r["make_norm"], r["base_model"]): 1 for r in matches
    }

    write_matches(matches)
    write_candidates(candidates)
    write_unmatched(unmatched_no_epa, unmatched_other)
    write_run_log(make_id_map, epa_no_vpic, per_make_counts)
    make_cands = collect_make_candidates(
        epa_no_vpic, epa_rows_by_make_raw, all_makes, cached_models,
    )
    write_make_candidates(make_cands)

    # Compute total family count and uncovered-year>=2000 count
    # for the coverage report, from the current families file.
    total_families = 0
    uncov_year_2000 = 0
    covered_keys = set(coverage_after.keys())
    with open(FAMILIES_CSV, encoding="utf-8", newline="") as _ff:
        for r in csv.DictReader(_ff):
            total_families += 1
            key = (r["make_norm"], r["base_model"])
            try:
                ym = int(r["year_max"])
            except ValueError:
                ym = 0
            if key not in covered_keys and ym >= 2000:
                uncov_year_2000 += 1

    write_coverage_report(
        coverage_after,
        final_family_count=total_families,
        uncovered_year_2000_plus=uncov_year_2000,
    )

    tier_counts: dict[str, int] = {}
    for r in matches:
        tier_counts[r["match_tier"]] = tier_counts.get(r["match_tier"], 0) + 1

    print(f"matches:            {len(matches):>6}  "
          f"(tiers: {tier_counts})")
    print(f"candidates:         {len(candidates):>6}")
    print(f"unmatched (no EPA): {len(unmatched_no_epa):>6}")
    print(f"unmatched (other):  {len(unmatched_other):>6}")
    print(f"make candidates:    {len(make_cands):>6}  "
          f"(for {len(epa_no_vpic)} unresolved EPA makes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
