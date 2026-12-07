"""Seed Build Stage 1c: under-merge review.

Mirror of the over-merge audit. EPA sometimes splits one real
model across several `base_model` families: Porsche 911 landed
under Carrera / Turbo / Targa / GT3, Lexus IS F separate from
IS, Toyota GR Supra from Supra, Mazda Speed 3 from 3, Mazda
MX-5 Miata from MX-5. This script lists each uncovered family
(no accepted vPIC match) with year_max >= 2000 along with
nearby candidates it might really belong to, grouped by make.

Two candidate sources per uncovered family F (make M):
  - `vpic_model`: a vPIC model (from the filtered per-make
    cache) whose name has a prefix or shared non-trivial
    token with F.base_model.
  - `other_family`: another EPA family F' in the same make
    (F' != F) whose base_model has a prefix or shared
    non-trivial token with F.

No proposals. Evidence only. Max decides.

Writes:
  - outputs/seed/review/family_undermerge.csv
  - outputs/seed/review/family_undermerge_summary.md

Run (offline, cache-only):
    .venv/Scripts/python.exe -m scripts.seed.undermerge
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FAMILIES_CSV = ROOT / "outputs" / "seed" / "families_adjusted.csv"
MATCHES_CSV = ROOT / "outputs" / "seed" / "review" / "vpic_family_matches.csv"
MAKE_MAP_CSV = ROOT / "data" / "seed" / "vpic_make_map.csv"
VPIC_DIR = ROOT / "outputs" / "seed" / "vpic"
REVIEW_DIR = ROOT / "outputs" / "seed" / "review"

OUT_CSV = REVIEW_DIR / "family_undermerge.csv"
OUT_MD = REVIEW_DIR / "family_undermerge_summary.md"

FOCUS_MAKES_ORDER = [
    "PORSCHE", "FERRARI", "MCLAREN AUTOMOTIVE",
    "MERCEDESBENZ", "MAZDA", "LEXUS", "TOYOTA",
]


# ---- Normalization + tokens (mirror of vpic_lookup) ---------
import re
_NON_ALNUM = re.compile(r"[^A-Z0-9]+")
_TRIVIAL_TOKENS = {
    "THE", "AND", "OF", "SERIES", "CLASS",
    "AUTOMOTIVE", "AUTOMOBILE", "AUTO", "AUTOS",
    "MOTORS", "MOTOR", "GROUP", "CORP", "CORPORATION",
    "COMPANY", "INC", "LLC", "LTD", "LP",
    "PERFORMANCE", "VEHICLES", "VEHICLE",
    "INDUSTRY", "INDUSTRIES", "LIMITED",
}


def norm(s: str) -> str:
    return _NON_ALNUM.sub("", (s or "").upper())


def tokens(s: str) -> set[str]:
    # Keep digit-only single-char tokens so Mazda model names
    # like '3', '6' count as evidence against 'Speed 3' / 'Mazda6'.
    # Single letters are dropped (too noisy).
    out: set[str] = set()
    for t in re.split(r"[^A-Z0-9]+", (s or "").upper()):
        if not t or t in _TRIVIAL_TOKENS:
            continue
        if len(t) >= 2 or t.isdigit():
            out.add(t)
    return out


# ---- Loaders ------------------------------------------------
def load_families() -> list[dict]:
    with open(FAMILIES_CSV, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def load_covered_keys() -> set[tuple[str, str]]:
    cov: set[tuple[str, str]] = set()
    with open(MATCHES_CSV, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            cov.add((r["make_norm"], r["base_model"]))
    return cov


def load_make_map() -> dict[str, dict]:
    if not MAKE_MAP_CSV.exists():
        return {}
    out: dict[str, dict] = {}
    with open(MAKE_MAP_CSV, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            mid = (r.get("vpic_make_id") or "").strip()
            out[r["epa_make_norm"]] = {
                "vpic_make_id": int(mid) if mid else None,
                "filter_type": (r.get("filter_type") or "all").strip() or "all",
                "filter_value": r.get("filter_value") or "",
                "strip_prefix": r.get("strip_prefix") or "",
            }
    return out


def load_vpic_models_for_make(
    make_norm: str,
    default_make_id: int | None,
    overrides: dict[str, dict],
) -> list[dict]:
    """Return the vPIC models for this EPA make, after applying
    any approved override filter / prefix strip. Reads cache
    only; returns [] when no cache or no mapping."""
    o = overrides.get(make_norm)
    mid = o["vpic_make_id"] if (o and o["vpic_make_id"]) else default_make_id
    if mid is None:
        return []
    p = VPIC_DIR / f"GetModelsForMakeId_{mid}.json"
    if not p.exists():
        return []
    results = json.loads(p.read_text(encoding="utf-8"))["Results"]
    if o is None:
        return results
    ft = o["filter_type"]
    fv = o["filter_value"]
    sp = o["strip_prefix"]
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


# ---- Make resolution (read run_log for the base make map) ---
def load_run_log_make_ids() -> dict[str, int]:
    """Parse outputs/seed/review/vpic_run_log.md to recover the
    EPA make_norm -> vPIC Make_ID map used by the matching run.
    Avoids re-fetching GetAllMakes."""
    p = REVIEW_DIR / "vpic_run_log.md"
    if not p.exists():
        return {}
    out: dict[str, int] = {}
    in_table = False
    for line in p.read_text(encoding="utf-8").splitlines():
        if line.startswith("| make_norm"):
            in_table = True
            continue
        if not in_table:
            continue
        if not line.startswith("|"):
            if line.strip() == "":
                continue
            in_table = False
            continue
        parts = [p.strip() for p in line.strip("|").split("|")]
        if len(parts) < 3:
            continue
        if parts[0] == "make_norm" or parts[0].startswith("---"):
            continue
        try:
            out[parts[0]] = int(parts[1])
        except ValueError:
            continue
    return out


# ---- Matching -----------------------------------------------
def prefix_or_token(
    a: str, b: str,
) -> tuple[str | None, list[str]]:
    """Return (rule, shared_tokens).

    rule is 'prefix' if normalized A startswith B (or vice
    versa) and both are non-empty; else 'token' if the two
    share a non-trivial token; else None.
    """
    an, bn = norm(a), norm(b)
    if not an or not bn or an == bn:
        return None, []
    if an.startswith(bn) or bn.startswith(an):
        shared = sorted(tokens(a) & tokens(b))
        return "prefix", shared
    shared = sorted(tokens(a) & tokens(b))
    if shared:
        return "token", shared
    return None, []


# ---- Writers ------------------------------------------------
FIELDS = [
    "make_norm", "base_model", "row_count", "year_min", "year_max",
    "candidate_type", "candidate_name", "match_rule",
    "shared_tokens", "candidate_evidence",
]


def write_undermerge_csv(rows: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(OUT_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        for r in rows:
            w.writerow(r)


def _make_sort_key(make: str) -> tuple[int, str]:
    if make in FOCUS_MAKES_ORDER:
        return (FOCUS_MAKES_ORDER.index(make), "")
    return (len(FOCUS_MAKES_ORDER), make)


def write_summary(
    uncovered_total: int,
    with_candidates_per_make: dict[str, int],
    without_candidates_per_make: dict[str, int],
    total_uncovered_year_2000_plus: int,
) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    lines: list[str] = []
    lines.append("# Family under-merge review (Stage 1c)")
    lines.append("")
    lines.append(
        "Mirror of the over-merge audit. Flags each uncovered "
        "family (no accepted vPIC match) with "
        "`year_max >= 2000` that has a nearby vPIC model or "
        "another EPA family in the same make as a possible "
        "under-merge candidate. Evidence only; nothing proposed."
    )
    lines.append("")
    lines.append(f"Uncovered families (year_max >= 2000): "
                 f"**{total_uncovered_year_2000_plus}**.")
    lines.append(f"With at least one candidate: "
                 f"**{sum(with_candidates_per_make.values())}**.")
    lines.append(f"With no candidate (true orphans, not listed "
                 f"in the CSV): **{sum(without_candidates_per_make.values())}**.")
    lines.append("")
    lines.append("## With-candidate count per make")
    lines.append("")
    lines.append("Priority makes first; then every other make with "
                 "at least one with-candidate row.")
    lines.append("")
    lines.append("| make | with_candidates | without_candidates |")
    lines.append("|---|---|---|")
    all_makes = set(with_candidates_per_make) | set(without_candidates_per_make)
    for mk in sorted(all_makes, key=_make_sort_key):
        wc = with_candidates_per_make.get(mk, 0)
        nc = without_candidates_per_make.get(mk, 0)
        if wc == 0 and nc == 0:
            continue
        lines.append(f"| {mk} | {wc} | {nc} |")
    lines.append("")
    lines.append("Full rows in `outputs/seed/review/family_undermerge.csv`.")
    OUT_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


# ---- Main ---------------------------------------------------
def main() -> int:
    families = load_families()
    covered = load_covered_keys()
    overrides = load_make_map()
    make_id_map = load_run_log_make_ids()

    # Group families by make.
    fams_by_make: dict[str, list[dict]] = {}
    for f in families:
        fams_by_make.setdefault(f["make_norm"], []).append(f)

    with_cands_per_make: dict[str, int] = {}
    without_cands_per_make: dict[str, int] = {}
    total_uncov = 0

    rows: list[dict] = []
    for make_norm in sorted(fams_by_make, key=_make_sort_key):
        fams = fams_by_make[make_norm]
        default_mid = make_id_map.get(make_norm)
        vpic_models = load_vpic_models_for_make(
            make_norm, default_mid, overrides,
        )

        for f in fams:
            key = (f["make_norm"], f["base_model"])
            try:
                ymax = int(f["year_max"])
            except ValueError:
                continue
            if key in covered or ymax < 2000:
                continue
            total_uncov += 1

            candidates: list[dict] = []

            for v in vpic_models:
                rule, shared = prefix_or_token(
                    v.get("Model_Name", ""), f["base_model"],
                )
                if rule is None:
                    continue
                candidates.append({
                    **{k: f.get(k, "") for k in
                       ["make_norm", "base_model", "row_count",
                        "year_min", "year_max"]},
                    "candidate_type": "vpic_model",
                    "candidate_name": v.get("Model_Name", ""),
                    "match_rule": rule,
                    "shared_tokens": ";".join(shared),
                    "candidate_evidence":
                        f"vPIC Model_ID={v.get('Model_ID')}; "
                        f"vPIC Make_Name={v.get('Make_Name')}",
                })

            for other in fams:
                if other["base_model"] == f["base_model"]:
                    continue
                rule, shared = prefix_or_token(
                    other["base_model"], f["base_model"],
                )
                if rule is None:
                    continue
                candidates.append({
                    **{k: f.get(k, "") for k in
                       ["make_norm", "base_model", "row_count",
                        "year_min", "year_max"]},
                    "candidate_type": "other_family",
                    "candidate_name": other["base_model"],
                    "match_rule": rule,
                    "shared_tokens": ";".join(shared),
                    "candidate_evidence":
                        f"EPA family '{other['base_model']}' "
                        f"({other['row_count']} rows, "
                        f"{other['year_min']}-{other['year_max']})",
                })

            if candidates:
                with_cands_per_make[make_norm] = (
                    with_cands_per_make.get(make_norm, 0) + 1
                )
                rows.extend(candidates)
            else:
                without_cands_per_make[make_norm] = (
                    without_cands_per_make.get(make_norm, 0) + 1
                )

    write_undermerge_csv(rows)
    write_summary(
        uncovered_total=total_uncov,
        with_candidates_per_make=with_cands_per_make,
        without_candidates_per_make=without_cands_per_make,
        total_uncovered_year_2000_plus=total_uncov,
    )
    print(f"uncovered families (year_max >= 2000): {total_uncov}")
    print(f"with at least one candidate: "
          f"{sum(with_cands_per_make.values())}")
    print(f"without candidate (orphan): "
          f"{sum(without_cands_per_make.values())}")
    print(f"total candidate rows: {len(rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
