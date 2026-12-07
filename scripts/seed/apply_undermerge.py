"""Seed Build Stage 1c: apply under-merge decisions (D65).

Mirror of `apply_decisions.py` (D64 over-merge). Reads
`data/seed/family_undermerge_decisions.csv` and `applies` each
row on top of the already-adjusted assignments produced by
Stage 1b. Writes:

  - outputs/seed/families_final.csv
      post over+under merge family view (same columns as
      families_adjusted.csv plus `vpic_aliases`)
  - outputs/seed/review/undermerge_rules.md
      every decision row with its action and the exact
      selector / rule the code uses.
  - outputs/seed/review/undermerge_matches.csv
      per decision row: matched row count, model names, years,
      action.
  - outputs/seed/review/undermerge_to_review.csv
      rows parked for review (action = review).
  - outputs/seed/review/undermerge_excluded.csv
      rows excluded (action = exclude, including the Metris
      "US Postal" sub-exclude on the Metris merge).
  - outputs/seed/review/undermerge_check.md
      report for action = check (BMW 4 Series, 8 Series): why
      current vPIC matching misses the family.
  - outputs/seed/review/vpic_family_aliases.csv
      alias rows (action = alias). Blank aliases are verified:
      the family's base_model must match a vPIC model by
      normalized compare, or the row is reported in
      `outputs/seed/review/undermerge_alias_warnings.md`.

Safety rules (mirror the Stage 1b family gate):
  - every non-keep/alias/check decision row must match at least
    one EPA family row in the adjusted view
  - no EPA row may be moved by two different decisions
  - 718 split: every 718 row must match exactly one of the two
    rules
Any violation aborts the run with a report.

Programmatic:
    compute_final_assignments() -> {epa_id: (make, family) | None}
    load_aliases() -> {(make, family): [vpic_aliases...]}

Run (offline):
    .venv/Scripts/python.exe -m scripts.seed.apply_undermerge
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

from scripts.seed.apply_decisions import compute_adjusted_assignments
from scripts.seed.families import (
    VCLASS_TO_BODY_GROUP, PASSENGER_GROUPS, UTILITY_GROUPS,
    size_class_of, flag_family, _joined,
)

ROOT = Path(__file__).resolve().parents[2]
BB = ROOT / "outputs" / "spike-4" / "backbone.csv"
DECISIONS_CSV = ROOT / "data" / "seed" / "family_undermerge_decisions.csv"
OUT_DIR = ROOT / "outputs" / "seed"
REVIEW_DIR = OUT_DIR / "review"
VPIC_DIR = OUT_DIR / "vpic"
MAKE_MAP_CSV = ROOT / "data" / "seed" / "vpic_make_map.csv"
RUN_LOG_MD = REVIEW_DIR / "vpic_run_log.md"

FINAL_CSV = OUT_DIR / "families_final.csv"
RULES_MD = REVIEW_DIR / "undermerge_rules.md"
MATCHES_CSV = REVIEW_DIR / "undermerge_matches.csv"
REVIEW_CSV = REVIEW_DIR / "undermerge_to_review.csv"
EXCLUDED_CSV = REVIEW_DIR / "undermerge_excluded.csv"
CHECK_MD = REVIEW_DIR / "undermerge_check.md"
ALIASES_CSV = REVIEW_DIR / "vpic_family_aliases.csv"
ALIAS_WARN_MD = REVIEW_DIR / "undermerge_alias_warnings.md"


_NON_ALNUM = re.compile(r"[^A-Z0-9]+")


def norm(s: str) -> str:
    return _NON_ALNUM.sub("", (s or "").upper())


# --------------------------------------------------------------
# Row-level matchers for action != merge (split, metris exclude)
# --------------------------------------------------------------
def _m(r: dict) -> str:
    return (r.get("model_raw") or "").strip()


PORSCHE_718_BOXSTER = lambda r: (  # noqa: E731
    _m(r).startswith("718 Boxster") or _m(r) in {"718 Spyder", "718 Spyder RS"}
)
PORSCHE_718_CAYMAN = lambda r: (  # noqa: E731
    _m(r).startswith("718 Cayman") or _m(r) == "718 GT4 RS"
)
AUDI_RS_TO_A3 = lambda r: _m(r) in {"RS 3", "RS3"}  # noqa: E731
AUDI_RS_TO_A5 = lambda r: _m(r).startswith("RS 5")  # noqa: E731
AUDI_RS_TO_A6 = lambda r: _m(r) == "RS 6 Avant"  # noqa: E731
AUDI_RS_TO_A7 = lambda r: _m(r) == "RS 7"  # noqa: E731


SPLIT_MATCHERS = {
    ("U2", "rows named 718 Boxster* or 718 Spyder"): {
        "matcher": PORSCHE_718_BOXSTER,
        "rule": ("startswith('718 Boxster') or model_raw in "
                 "{'718 Spyder', '718 Spyder RS'}"),
    },
    ("U2", "rows named 718 Cayman* or 718 GT4 RS"): {
        "matcher": PORSCHE_718_CAYMAN,
        "rule": ("startswith('718 Cayman') or model_raw == "
                 "'718 GT4 RS'"),
    },
    ("U40", "rows named RS 3 or RS3"): {
        "matcher": AUDI_RS_TO_A3,
        "rule": "model_raw in {'RS 3', 'RS3'}",
    },
    ("U40", "rows named RS 5*"): {
        "matcher": AUDI_RS_TO_A5,
        "rule": "model_raw.startswith('RS 5')",
    },
    ("U40", "rows named RS 6 Avant"): {
        "matcher": AUDI_RS_TO_A6,
        "rule": "model_raw == 'RS 6 Avant'",
    },
    ("U40", "rows named RS 7"): {
        "matcher": AUDI_RS_TO_A7,
        "rule": "model_raw == 'RS 7'",
    },
}


# Split families that must be fully covered by their matchers.
SPLIT_FAMILY_KEYS = {
    ("PORSCHE", "718"),
    ("AUDI", "RS"),
}


def metris_us_postal(r: dict) -> bool:
    return "US Postal" in _m(r)


# --------------------------------------------------------------
# Loaders
# --------------------------------------------------------------
def load_backbone() -> list[dict]:
    with open(BB, encoding="utf-8", newline="") as f:
        return [r for r in csv.DictReader(f) if int(r["year"]) >= 2000]


def load_decisions() -> list[dict]:
    with open(DECISIONS_CSV, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def load_vpic_models_for_make(make_norm: str) -> list[dict]:
    """Return vPIC models for a given EPA make, respecting the
    approved make-map overrides (filter + strip_prefix). Used
    for blank-alias verification and the check report."""
    from scripts.seed.vpic_lookup import (
        load_make_map_overrides, apply_override_filter,
    )
    overrides = load_make_map_overrides()
    o = overrides.get(make_norm)

    # Resolve make_id via run_log (same source vpic_lookup used).
    mid: int | None = None
    if RUN_LOG_MD.exists():
        in_table = False
        for line in RUN_LOG_MD.read_text(encoding="utf-8").splitlines():
            if line.startswith("| make_norm"):
                in_table = True
                continue
            if not in_table or not line.startswith("|"):
                continue
            parts = [p.strip() for p in line.strip("|").split("|")]
            if len(parts) < 2 or parts[0].startswith("---"):
                continue
            if parts[0] == make_norm:
                try:
                    mid = int(parts[1])
                except ValueError:
                    pass
                break
    if o and o["vpic_make_id"]:
        mid = o["vpic_make_id"]
    if mid is None:
        return []
    p = VPIC_DIR / f"GetModelsForMakeId_{mid}.json"
    if not p.exists():
        return []
    results = json.loads(p.read_text(encoding="utf-8"))["Results"]
    if o is not None:
        results = apply_override_filter(results, o)
    return results


# --------------------------------------------------------------
# Core: apply under-merge decisions over the adjusted view
# --------------------------------------------------------------
def apply(
    backbone: list[dict],
    adjusted: dict[str, tuple[str, str] | None],
    decisions: list[dict],
) -> dict:
    """Return a dict with:
      final:    {epa_id: (make, family) | None}
      aliases:  {(make, family): [vpic_aliases]}
      moved:    [{decision_id, src_make, src_family, target_make,
                  target_family, matched_count, model_names,
                  year_min, year_max}]
      reviewed: [row dict + decision_id + reason]
      excluded: [row dict + decision_id + reason]
      checks:   [{decision_id, make, family, note}]
      rules:    [{decision_id, make, family, action, target_make,
                  target_family, selector_or_rule, note}]
    Aborts via SystemExit on validation failure.
    """
    by_family: dict[tuple[str, str], list[dict]] = defaultdict(list)
    rows_by_id: dict[str, dict] = {r["epa_id"]: r for r in backbone}
    for eid, a in adjusted.items():
        if a is not None:
            r = rows_by_id.get(eid)
            if r is not None:
                by_family[a].append(r)

    final = dict(adjusted)
    moved: list[dict] = []
    reviewed: list[dict] = []
    excluded: list[dict] = []
    checks: list[dict] = []
    aliases: dict[tuple[str, str], list[str]] = defaultdict(list)
    rules: list[dict] = []

    errors: list[str] = []
    claimed_by: dict[str, str] = {}  # epa_id -> decision claim
    seen_split_ids_by_family: dict[tuple[str, str], set[str]] = (
        defaultdict(set)
    )

    # Build the superseded set from notes: a row with note
    # containing "supersedes U<id>" invalidates every earlier
    # decision row with that id AND the same (make, family).
    supersede_re = re.compile(r"supersedes\s+(U\w+)", re.IGNORECASE)
    superseded_keys: set[tuple[str, str, str]] = set()
    for d in decisions:
        note = d.get("note", "") or ""
        for m in supersede_re.finditer(note):
            superseded_keys.add(
                (m.group(1), d["make_norm"], d["family"])
            )

    def _claim(r: dict, label: str) -> bool:
        eid = r["epa_id"]
        prev = claimed_by.get(eid)
        if prev and prev != label:
            errors.append(
                f"double-move: epa_id={eid} {r['model_raw']!r} "
                f"{r['year']} claimed by [{prev}] and [{label}]"
            )
            return False
        claimed_by[eid] = label
        return True

    for d in decisions:
        if (d["id"], d["make_norm"], d["family"]) in superseded_keys:
            continue
        action = d["decision"]
        src_key = (d["make_norm"], d["family"])
        tgt_make = (d.get("target_make_norm") or d["make_norm"]
                    if action == "merge" else d.get("target_make_norm", "")) \
                   or d["make_norm"]
        tgt_family = d.get("target_family", "") or ""
        note = d.get("note", "") or ""
        rule_entry = {
            "decision_id": d["id"],
            "make": d["make_norm"],
            "family": d["family"],
            "action": action,
            "target_make": tgt_make if action in ("merge", "split") else "",
            "target_family": tgt_family if action in ("merge", "split") else "",
            "selector_or_rule": "",
            "note": note,
        }

        src_rows = by_family.get(src_key, [])

        if action == "keep":
            rule_entry["selector_or_rule"] = "(no-op; family stays)"
            rules.append(rule_entry)
            continue

        if action == "check":
            rule_entry["selector_or_rule"] = "(no action; see check report)"
            rules.append(rule_entry)
            checks.append({
                "decision_id": d["id"],
                "make": d["make_norm"],
                "family": d["family"],
                "note": note,
            })
            continue

        if action == "alias":
            rule_entry["selector_or_rule"] = (
                f"alias='{d.get('vpic_alias','') or '<blank>'}'"
            )
            rules.append(rule_entry)
            aliases[src_key].append(d.get("vpic_alias", "") or "")
            continue

        if action == "merge":
            if not tgt_family:
                errors.append(
                    f"{d['id']}::{src_key}: merge needs target_family"
                )
                rule_entry["selector_or_rule"] = "ERROR: missing target"
                rules.append(rule_entry)
                continue
            rule_entry["selector_or_rule"] = (
                f"all rows of {src_key} -> ({tgt_make}, {tgt_family})"
            )
            rules.append(rule_entry)
            if not src_rows:
                errors.append(
                    f"zero-match: decision {d['id']} src={src_key} "
                    f"(no EPA rows in adjusted view)"
                )
                continue
            mv_count = 0
            metris_us_postal_excluded: list[dict] = []
            for r in src_rows:
                label = f"{d['id']}::{src_key}"
                if not _claim(r, label):
                    continue
                # Metris special-case: also drop US Postal rows.
                if (src_key[1] == "Metris Cargo"
                        and metris_us_postal(r)):
                    final[r["epa_id"]] = None
                    metris_us_postal_excluded.append(r)
                    continue
                final[r["epa_id"]] = (tgt_make, tgt_family)
                mv_count += 1
            moved.append({
                "decision_id": d["id"],
                "src_make": src_key[0], "src_family": src_key[1],
                "action": action,
                "target_make": tgt_make, "target_family": tgt_family,
                "matched_count": len(src_rows),
                "moved_count": mv_count,
                "model_names": "; ".join(sorted({r["model_raw"]
                                                  for r in src_rows})),
                "year_min": min(int(r["year"]) for r in src_rows),
                "year_max": max(int(r["year"]) for r in src_rows),
            })
            for r in metris_us_postal_excluded:
                excluded.append({
                    **r, "decision_id": d["id"],
                    "reason": "Metris US Postal sub-exclude",
                })
            continue

        if action == "split":
            key = (d["id"], note)
            entry = SPLIT_MATCHERS.get(key)
            if entry is None:
                errors.append(
                    f"{d['id']}::{src_key}: split needs a SPLIT_MATCHERS "
                    f"entry for note={note!r}"
                )
                rule_entry["selector_or_rule"] = "ERROR: no matcher"
                rules.append(rule_entry)
                continue
            rule_entry["selector_or_rule"] = (
                f"{entry['rule']} -> ({tgt_make}, {tgt_family})"
            )
            rules.append(rule_entry)
            matched = [r for r in src_rows if entry["matcher"](r)]
            if not matched:
                errors.append(
                    f"zero-match: decision {d['id']} note={note!r} "
                    f"src={src_key}"
                )
                continue
            for r in matched:
                label = f"{d['id']}::{src_key}::{note}"
                if not _claim(r, label):
                    continue
                final[r["epa_id"]] = (tgt_make, tgt_family)
                seen_split_ids_by_family[src_key].add(r["epa_id"])
            moved.append({
                "decision_id": d["id"],
                "src_make": src_key[0], "src_family": src_key[1],
                "action": action,
                "target_make": tgt_make, "target_family": tgt_family,
                "matched_count": len(matched),
                "moved_count": len(matched),
                "model_names": "; ".join(sorted({r["model_raw"]
                                                  for r in matched})),
                "year_min": min(int(r["year"]) for r in matched),
                "year_max": max(int(r["year"]) for r in matched),
            })
            continue

        if action == "exclude":
            rule_entry["selector_or_rule"] = (
                f"drop every row in {src_key}"
            )
            rules.append(rule_entry)
            if not src_rows:
                errors.append(
                    f"zero-match: decision {d['id']} src={src_key} "
                    f"(no EPA rows in adjusted view)"
                )
                continue
            for r in src_rows:
                label = f"{d['id']}::{src_key}"
                if not _claim(r, label):
                    continue
                final[r["epa_id"]] = None
                excluded.append({
                    **r, "decision_id": d["id"], "reason": note,
                })
            continue

        if action == "review":
            rule_entry["selector_or_rule"] = (
                f"drop {src_key} to review"
            )
            rules.append(rule_entry)
            if not src_rows:
                errors.append(
                    f"zero-match: decision {d['id']} src={src_key} "
                    f"(no EPA rows in adjusted view)"
                )
                continue
            for r in src_rows:
                label = f"{d['id']}::{src_key}"
                if not _claim(r, label):
                    continue
                final[r["epa_id"]] = None
                reviewed.append({
                    **r, "decision_id": d["id"], "reason": note,
                })
            continue

        errors.append(f"{d['id']}: unknown action={action}")

    # Split completeness: every row in a split family must have
    # been claimed by one of that family's split rules.
    for sf_key in SPLIT_FAMILY_KEYS:
        src_rows = by_family.get(sf_key, [])
        unclaimed = [r for r in src_rows
                     if r["epa_id"] not in seen_split_ids_by_family[sf_key]]
        if src_rows and unclaimed:
            errors.append(
                f"{sf_key} split incomplete: rows matching no "
                "split rule: "
                + "; ".join(f"{r['year']} {r['model_raw']!r}"
                            for r in unclaimed[:10])
                + (f" ... ({len(unclaimed)-10} more)"
                   if len(unclaimed) > 10 else "")
            )

    if errors:
        print("ERRORS during under-merge application:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        raise SystemExit(1)

    return {
        "final": final,
        "aliases": aliases,
        "moved": moved,
        "reviewed": reviewed,
        "excluded": excluded,
        "checks": checks,
        "rules": rules,
    }


# --------------------------------------------------------------
# Programmatic helpers
# --------------------------------------------------------------
def compute_final_assignments() -> dict[str, tuple[str, str] | None]:
    """Convenience wrapper: Stage 1b adjusted -> Stage 1c final."""
    backbone = load_backbone()
    adjusted = compute_adjusted_assignments()
    decisions = load_decisions()
    out = apply(backbone, adjusted, decisions)
    return out["final"]


def load_aliases() -> dict[tuple[str, str], list[str]]:
    backbone = load_backbone()
    adjusted = compute_adjusted_assignments()
    decisions = load_decisions()
    out = apply(backbone, adjusted, decisions)
    return out["aliases"]


# --------------------------------------------------------------
# Writers
# --------------------------------------------------------------
def build_final_families(
    backbone: list[dict], final: dict,
) -> dict[tuple[str, str], dict]:
    fams: dict[tuple[str, str], dict] = {}
    rows_by_id = {r["epa_id"]: r for r in backbone}
    for eid, a in final.items():
        if a is None:
            continue
        r = rows_by_id[eid]
        key = a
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


def write_final_families(
    fams: dict[tuple[str, str], dict],
    aliases: dict[tuple[str, str], list[str]],
) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with open(FINAL_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "make_norm", "make_display", "base_model", "row_count",
            "year_min", "year_max", "member_model_names",
            "body_groups", "distinct_body_groups",
            "size_classes", "size_split_in_year",
            "over_merge_flag", "tier", "vpic_aliases",
        ])
        for key in sorted(fams):
            d = fams[key]
            flagged, tier, _ = flag_family(d)
            size_split = any(len(s) > 1 for s in d["sizes_by_year"].values())
            als = aliases.get(key, [])
            w.writerow([
                d["make_norm"], d["make_display"], d["base_model"],
                d["row_count"], d["year_min"], d["year_max"],
                _joined(d["model_names"]),
                _joined(d["body_groups"]), len(d["body_groups"]),
                _joined(d["size_classes"]),
                "yes" if size_split else "no",
                "yes" if flagged else "no",
                tier,
                "; ".join(a for a in als if a),
            ])


def write_rules_md(rules: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    lines = ["# Under-merge decision rules (Stage 1c)", ""]
    lines.append(
        "Generated from `data/seed/family_undermerge_decisions.csv`. "
        "Each row shows the exact code rule used."
    )
    lines.append("")
    lines.append(
        "| id | make | family | action | target_make | target_family | "
        "selector / rule | note |"
    )
    lines.append("|---|---|---|---|---|---|---|---|")
    for r in rules:
        lines.append(
            f"| {r['decision_id']} | {r['make']} | {r['family']} | "
            f"{r['action']} | {r['target_make']} | {r['target_family']} | "
            f"`{r['selector_or_rule']}` | {r['note']} |"
        )
    RULES_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_matches_csv(moved: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(MATCHES_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "decision_id", "src_make", "src_family", "action",
            "target_make", "target_family",
            "matched_count", "moved_count", "model_names",
            "year_min", "year_max",
        ])
        w.writeheader()
        for row in moved:
            w.writerow(row)


def write_review_csv(reviewed: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(REVIEW_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "decision_id", "make_norm", "base_model", "model_raw",
            "year", "v_class", "reason",
        ])
        for r in reviewed:
            w.writerow([
                r["decision_id"], r["make_norm"],
                r.get("base_model", ""),
                r["model_raw"], r["year"], r.get("v_class", ""),
                r["reason"],
            ])


def write_excluded_csv(excluded: list[dict]) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with open(EXCLUDED_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "decision_id", "make_norm", "base_model", "model_raw",
            "year", "v_class", "reason",
        ])
        for r in excluded:
            w.writerow([
                r["decision_id"], r["make_norm"],
                r.get("base_model", ""),
                r["model_raw"], r["year"], r.get("v_class", ""),
                r["reason"],
            ])


def write_check_md(
    checks: list[dict],
    fams_final: dict[tuple[str, str], dict],
) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    lines = ["# Under-merge check report (Stage 1c)", ""]
    lines.append(
        "For each family with `decision = check`, show the EPA "
        "distinct model_raws and the vPIC models under this "
        "make, with the normalized forms, so the vPIC gap is "
        "visible."
    )
    for c in checks:
        key = (c["make"], c["family"])
        f = fams_final.get(key)
        epa_names: list[str] = []
        if f:
            epa_names = sorted(f["model_names"])
        vpic_names = [m["Model_Name"]
                      for m in load_vpic_models_for_make(c["make"])]
        lines.append("")
        lines.append(f"## {c['make']} / {c['family']}  (decision {c['decision_id']})")
        lines.append("")
        lines.append(c["note"])
        lines.append("")
        lines.append(f"EPA distinct model_raws ({len(epa_names)}):")
        if epa_names:
            lines.append("")
            for n in epa_names:
                lines.append(f"  - {n}  (norm={norm(n)})")
        lines.append("")
        lines.append(f"vPIC models for this make ({len(vpic_names)}) - "
                     "look for a Model_Name that matches a base_model "
                     "or that an EPA model_raw matches exactly:")
        lines.append("")
        candidates = [n for n in vpic_names
                      if norm(n) == norm(c["family"])
                      or any(norm(n) == norm(e) for e in epa_names)]
        exact_base = [n for n in vpic_names
                      if norm(n) == norm(c["family"])]
        exact_model = sorted({e for e in epa_names
                              for n in vpic_names
                              if norm(n) == norm(e)})
        lines.append(
            f"- vPIC model matching the base_model `{c['family']}` "
            f"(normalized): "
            + (", ".join(sorted(set(exact_base))) if exact_base else "**none**")
        )
        lines.append(
            f"- vPIC model matching an EPA `model_raw` exactly "
            f"(normalized): "
            + (", ".join(exact_model) if exact_model else "**none**")
        )
        # Show a few vPIC names that look close
        close = [n for n in vpic_names
                 if (norm(n).startswith(norm(c["family"]))
                     or norm(c["family"]).startswith(norm(n)))]
        if close:
            lines.append(
                f"- vPIC names with a prefix overlap on "
                f"`{c['family']}`: "
                + ", ".join(sorted(close)[:20])
            )
        lines.append("")
        lines.append(
            "Conclusion: vPIC files this family at the trim level "
            "(individual engine/body model names) but has no "
            "model with the EPA base_model name. The "
            "`exact_model_raw` tier can only match when a vPIC "
            "Model_Name equals an entire EPA model_raw (e.g. "
            "`428i Coupe`); it misses when vPIC has the trim "
            "(`428i`) and EPA has the trim + body (`428i Coupe`). "
            "No change applied."
        )
    CHECK_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_aliases(
    aliases: dict[tuple[str, str], list[str]],
    fams_final: dict[tuple[str, str], dict],
) -> int:
    """Emit the vpic_family_aliases.csv and, for blank aliases
    where the family name itself doesn't match a vPIC model
    (normalized), an undermerge_alias_warnings.md. Returns the
    number of warnings."""
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    warn_lines: list[str] = []
    rows: list[dict] = []
    for (mk, bm), als in sorted(aliases.items()):
        for a in als:
            rows.append({"make_norm": mk, "base_model": bm,
                         "vpic_alias": a})
    # Verify blank aliases against vPIC cache.
    vpic_names_cache: dict[str, set[str]] = {}
    for (mk, bm), als in sorted(aliases.items()):
        if any(a == "" for a in als):
            if mk not in vpic_names_cache:
                vpic_names_cache[mk] = {norm(m["Model_Name"])
                                         for m in load_vpic_models_for_make(mk)}
            if norm(bm) not in vpic_names_cache[mk]:
                warn_lines.append(
                    f"- {mk} / {bm}: blank alias asserts a vPIC exact "
                    "normalized match, but no vPIC model "
                    f"for this make matches `{norm(bm)}`"
                )
    with open(ALIASES_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "make_norm", "base_model", "vpic_alias",
        ])
        w.writeheader()
        for r in rows:
            w.writerow(r)
    if warn_lines:
        ALIAS_WARN_MD.write_text(
            "# Under-merge alias warnings (Stage 1c)\n\n"
            "Blank-alias rows that fail the vPIC exact-normalized check "
            "(the family name should already match a vPIC model):\n\n"
            + "\n".join(warn_lines) + "\n",
            encoding="utf-8",
        )
    elif ALIAS_WARN_MD.exists():
        ALIAS_WARN_MD.unlink()
    return len(warn_lines)


# --------------------------------------------------------------
# Main
# --------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.parse_args()

    backbone = load_backbone()
    adjusted = compute_adjusted_assignments()
    decisions = load_decisions()

    fams_adjusted_count = len({a for a in adjusted.values() if a is not None})

    out = apply(backbone, adjusted, decisions)
    final = out["final"]
    aliases = out["aliases"]

    fams = build_final_families(backbone, final)

    write_final_families(fams, aliases)
    write_rules_md(out["rules"])
    write_matches_csv(out["moved"])
    write_review_csv(out["reviewed"])
    write_excluded_csv(out["excluded"])
    write_check_md(out["checks"], fams)
    warn_count = write_aliases(aliases, fams)

    fams_final_count = len(fams)
    print(f"adjusted families (Stage 1b):          {fams_adjusted_count}")
    print(f"final families (Stage 1b + 1c):        {fams_final_count}")
    print(f"moved rows:        {sum(m['moved_count'] for m in out['moved'])}")
    print(f"review rows:       {len(out['reviewed'])}")
    print(f"excluded rows:     {len(out['excluded'])}")
    print(f"check decisions:   {len(out['checks'])}")
    print(f"alias decisions:   {sum(len(v) for v in aliases.values())}")
    print(f"alias warnings:    {warn_count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
