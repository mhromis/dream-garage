"""Seed Build Stage 1b: apply the family over-merge decisions.

Free, offline. Reads
`data/seed/family_overmerge_decisions.csv` and translates each
plain-language `rows_selector` into an exact (model_raw, year)
matcher. Emits:

  - outputs/seed/review/decision_rules.md
      every decision row with its selector text and the exact
      Python rule used; keep decisions and body overrides listed
      for the record.
  - outputs/seed/review/decision_matches.csv
      one row per decision row: matched EPA row count, distinct
      model names, year range. Zero-match rows and double-matched
      EPA rows are reported and abort the run.
  - outputs/seed/review/decision_to_review.csv
      rows parked for review (not placed in any family).
  - outputs/seed/review/decision_excluded.csv
      rows removed from the seed per `exclude_rows`.
  - outputs/seed/families_adjusted.csv
      families rebuilt after decisions applied (same columns as
      families.csv, plus `changed_from`).
  - outputs/seed/review/families_changed.md
      before/after family count and a table of every family that
      gained or lost rows, or appeared / disappeared.

Flags:
    --apply-rogue-sport-merge
        Apply decision 33a (Nissan Rogue Sport -> Rogue).
        Default off; row 33a is pending Max's confirmation.

Run:
    .venv/Scripts/python.exe -m scripts.seed.apply_decisions
"""
from __future__ import annotations

import argparse
import csv
import re
import sys
from collections import defaultdict
from pathlib import Path

from scripts.seed.families import (
    OUT_DIR,
    REVIEW_DIR,
    build_families,
    flag_family,
    load_backbone_2000plus,
    _joined,
)

ROOT = Path(__file__).resolve().parents[2]
DECISIONS_CSV = ROOT / "data" / "seed" / "family_overmerge_decisions.csv"

RULES_MD = REVIEW_DIR / "decision_rules.md"
MATCHES_CSV = REVIEW_DIR / "decision_matches.csv"
TO_REVIEW_CSV = REVIEW_DIR / "decision_to_review.csv"
EXCLUDED_CSV = REVIEW_DIR / "decision_excluded.csv"
ADJUSTED_CSV = OUT_DIR / "families_adjusted.csv"
CHANGED_MD = REVIEW_DIR / "families_changed.md"


# --------------------------------------------------------------
# Matcher table: keyed by (id, rows_selector exact text from CSV).
# Each entry is (matcher_fn, rule_description, review_subset_fn).
# matcher_fn(row) -> bool;  the match is scoped to rows whose
# source (make_norm, base_model) equals the decision row.
# review_subset_fn, if not None, picks which matched rows go to
# review instead of being placed in the target family.
# --------------------------------------------------------------
def _yr(r: dict) -> int:
    return int(r["year"])


def _m(r: dict) -> str:
    return (r.get("model_raw") or "").strip()


def _starts_any(s: str, stems: tuple[str, ...]) -> bool:
    return any(s.startswith(stem) for stem in stems)


_BMW_M2 = re.compile(r"^M2($|\s|35i|40i)")
_BMW_M3 = re.compile(r"^M3($|\s|40i)")
_BMW_M4 = re.compile(r"^M4($|\s|40i)")
_BMW_M5 = re.compile(r"^M5($|\s|50i)")
_BMW_M6 = re.compile(r"^M6($|\s)")
_BMW_M8 = re.compile(r"^M8($|\s|50i)")


MATCHER_TABLE: dict[tuple[str, str], dict] = {

    # --- AUDI Allroad ---
    ("1", "year 2001-2005"): {
        "matcher": lambda r: 2001 <= _yr(r) <= 2005,
        "rule": "year in [2001, 2005]",
    },
    ("1", "year 2013-2018"): {
        # 2018 is covered by appended decision 1b (split to A4); narrow
        # this rule to year in [2013, 2017] so the two don't overlap.
        # EPA files no 2017 Allroad row (2017 is already an A4 row), so
        # this effectively covers 2013-2016. The to_review subset is
        # removed: Max/lead confirmed on 2026-11-18 that no row is a
        # duplicate.
        "matcher": lambda r: 2013 <= _yr(r) <= 2017,
        "rule": ("year in [2013, 2017]  (narrowed from [2013, 2018]; "
                 "2018 moved to decision 1b)"),
    },
    ("1b", "year 2018"): {
        "matcher": lambda r: _yr(r) == 2018,
        "rule": "year == 2018",
    },

    # --- BMW M ---
    ("3", "model_raw starts M2 / M235i / M240i"): {
        "matcher": lambda r: bool(_BMW_M2.match(_m(r))),
        "rule": "regex ^M2($|\\s|35i|40i)",
    },
    ("3", "model_raw starts M3 / M340i"): {
        "matcher": lambda r: bool(_BMW_M3.match(_m(r))),
        "rule": "regex ^M3($|\\s|40i)",
    },
    ("3", "model_raw starts M4 (incl GTS, DTM) / M440i"): {
        "matcher": lambda r: bool(_BMW_M4.match(_m(r))),
        "rule": "regex ^M4($|\\s|40i)",
    },
    ("3", "model_raw starts M5 (incl Touring) / M550i"): {
        "matcher": lambda r: bool(_BMW_M5.match(_m(r))),
        "rule": "regex ^M5($|\\s|50i)",
    },
    ("3", "model_raw starts M6"): {
        "matcher": lambda r: bool(_BMW_M6.match(_m(r))),
        "rule": "regex ^M6($|\\s)",
    },
    ("3", "model_raw starts M760i"): {
        "matcher": lambda r: _m(r).startswith("M760i"),
        "rule": "startswith 'M760i'",
    },
    ("3", "model_raw starts M8 / M850i"): {
        "matcher": lambda r: bool(_BMW_M8.match(_m(r))),
        "rule": "regex ^M8($|\\s|50i)",
    },
    ("3", "model_raw X5 M"): {
        "matcher": lambda r: _m(r).startswith("X5 M"),
        "rule": "startswith 'X5 M'",
    },
    ("3", "model_raw X6 M"): {
        "matcher": lambda r: _m(r).startswith("X6 M"),
        "rule": "startswith 'X6 M'",
    },
    ("3", "model_raw M Coupe / M Roadster, years 2000-2001"): {
        "matcher": lambda r: _m(r) in {"M Coupe", "M Roadster"}
                             and 2000 <= _yr(r) <= 2001,
        "rule": "model_raw in {'M Coupe','M Roadster'} and year in [2000,2001]",
    },

    # --- FIAT 500 ---
    ("9", "model_raw 500 L"): {
        "matcher": lambda r: "500 L" in _m(r),
        "rule": "'500 L' in model_raw",
    },
    ("9", "model_raw 500X AWD"): {
        "matcher": lambda r: "500X AWD" in _m(r),
        "rule": "'500X AWD' in model_raw",
    },

    # --- FORD Taurus ---
    ("11", "model_raw starts Taurus X"): {
        "matcher": lambda r: _m(r).startswith("Taurus X"),
        "rule": "startswith 'Taurus X'",
    },

    # --- HYUNDAI Ioniq 5 ---
    ("15", "model_raw Ioniq 5 Robo taxi"): {
        "matcher": lambda r: "Ioniq 5 Robo taxi" in _m(r),
        "rule": "'Ioniq 5 Robo taxi' in model_raw",
    },

    # --- MB EQE ---
    ("23", "model_raw contains (SUV)"): {
        "matcher": lambda r: "(SUV)" in _m(r),
        "rule": "'(SUV)' in model_raw",
    },

    # --- MB EQS ---
    ("24", "model_raw contains (SUV) (incl Maybach EQS 680)"): {
        "matcher": lambda r: "(SUV)" in _m(r),
        "rule": "'(SUV)' in model_raw",
    },

    # --- MB GLC-Class ---
    ("27", "model_raw contains Coupe or (coupe)"): {
        "matcher": lambda r: "Coupe" in _m(r) or "(coupe)" in _m(r),
        "rule": "'Coupe' in model_raw or '(coupe)' in model_raw",
    },

    # --- MB GLE-Class ---
    ("27a", "model_raw contains Coupe or (coupe)"): {
        "matcher": lambda r: "Coupe" in _m(r) or "(coupe)" in _m(r),
        "rule": "'Coupe' in model_raw or '(coupe)' in model_raw",
    },

    # --- PORSCHE Cayenne ---
    ("27b", "model_raw contains Coupe, except 'Cayenne / Cayenne Coupe'"): {
        "matcher": lambda r: "Coupe" in _m(r)
                             and _m(r) != "Cayenne / Cayenne Coupe",
        "rule": "'Coupe' in model_raw and model_raw != 'Cayenne / Cayenne Coupe'",
        # The 'Cayenne / Cayenne Coupe' row itself stays in Cayenne
        # and is logged to the review file separately.
        "extra_review_matcher":
            lambda r: _m(r) == "Cayenne / Cayenne Coupe",
        "extra_review_rule": "model_raw == 'Cayenne / Cayenne Coupe'",
    },

    # --- MINI Countryman ---
    ("28a", "model_raw contains Countryman Coupe (2013)"): {
        # Superseded by 28b: Max confirmed the 8 rows are the EPA's
        # first-year Paceman naming, not duplicates. 28b routes them.
        "superseded_by": "28b",
        "rule": "(SUPERSEDED by 28b; see 28b for the active rule)",
    },
    ("28b", "2013 Countryman Coupe rows"): {
        "matcher": lambda r: "Countryman Coupe" in _m(r) and _yr(r) == 2013,
        "rule": "'Countryman Coupe' in model_raw and year == 2013",
    },

    # --- MINI John Cooper Works ---
    ("29", "JCW / John Cooper Works Hardtop, 2 Door, Convertible, "
     "Coupe, GP, GP-2"): {
        "matcher": lambda r: (
            _m(r) in {
                "JCW 2 Door", "JCW Convertible", "JCW Hardtop 2 Door",
                "John Cooper Works Convertible", "John Cooper Works Coupe",
                "John Cooper Works GP", "John Cooper Works GP-2",
                "John Cooper Works Hardtop",
                "John Cooper Works Hardtop 2 door",
            }
        ),
        "rule": ("model_raw in {JCW 2 Door, JCW Convertible, JCW Hardtop 2 "
                 "Door, John Cooper Works Convertible/Coupe/GP/GP-2/"
                 "Hardtop/Hardtop 2 door}"),
    },
    ("29", "JCW Countryman"): {
        "matcher": lambda r: _m(r).startswith("JCW Countryman"),
        "rule": "startswith 'JCW Countryman'",
    },
    ("29", "John Cooper Works Clubman"): {
        "matcher": lambda r: _m(r).startswith("John Cooper Works Clubman"),
        "rule": "startswith 'John Cooper Works Clubman'",
    },
    ("29", "model_raw exactly 'John Cooper Works' (2009-2013)"): {
        # Superseded by 29b: Max confirmed body hatchback (hardtop).
        "superseded_by": "29b",
        "rule": "(SUPERSEDED by 29b; see 29b for the active rule)",
    },
    ("29b", "model_raw exactly John Cooper Works (2009-2013)"): {
        "matcher": lambda r: _m(r) == "John Cooper Works"
                             and 2009 <= _yr(r) <= 2013,
        "rule": "model_raw == 'John Cooper Works' and year in [2009, 2013]",
    },

    # --- NISSAN Rogue Sport (behind flag) ---
    ("33a", "all rows"): {
        "matcher": lambda r: True,
        "rule": "all rows in Nissan Rogue Sport",
        "flag_required": "apply_rogue_sport_merge",
    },

    # --- SUBARU Legacy/Outback ---
    ("35", "model_raw starts Legacy (no Outback in name)"): {
        "matcher": lambda r: _m(r).startswith("Legacy")
                             and "Outback" not in _m(r),
        "rule": "startswith 'Legacy' and 'Outback' not in model_raw",
    },
    ("35", "model_raw starts Outback"): {
        "matcher": lambda r: _m(r).startswith("Outback"),
        "rule": "startswith 'Outback'",
    },
    ("35", "combined rows: '(incl. Outback)' and 'Legacy/Outback' (2002-2004)"): {
        "matcher": lambda r: ("(incl. Outback)" in _m(r)
                              or _m(r).startswith("Legacy/Outback"))
                             and 2002 <= _yr(r) <= 2004,
        "rule": ("('(incl. Outback)' in model_raw or startswith "
                 "'Legacy/Outback') and year in [2002, 2004]"),
        # Combined rows -> review; one EPA row covers both cars.
        "review_subset": lambda r: True,
        "review_rule": "all matched rows (combined-car EPA rows)",
    },

    # --- SUBARU Impreza/Outback Sport ---
    ("35a", "all rows"): {
        "matcher": lambda r: True,
        "rule": "all rows in Subaru Impreza/Outback Sport",
    },
}


# --------------------------------------------------------------
# Decision loading and application
# --------------------------------------------------------------
def load_decisions() -> list[dict]:
    with open(DECISIONS_CSV, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def decision_key(d: dict) -> tuple[str, str]:
    return (d["id"], d.get("rows_selector", "") or "")


def apply(
    rows: list[dict],
    decisions: list[dict],
    apply_rogue_sport: bool,
) -> tuple[list[dict], list[dict], list[dict], list[dict], list[dict]]:
    """Return (adjusted_rows, match_log, review_rows, excluded_rows,
    rule_log). Aborts on error.

    adjusted_rows: new row dicts with mutated base_model (or
        removed when excluded / sent to review).
    match_log: one dict per decision rule applied: id, selector,
        matched count, model names, years, target, action.
    review_rows: rows parked for review, with extra fields
        decision_id and reason.
    excluded_rows: rows removed by exclude_rows, with
        decision_id, reason.
    rule_log: one dict per decision row (including keep /
        body_override / unapplied flag rows): id, action, selector,
        rule text, target, body_override.
    """
    # Index backbone rows by (make_norm, base_model).
    by_family: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in rows:
        by_family[(r["make_norm"], r.get("base_model", "") or "")].append(r)

    # Row identity for dedup: (epa_id).
    def _id(r: dict) -> str:
        return r["epa_id"]

    rule_log: list[dict] = []
    match_log: list[dict] = []
    review_rows: list[dict] = []
    excluded_rows: list[dict] = []
    moves: dict[str, tuple[str, str]] = {}  # epa_id -> new (make_norm, base_model)
    drops: set[str] = set()  # epa_id -> removed entirely
    # Track which decision claimed each epa_id (for double-match detection).
    claimed_by: dict[str, str] = {}

    errors: list[str] = []
    zero_match: list[dict] = []

    for d in decisions:
        did = d["id"]
        selector = d.get("rows_selector", "") or ""
        action = d["decision"]
        target = d.get("target_base_model", "") or ""
        new_family = (d.get("new_family", "") or "").strip().lower() == "yes"
        body_override = d.get("body_override", "") or ""
        to_review_note = d.get("to_review", "") or ""
        src_key = (d["make_norm"], d["base_model"])
        src_rows = by_family.get(src_key, [])

        # Record for the rules md.
        rule_entry = {
            "id": did,
            "make_norm": d["make_norm"],
            "base_model": d["base_model"],
            "action": action,
            "selector": selector,
            "rule": "",
            "target": target,
            "new_family": "yes" if new_family else "",
            "body_override": body_override,
            "to_review_note": to_review_note,
            "notes": d.get("note", "") or "",
        }

        if action == "keep":
            rule_entry["rule"] = "(no-op; family stays as-is)"
            rule_log.append(rule_entry)
            continue

        # Lookup matcher.
        key = (did, selector)
        entry = MATCHER_TABLE.get(key)
        if entry is None:
            errors.append(
                f"no matcher for decision id={did} selector={selector!r}"
            )
            rule_entry["rule"] = "ERROR: no matcher"
            rule_log.append(rule_entry)
            continue

        # Superseded: log and skip, no matching, no match-log row.
        if entry.get("superseded_by"):
            rule_entry["rule"] = entry["rule"]
            rule_entry["notes"] = (
                rule_entry["notes"]
                + (" (superseded by " + entry["superseded_by"] + ")")
            ).strip()
            rule_log.append(rule_entry)
            continue

        matcher = entry["matcher"]
        rule_entry["rule"] = entry["rule"]

        # Flag gate (Rogue Sport).
        flag_required = entry.get("flag_required")
        if flag_required == "apply_rogue_sport_merge" and not apply_rogue_sport:
            rule_entry["rule"] += "  [SKIPPED: --apply-rogue-sport-merge off]"
            rule_log.append(rule_entry)
            continue

        matched = [r for r in src_rows if matcher(r)]

        # Double-match check.
        for r in matched:
            if _id(r) in claimed_by and claimed_by[_id(r)] != f"{did}::{selector}":
                errors.append(
                    f"double-match: epa_id={r['epa_id']} "
                    f"{r['model_raw']!r} {r['year']} claimed by "
                    f"[{claimed_by[_id(r)]}] and [{did}::{selector}]"
                )
            claimed_by[_id(r)] = f"{did}::{selector}"

        # Record to rule log.
        rule_log.append(rule_entry)

        # Record to match log.
        model_names = sorted({r["model_raw"] for r in matched})
        years = sorted({int(r["year"]) for r in matched})
        match_log.append({
            "id": did,
            "make_norm": d["make_norm"],
            "base_model": d["base_model"],
            "action": action,
            "selector": selector,
            "target": target,
            "new_family": "yes" if new_family else "",
            "matched_count": len(matched),
            "distinct_model_names": "; ".join(model_names),
            "year_min": min(years) if years else "",
            "year_max": max(years) if years else "",
        })

        if not matched:
            zero_match.append({
                "id": did,
                "selector": selector,
                "source": f"{d['make_norm']}/{d['base_model']}",
            })
            continue

        # Figure out review subset (if any).
        review_fn = entry.get("review_subset")
        extra_review_fn = entry.get("extra_review_matcher")
        if extra_review_fn is not None:
            # Log rows that match extra_review_matcher (always from
            # source rows) to the review file while leaving them in
            # the source family.
            for r in src_rows:
                if extra_review_fn(r):
                    review_rows.append({
                        **r,
                        "decision_id": did,
                        "reason": to_review_note
                                  or entry.get("extra_review_rule", ""),
                    })

        for r in matched:
            in_review = review_fn is not None and review_fn(r)

            if action == "exclude_rows":
                drops.add(_id(r))
                excluded_rows.append({
                    **r,
                    "decision_id": did,
                    "reason": d.get("note", ""),
                })
                continue

            if in_review:
                drops.add(_id(r))
                review_rows.append({
                    **r,
                    "decision_id": did,
                    "reason": to_review_note or entry.get("review_rule", ""),
                })
                continue

            if action in ("split", "merge"):
                if not target:
                    errors.append(
                        f"{did}::{selector}: action={action} needs target"
                    )
                    continue
                moves[_id(r)] = (d["make_norm"], target)

    # Zero-match is an error per the spec.
    if zero_match:
        for z in zero_match:
            errors.append(
                f"zero-match: decision id={z['id']} selector={z['selector']!r} "
                f"source={z['source']}"
            )

    if errors:
        print("ERRORS during decision application:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        raise SystemExit(1)

    # Rebuild the row list.
    adjusted: list[dict] = []
    for r in rows:
        eid = _id(r)
        if eid in drops:
            continue
        if eid in moves:
            new_make, new_base = moves[eid]
            r2 = dict(r)
            r2["base_model"] = new_base
            r2["make_norm"] = new_make
            adjusted.append(r2)
        else:
            adjusted.append(r)

    return adjusted, match_log, review_rows, excluded_rows, rule_log


# --------------------------------------------------------------
# Writers
# --------------------------------------------------------------
def write_rules_md(rule_log: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    lines: list[str] = []
    lines.append("# Family over-merge decision rules (Stage 1b)")
    lines.append("")
    lines.append(
        "Generated by `scripts/seed/apply_decisions.py` from "
        "`data/seed/family_overmerge_decisions.csv`. The CSV's "
        "`rows_selector` column is plain language; each non-keep "
        "rule here is the exact Python predicate used to match "
        "rows (model_raw, year) within the source family."
    )
    lines.append("")
    lines.append(
        "| id | make | base_model | action | selector | rule | "
        "target | new_family | body_override | to_review | note |"
    )
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|")
    for e in rule_log:
        lines.append(
            f"| {e['id']} | {e['make_norm']} | {e['base_model']} | "
            f"{e['action']} | {e['selector']} | `{e['rule']}` | "
            f"{e['target']} | {e['new_family']} | {e['body_override']} | "
            f"{e['to_review_note']} | {e['notes']} |"
        )
    RULES_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_matches_csv(match_log: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(MATCHES_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "id", "make_norm", "base_model", "action", "selector",
            "target", "new_family",
            "matched_count", "distinct_model_names", "year_min", "year_max",
        ])
        w.writeheader()
        for row in match_log:
            w.writerow(row)


def write_review_csv(review_rows: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(TO_REVIEW_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "decision_id", "make_norm", "base_model", "model_raw",
            "year", "v_class", "reason",
        ])
        for r in review_rows:
            w.writerow([
                r["decision_id"], r["make_norm"], r.get("base_model", ""),
                r["model_raw"], r["year"], r.get("v_class", ""),
                r["reason"],
            ])


def write_excluded_csv(excluded_rows: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(EXCLUDED_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "decision_id", "make_norm", "base_model", "model_raw",
            "year", "v_class", "reason",
        ])
        for r in excluded_rows:
            w.writerow([
                r["decision_id"], r["make_norm"], r.get("base_model", ""),
                r["model_raw"], r["year"], r.get("v_class", ""),
                r["reason"],
            ])


def write_adjusted_families(
    fams_before: dict,
    fams_after: dict,
) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with open(ADJUSTED_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "make_norm", "make_display", "base_model", "row_count",
            "year_min", "year_max", "member_model_names",
            "body_groups", "distinct_body_groups",
            "size_classes", "size_split_in_year",
            "over_merge_flag", "tier", "changed_from",
        ])
        for key in sorted(fams_after):
            d = fams_after[key]
            flagged, tier, _ = flag_family(d)
            size_split_in_year = any(
                len(s) > 1 for s in d["sizes_by_year"].values()
            )
            before = fams_before.get(key)
            if before is None:
                changed_from = "new"
            elif before["row_count"] != d["row_count"]:
                changed_from = (f"{before['row_count']} -> {d['row_count']} rows")
            else:
                changed_from = ""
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
                changed_from,
            ])


def write_changed_md(
    fams_before: dict,
    fams_after: dict,
    review_count: int,
    excluded_count: int,
) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    keys = set(fams_before) | set(fams_after)
    changed = []
    for key in sorted(keys):
        b = fams_before.get(key)
        a = fams_after.get(key)
        if b is None:
            changed.append((key, 0, a["row_count"], "new"))
        elif a is None:
            changed.append((key, b["row_count"], 0, "dissolved"))
        elif b["row_count"] != a["row_count"]:
            changed.append((key, b["row_count"], a["row_count"], "changed"))
    lines: list[str] = []
    lines.append("# Families after decisions (Stage 1b)")
    lines.append("")
    lines.append(f"Before: **{len(fams_before)}** families.")
    lines.append(f"After:  **{len(fams_after)}** families.")
    lines.append(f"To review: **{review_count}** rows.")
    lines.append(f"Excluded: **{excluded_count}** rows.")
    lines.append("")
    lines.append("## Changed families")
    lines.append("")
    lines.append("| make | base_model | before | after | status |")
    lines.append("|---|---|---|---|---|")
    for (make, base), b, a, st in changed:
        lines.append(f"| {make} | {base} | {b} | {a} | {st} |")
    CHANGED_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


# --------------------------------------------------------------
# Main
# --------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--apply-rogue-sport-merge",
        action="store_true",
        help=("Apply decision 33a (Nissan Rogue Sport -> Rogue). "
              "Default off; pending Max's confirmation."),
    )
    args = ap.parse_args()

    rows = load_backbone_2000plus()
    fams_before = build_families(rows)

    decisions = load_decisions()
    adjusted_rows, match_log, review_rows, excluded_rows, rule_log = apply(
        rows, decisions, apply_rogue_sport=args.apply_rogue_sport_merge,
    )
    fams_after = build_families(adjusted_rows)

    write_rules_md(rule_log)
    write_matches_csv(match_log)
    write_review_csv(review_rows)
    write_excluded_csv(excluded_rows)
    write_adjusted_families(fams_before, fams_after)
    write_changed_md(
        fams_before, fams_after,
        review_count=len(review_rows),
        excluded_count=len(excluded_rows),
    )

    print(f"wrote {RULES_MD}")
    print(f"wrote {MATCHES_CSV}")
    print(f"wrote {TO_REVIEW_CSV}  ({len(review_rows)} rows)")
    print(f"wrote {EXCLUDED_CSV}  ({len(excluded_rows)} rows)")
    print(f"wrote {ADJUSTED_CSV}")
    print(f"wrote {CHANGED_MD}")
    print(f"families before: {len(fams_before)}")
    print(f"families after:  {len(fams_after)}")
    print(f"rogue sport merge applied: "
          f"{'yes' if args.apply_rogue_sport_merge else 'no (flag default)'}")
    return 0


def compute_adjusted_assignments(
    apply_rogue_sport: bool = False,
) -> dict[str, tuple[str, str] | None]:
    """Programmatic helper used by later stages (e.g. vPIC): run
    the decisions over the current backbone and return a map
    epa_id -> (make_norm_adjusted, base_model_adjusted), or None
    for rows that were dropped (excluded or sent to review).
    """
    rows = load_backbone_2000plus()
    decisions = load_decisions()
    adjusted_rows, *_ = apply(rows, decisions,
                              apply_rogue_sport=apply_rogue_sport)
    out: dict[str, tuple[str, str] | None] = {}
    kept: set[str] = set()
    for r in adjusted_rows:
        out[r["epa_id"]] = (r["make_norm"], r.get("base_model", "") or "")
        kept.add(r["epa_id"])
    for r in rows:
        if r["epa_id"] not in kept:
            out[r["epa_id"]] = None
    return out


if __name__ == "__main__":
    raise SystemExit(main())
