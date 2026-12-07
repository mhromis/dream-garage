"""Seed Build Stage 1a: families + over-merge audit.

Free, offline. No network, no AI. Reads
`outputs/spike-4/backbone.csv` (produced by Spike 4), groups
2000+ rows by (make_norm, base_model), and emits:

  - `outputs/seed/families.csv`
      one row per family: make_norm, make_display, base_model,
      row count, year range, member model names, body groups,
      size classes, over_merge flag, tier
  - `outputs/seed/review/family_overmerge.csv`
      every flagged family with a tier column
      (must_decide / info); no proposed splits
  - `outputs/seed/review/family_overmerge_summary.md`
      counts per tier; every must_decide family listed

Key is `make_norm` so MINI and Mini collapse into one family.
`make_display` keeps the first raw spelling for display only.

Over-merge rules:
  - body groups: flagged when the family spans more than one.
  - size classes: flagged only when they differ within the
    SAME model year (so a model that grew from compact to
    midsize across generations is not flagged on size alone).

Tiers:
  - must_decide: the family has BOTH a passenger body group
    (car, wagon, two_seater) AND a utility body group
    (suv, pickup, van, minivan). These block commits 5-9.
  - info: every other flagged family. Reported, not gated.

No proposals are written (Max or the lead chat decides splits
per spec).

Run:
    .venv/Scripts/python.exe -m scripts.seed.families
"""
from __future__ import annotations

import csv
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BB = ROOT / "outputs" / "spike-4" / "backbone.csv"
OUT_DIR = ROOT / "outputs" / "seed"
REVIEW_DIR = OUT_DIR / "review"
FAMILIES_CSV = OUT_DIR / "families.csv"
OVERMERGE_CSV = REVIEW_DIR / "family_overmerge.csv"
OVERMERGE_MD = REVIEW_DIR / "family_overmerge_summary.md"


# EPA `VClass` -> body group. Label map; no claim about the
# vehicle beyond EPA's own classification.
VCLASS_TO_BODY_GROUP = {
    "Two Seaters": "two_seater",
    "Minicompact Cars": "car",
    "Subcompact Cars": "car",
    "Compact Cars": "car",
    "Midsize Cars": "car",
    "Large Cars": "car",
    "Small Station Wagons": "wagon",
    "Midsize Station Wagons": "wagon",
    "Small Sport Utility Vehicle 2WD": "suv",
    "Small Sport Utility Vehicle 4WD": "suv",
    "Standard Sport Utility Vehicle 2WD": "suv",
    "Standard Sport Utility Vehicle 4WD": "suv",
    "Sport Utility Vehicle - 2WD": "suv",
    "Sport Utility Vehicle - 4WD": "suv",
    "Small Pickup Trucks 2WD": "pickup",
    "Small Pickup Trucks 4WD": "pickup",
    "Standard Pickup Trucks 2WD": "pickup",
    "Standard Pickup Trucks 4WD": "pickup",
    "Minivan - 2WD": "minivan",
    "Minivan - 4WD": "minivan",
    "Vans, Passenger Type": "van",
    "Vans, Cargo Type": "van",
    "Special Purpose Vehicle 2WD": "special_purpose",
    "Special Purpose Vehicle 4WD": "special_purpose",
    "Special Purpose Vehicles": "special_purpose",
    "Special Purpose Vehicle": "special_purpose",
}

PASSENGER_GROUPS = {"car", "wagon", "two_seater"}
UTILITY_GROUPS = {"suv", "pickup", "van", "minivan"}


def size_class_of(vclass: str) -> str:
    """Strip drivetrain suffixes so '2WD' and '4WD' variants of
    the same size tier collapse. ' - 2WD' / ' - 4WD' must be
    stripped BEFORE ' 2WD' / ' 4WD' or the longer suffixes
    leave a trailing ' - '."""
    v = (vclass or "").strip()
    for suffix in (" - 2WD", " - 4WD", " 2WD", " 4WD"):
        if v.endswith(suffix):
            v = v[: -len(suffix)]
            break
    return v


def load_backbone_2000plus() -> list[dict]:
    with open(BB, encoding="utf-8", newline="") as f:
        return [r for r in csv.DictReader(f) if int(r["year"]) >= 2000]


def build_families(rows: list[dict]) -> dict[tuple[str, str], dict]:
    """Group rows by (make_norm, base_model). make_display is
    the first `make_raw` spelling seen for that make_norm."""
    fams: dict[tuple[str, str], dict] = {}
    # Keep same-year size-class groupings so we can judge whether
    # a size change is intra-year (over-merge signal) or
    # cross-year (model drifted over time).
    for r in rows:
        key = (r["make_norm"], r.get("base_model", "") or "")
        f = fams.setdefault(
            key,
            {
                "make_norm": key[0],
                "make_display": r["make_raw"],
                "base_model": key[1],
                "row_count": 0,
                "year_min": None,
                "year_max": None,
                "model_names": set(),
                "vclasses": set(),
                "body_groups": set(),
                "size_classes": set(),
                # year -> set of size classes seen that year
                "sizes_by_year": defaultdict(set),
            },
        )
        f["row_count"] += 1
        yr = int(r["year"])
        f["year_min"] = yr if f["year_min"] is None else min(f["year_min"], yr)
        f["year_max"] = yr if f["year_max"] is None else max(f["year_max"], yr)
        model_raw = (r.get("model_raw") or "").strip()
        if model_raw:
            f["model_names"].add(model_raw)
        vc = (r.get("v_class") or "").strip()
        if vc:
            f["vclasses"].add(vc)
            bg = VCLASS_TO_BODY_GROUP.get(vc)
            if bg:
                f["body_groups"].add(bg)
            sc = size_class_of(vc)
            f["size_classes"].add(sc)
            f["sizes_by_year"][yr].add(sc)
    return fams


def flag_family(f: dict) -> tuple[bool, str, str]:
    """Return (flagged, tier, reason).

    Over-merge signals:
      - body_groups > 1: always a flag.
      - size classes: flag only when some single year has
        more than one size class in it.
    """
    body_split = len(f["body_groups"]) > 1
    size_split_in_year = any(len(s) > 1 for s in f["sizes_by_year"].values())
    flagged = body_split or size_split_in_year
    if not flagged:
        return False, "", ""
    has_passenger = bool(f["body_groups"] & PASSENGER_GROUPS)
    has_utility = bool(f["body_groups"] & UTILITY_GROUPS)
    reasons: list[str] = []
    if body_split:
        reasons.append(f"body_groups={len(f['body_groups'])}")
    if size_split_in_year:
        # Show one worst year as evidence.
        worst = max(f["sizes_by_year"].items(), key=lambda kv: len(kv[1]))
        reasons.append(
            f"size_split_in_year[{worst[0]}]={len(worst[1])}"
        )
    tier = "must_decide" if (has_passenger and has_utility) else "info"
    return True, tier, "; ".join(reasons)


def _joined(s) -> str:
    return "; ".join(sorted(s))


def write_families_csv(fams: dict[tuple[str, str], dict]) -> None:
    FAMILIES_CSV.parent.mkdir(parents=True, exist_ok=True)
    with open(FAMILIES_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "make_norm", "make_display", "base_model", "row_count",
            "year_min", "year_max", "member_model_names",
            "body_groups", "distinct_body_groups",
            "size_classes", "size_split_in_year",
            "over_merge_flag", "tier",
        ])
        for key in sorted(fams):
            d = fams[key]
            flagged, tier, _ = flag_family(d)
            size_split_in_year = any(
                len(s) > 1 for s in d["sizes_by_year"].values()
            )
            w.writerow([
                d["make_norm"],
                d["make_display"],
                d["base_model"],
                d["row_count"],
                d["year_min"],
                d["year_max"],
                _joined(d["model_names"]),
                _joined(d["body_groups"]),
                len(d["body_groups"]),
                _joined(d["size_classes"]),
                "yes" if size_split_in_year else "no",
                "yes" if flagged else "no",
                tier,
            ])


def write_overmerge_csv(fams: dict[tuple[str, str], dict]) -> list[dict]:
    flagged_rows: list[dict] = []
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(OVERMERGE_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "tier", "make_norm", "make_display", "base_model", "row_count",
            "year_min", "year_max", "member_model_names",
            "body_groups", "distinct_body_groups",
            "size_classes", "size_split_in_year",
            "worst_year_sizes", "reason",
        ])
        for key in sorted(fams):
            d = fams[key]
            flagged, tier, reason = flag_family(d)
            if not flagged:
                continue
            size_split_in_year = any(
                len(s) > 1 for s in d["sizes_by_year"].values()
            )
            if size_split_in_year:
                worst_year, worst_sizes = max(
                    d["sizes_by_year"].items(),
                    key=lambda kv: (len(kv[1]), kv[0]),
                )
                worst_str = f"{worst_year}: {'/'.join(sorted(worst_sizes))}"
            else:
                worst_str = ""
            w.writerow([
                tier,
                d["make_norm"],
                d["make_display"],
                d["base_model"],
                d["row_count"],
                d["year_min"],
                d["year_max"],
                _joined(d["model_names"]),
                _joined(d["body_groups"]),
                len(d["body_groups"]),
                _joined(d["size_classes"]),
                "yes" if size_split_in_year else "no",
                worst_str,
                reason,
            ])
            d["_tier"] = tier
            d["_reason"] = reason
            flagged_rows.append(d)
    return flagged_rows


def write_overmerge_summary(fams: dict[tuple[str, str], dict],
                             flagged: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    total_families = len(fams)
    must = [d for d in flagged if d["_tier"] == "must_decide"]
    info = [d for d in flagged if d["_tier"] == "info"]
    lines: list[str] = []
    lines.append("# Family over-merge review (Stage 1a)")
    lines.append("")
    lines.append(
        "Report-only. Flags each EPA `(make_norm, base_model)` "
        "family whose rows span more than one body group OR more "
        "than one size class in the same model year. No splits "
        "proposed; Max or the lead chat decides."
    )
    lines.append("")
    lines.append(f"Total families (2000+): **{total_families}**.")
    lines.append(f"Flagged **must_decide**: **{len(must)}** "
                 "(passenger + utility body groups). Gates "
                 "commits 5-9 until resolved in "
                 "`data/seed/family_overmerge_decisions.csv`.")
    lines.append(f"Flagged **info**: **{len(info)}** "
                 "(body or intra-year size split; no passenger / "
                 "utility combination).")
    lines.append("")
    lines.append("## must_decide families (every row)")
    lines.append("")
    lines.append(
        "| make | base_model | body groups | row count | year range | reason |"
    )
    lines.append("|---|---|---|---|---|---|")
    for d in sorted(
        must,
        key=lambda d: (-len(d["body_groups"]), -d["row_count"],
                       d["make_norm"], d["base_model"]),
    ):
        lines.append(
            f"| {d['make_display']} | {d['base_model']} | "
            f"{_joined(d['body_groups'])} | {d['row_count']} | "
            f"{d['year_min']}-{d['year_max']} | {d['_reason']} |"
        )
    lines.append("")
    lines.append("Full list with member model names and worst-year "
                 "evidence in `outputs/seed/review/family_overmerge.csv`.")
    OVERMERGE_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    if not BB.exists():
        raise SystemExit(
            f"missing {BB}; run Spike 4 first (produces this file)"
        )
    rows = load_backbone_2000plus()
    fams = build_families(rows)
    write_families_csv(fams)
    flagged = write_overmerge_csv(fams)
    write_overmerge_summary(fams, flagged)
    must = sum(1 for d in flagged if d.get("_tier") == "must_decide")
    info = sum(1 for d in flagged if d.get("_tier") == "info")
    print(f"wrote {FAMILIES_CSV}")
    print(f"wrote {OVERMERGE_CSV}")
    print(f"wrote {OVERMERGE_MD}")
    print(f"total families: {len(fams)}; "
          f"flagged: {len(flagged)} (must_decide={must}, info={info})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
