"""Spike 4, Step B2 report pass (read-only).

Produces three deliverables requested after the Step B checkpoint:

  1. Match-status table by era, written to
     spikes/spike_4/b2_match_status_by_era.md.
  2. Candidate make crosswalk (TCL make string -> backbone make) built
     entirely from the data by looking for TCL-carline-shaped overlap
     with backbone models in the same year. Written to
     spikes/spike_4/make_crosswalk.csv with evidence counts. Nothing
     is used in the join yet; this is a proposal for review.
  3. 21+ hp spread diagnosis, written to
     spikes/spike_4/b2_spread_diagnosis.md:
       - split by identical vs different matched carline strings,
       - spread after narrowing to the backbone row's transmission and
         drive,
       - 15 real examples including Mustang / GTI / 3 Series / Camaro
         when present.

No join rule changes.
"""
from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "spike-4"
SPIKE_DIR = ROOT / "spikes" / "spike_4"


def _f(x: str) -> float | None:
    if not x:
        return None
    try:
        return float(x)
    except ValueError:
        return None


def _i(x: str) -> int | None:
    if not x:
        return None
    try:
        return int(float(x))
    except ValueError:
        return None


def era_for_year(y: int) -> str:
    if y <= 1997:
        return "pre-1998 (fixed-width)"
    if y <= 2009:
        return "1998-2009 (CSV, no brand col)"
    return "2010+ (CSV/XLSX, Represented Test Veh Make)"


# --------------------------------------------------------------------
# 1) Match-status table by era
# --------------------------------------------------------------------
def match_status_table() -> None:
    counts: dict[tuple[str, str], int] = defaultdict(int)
    with (OUT_DIR / "hp_join.csv").open(encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        for r in reader:
            try:
                y = int(r["year"])
            except ValueError:
                continue
            era = era_for_year(y)
            counts[(era, r["match_status"])] += 1

    statuses = ["matched", "matched_no_hp", "no_name_match", "no_tcl_year_make"]
    eras = ["pre-1998 (fixed-width)", "1998-2009 (CSV, no brand col)",
            "2010+ (CSV/XLSX, Represented Test Veh Make)"]
    totals_by_era = {e: sum(counts[(e, s)] for s in statuses) for e in eras}

    lines = ["# Match status by TCL era", ""]
    lines.append("Counts of backbone rows (50,647 total) per match_status, "
                 "split by what era of TCL the row's year fell into.")
    lines.append("")
    lines.append("| era | matched | matched_no_hp | no_name_match | no_tcl_year_make | total | matched % |")
    lines.append("|---|---|---|---|---|---|---|")
    for era in eras:
        t = totals_by_era[era]
        m = counts[(era, "matched")]
        row_cells = [
            era,
            str(m),
            str(counts[(era, "matched_no_hp")]),
            str(counts[(era, "no_name_match")]),
            str(counts[(era, "no_tcl_year_make")]),
            str(t),
            f"{100 * m / t:.1f}%" if t else "-",
        ]
        lines.append("| " + " | ".join(row_cells) + " |")
    grand = sum(totals_by_era.values())
    grand_m = sum(counts[(e, "matched")] for e in eras)
    lines.append(f"| **all eras** | **{grand_m}** | "
                 f"**{sum(counts[(e, 'matched_no_hp')] for e in eras)}** | "
                 f"**{sum(counts[(e, 'no_name_match')] for e in eras)}** | "
                 f"**{sum(counts[(e, 'no_tcl_year_make')] for e in eras)}** | "
                 f"**{grand}** | **{100 * grand_m / grand:.1f}%** |")
    (SPIKE_DIR / "b2_match_status_by_era.md").write_text("\n".join(lines),
                                                         encoding="utf-8")
    print(f"[match_status] wrote {SPIKE_DIR / 'b2_match_status_by_era.md'}")


# --------------------------------------------------------------------
# 2) Make crosswalk built from carline overlap in the same year
# --------------------------------------------------------------------
_WS = re.compile(r"\s+")
_NON_ALNUM_SPACE = re.compile(r"[^A-Z0-9 ]")


def norm(s: str) -> str:
    if not s:
        return ""
    t = _NON_ALNUM_SPACE.sub(" ", s.upper())
    return _WS.sub(" ", t).strip()


def carline_tokens(s: str) -> set[str]:
    return {t for t in norm(s).split() if len(t) >= 2}


def make_crosswalk() -> None:
    # Load backbone (year -> make_norm -> set of model tokens we expect
    # to see in TCL) and TCL rows.
    bb_by_year: dict[int, dict[str, Counter]] = defaultdict(lambda: defaultdict(Counter))
    bb_make_rows: Counter = Counter()
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            try:
                y = int(r["year"])
            except ValueError:
                continue
            bb_make = r["make_norm"]
            bb_make_rows[bb_make] += 1
            # Count every distinctive token from the model name
            for tok in carline_tokens(r["model_raw"]):
                bb_by_year[y][bb_make][tok] += 1

    tcl_make_rows: Counter = Counter()
    tcl_year_make_tokens: dict[tuple[int, str], Counter] = defaultdict(Counter)
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            try:
                y = int(r["year"])
            except ValueError:
                continue
            m = r["make_norm"]
            tcl_make_rows[m] += 1
            for tok in carline_tokens(r["model_raw"]):
                tcl_year_make_tokens[(y, m)][tok] += 1

    # For each TCL make, look at which backbone make(s) share the most
    # carline tokens in the same year. Report with evidence counts.
    # Already-equal makes (TCL make == backbone make with non-zero rows)
    # get a self-row with evidence = backbone rows that year; they are
    # kept so the crosswalk is self-contained for review.
    bb_make_set = set(bb_make_rows)

    per_tcl_make: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    per_tcl_make_sample_years: dict[str, dict[str, list[int]]] = defaultdict(
        lambda: defaultdict(list)
    )
    per_tcl_make_sample_tokens: dict[str, dict[str, set[str]]] = defaultdict(
        lambda: defaultdict(set)
    )

    for (y, tcl_make), tcl_toks in tcl_year_make_tokens.items():
        if not tcl_toks:
            continue
        # Candidate backbone makes have rows this year with overlapping tokens
        year_bb = bb_by_year.get(y, {})
        for bb_make, bb_toks in year_bb.items():
            shared = set(tcl_toks) & set(bb_toks)
            if not shared:
                continue
            # Weight: count TCL rows carrying any of the shared tokens
            evidence = sum(tcl_toks[t] for t in shared)
            per_tcl_make[tcl_make][bb_make] += evidence
            if len(per_tcl_make_sample_years[tcl_make][bb_make]) < 3:
                per_tcl_make_sample_years[tcl_make][bb_make].append(y)
            per_tcl_make_sample_tokens[tcl_make][bb_make].update(
                list(sorted(shared))[:6]
            )

    # Write the CSV. One row per (tcl_make, candidate_bb_make).
    path = SPIKE_DIR / "make_crosswalk.csv"
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow([
            "tcl_make_norm", "tcl_rows_in_data",
            "candidate_backbone_make_norm", "candidate_backbone_rows_in_data",
            "evidence_score", "rank_within_tcl_make",
            "shared_token_sample", "example_years",
            "self_match",
        ])
        for tcl_make in sorted(per_tcl_make):
            cands = sorted(per_tcl_make[tcl_make].items(),
                           key=lambda kv: -kv[1])
            for rank, (bb_make, score) in enumerate(cands, 1):
                w.writerow([
                    tcl_make, tcl_make_rows.get(tcl_make, 0),
                    bb_make, bb_make_rows.get(bb_make, 0),
                    score, rank,
                    ";".join(sorted(per_tcl_make_sample_tokens[tcl_make][bb_make])[:6]),
                    ";".join(str(y) for y in sorted(set(
                        per_tcl_make_sample_years[tcl_make][bb_make]))),
                    "yes" if tcl_make == bb_make else "",
                ])
    # Build a short readable summary of only the rank-1 (non-self)
    # candidate per TCL make, plus one line per TCL make that already
    # matches a backbone make. This is the shortlist for review.
    summary_lines = [
        "# Candidate make crosswalk (data-driven)",
        "",
        "For each TCL make string that did NOT already match a backbone make",
        "by exact normalized name, the rank-1 candidate from carline-token",
        "overlap in the same year. Nothing is used in the join yet.",
        "",
        "Full table with every rank is in `make_crosswalk.csv`.",
        "",
        "| TCL make | TCL rows | candidate backbone make | bb rows | evidence | shared tokens | example years |",
        "|---|---|---|---|---|---|---|",
    ]
    for tcl_make in sorted(per_tcl_make):
        if tcl_make in bb_make_set:
            continue  # same string matches; no crosswalk needed
        cands = sorted(per_tcl_make[tcl_make].items(),
                       key=lambda kv: -kv[1])
        if not cands:
            continue
        bb_make, score = cands[0]
        summary_lines.append(
            f"| {tcl_make} | {tcl_make_rows[tcl_make]} | {bb_make} | "
            f"{bb_make_rows.get(bb_make, 0)} | {score} | "
            f"{';'.join(sorted(per_tcl_make_sample_tokens[tcl_make][bb_make])[:5])} | "
            f"{';'.join(str(y) for y in sorted(set(per_tcl_make_sample_years[tcl_make][bb_make])))} |"
        )

    # Also list TCL makes with NO candidate (no carline-token overlap in
    # any backbone year) - these are purely EPA-only strings.
    summary_lines.append("")
    summary_lines.append("## TCL makes with no backbone candidate")
    summary_lines.append("")
    no_cand = [m for m in sorted(tcl_make_rows)
               if m not in per_tcl_make and m not in bb_make_set]
    if no_cand:
        summary_lines.append("| TCL make | TCL rows |")
        summary_lines.append("|---|---|")
        for m in no_cand:
            summary_lines.append(f"| {m} | {tcl_make_rows[m]} |")
    else:
        summary_lines.append("_none_")

    (SPIKE_DIR / "make_crosswalk_summary.md").write_text(
        "\n".join(summary_lines), encoding="utf-8"
    )
    print(f"[make_crosswalk] wrote {path}")
    print(f"[make_crosswalk] wrote {SPIKE_DIR / 'make_crosswalk_summary.md'}")


# --------------------------------------------------------------------
# 3) Spread diagnosis for the 21+ hp bucket
# --------------------------------------------------------------------
def spread_diagnosis() -> None:
    # Load hp_join.csv (matched rows with hp_spread >= 21) and, for each
    # such backbone row, re-fetch its TCL candidates to inspect carline
    # strings and whether narrowing by trans + drive shrinks the spread.
    # Approach: we didn't persist the candidate IDs, so we redo the
    # match pass using the same rules.
    from .join import (
        find_candidates, index_tcl, load_backbone, load_tcl, model_tokens,
        summarize_candidates,
    )
    backbone = load_backbone()
    tcl = load_tcl()
    tidx = index_tcl(tcl)

    bucket_cnt = 0
    identical_carlines = 0
    different_carlines = 0
    narrowed_spread_hist: Counter = Counter()
    narrowed_drop_to_single = 0
    examples: list[dict] = []
    wanted_families = ("MUSTANG", "GOLF", "GTI", "3 SERIES", "CAMARO")
    wanted_examples: list[dict] = []

    for bb in backbone:
        cands, _notes = find_candidates(bb, tidx)
        if not cands:
            continue
        s = summarize_candidates(cands)
        if s["hp_spread"] < 21 or s["distinct_hp_count"] <= 1:
            continue
        bucket_cnt += 1

        raw_carlines = {(r["model_raw"] or "").strip() for r in cands}
        raw_carlines.discard("")
        if len(raw_carlines) <= 1:
            identical_carlines += 1
        else:
            different_carlines += 1

        # Narrow by transmission type and drive. Backbone has `trany_raw`
        # (verbose, e.g. "Automatic 6-spd") and `drive_raw`. TCL 2010+
        # has `trans_code` codes (SA, M, AM...) and `drive_code` (F/R/A).
        # Rather than build a full crosswalk, narrow by a coarse signal:
        # is the backbone automatic/manual, and matches the TCL code's
        # first letter?
        bb_trany = (bb["trany_raw"] or "").lower()
        bb_drive = (bb["drive_raw"] or "").lower()
        wants_manual = "manual" in bb_trany
        wants_auto = "automatic" in bb_trany or "cvt" in bb_trany
        if "front-wheel" in bb_drive or "front" in bb_drive:
            drv_want = "F"
        elif "rear-wheel" in bb_drive or "rear" in bb_drive:
            drv_want = "R"
        elif "all-wheel" in bb_drive or "4-wheel" in bb_drive or "part-time" in bb_drive:
            drv_want = "A4"  # accept A or 4
        else:
            drv_want = ""

        def keep(r: dict) -> bool:
            if wants_manual and r["trans_code"] and not r["trans_code"].upper().startswith("M"):
                return False
            if wants_auto and r["trans_code"] and r["trans_code"].upper().startswith("M"):
                return False
            if drv_want:
                code = (r["drive_code"] or "").upper()
                if drv_want == "F" and code and code != "F":
                    return False
                if drv_want == "R" and code and code != "R":
                    return False
                if drv_want == "A4" and code and code not in ("A", "4"):
                    return False
            return True

        narrowed = [r for r in cands if keep(r)] or cands
        n_summary = summarize_candidates(narrowed)
        narrowed_spread = n_summary["hp_spread"]
        bucket_label = (
            "0" if narrowed_spread == 0 else
            "1-5" if narrowed_spread <= 5 else
            "6-20" if narrowed_spread <= 20 else
            "21+"
        )
        narrowed_spread_hist[bucket_label] += 1
        if n_summary["distinct_hp_count"] == 1 and s["distinct_hp_count"] > 1:
            narrowed_drop_to_single += 1

        example = {
            "year": bb["year"], "make": bb["make_raw"], "model": bb["model_raw"],
            "displ": bb["displacement_l"], "trany": bb["trany_raw"],
            "drive": bb["drive_raw"],
            "carlines": sorted(raw_carlines)[:5],
            "hp_values": s["hp_values"], "hp_spread": s["hp_spread"],
            "narrowed_hp_values": n_summary["hp_values"],
            "narrowed_spread": narrowed_spread,
            "narrowed_count": n_summary["match_count"],
            "orig_count": s["match_count"],
        }

        # Keep the wanted-family examples
        mn = (bb["model_norm"] or "").upper()
        if any(w in mn for w in wanted_families) and len(wanted_examples) < 8:
            wanted_examples.append(example)
        if len(examples) < 20:
            examples.append(example)

    # Pick 15 examples, preferring wanted families first
    picked = wanted_examples[:]
    for e in examples:
        if len(picked) >= 15:
            break
        if e not in picked:
            picked.append(e)
    picked = picked[:15]

    lines = ["# 21+ hp bucket: spread diagnosis", ""]
    lines.append(f"Bucket total: {bucket_cnt} backbone rows with HP spread of 21+.")
    lines.append("")
    lines.append("## Identical vs different matched carline strings")
    lines.append("")
    lines.append(f"- identical carline across all matches: **{identical_carlines}** "
                 f"({100 * identical_carlines / bucket_cnt:.1f}%)")
    lines.append(f"- different carline strings: **{different_carlines}** "
                 f"({100 * different_carlines / bucket_cnt:.1f}%)")
    lines.append("")
    lines.append("## After narrowing by transmission (auto/manual) and drive")
    lines.append("")
    lines.append("Spread recomputed on the subset of candidates whose TCL")
    lines.append("transmission code and drive code match the backbone row's.")
    lines.append("If narrowing would eliminate all candidates, the original set is kept.")
    lines.append("")
    lines.append("| new spread bucket | rows | % of bucket |")
    lines.append("|---|---|---|")
    for lbl in ("0", "1-5", "6-20", "21+"):
        n = narrowed_spread_hist.get(lbl, 0)
        lines.append(f"| {lbl} | {n} | {100 * n / bucket_cnt:.1f}% |")
    lines.append("")
    lines.append(f"Rows where narrowing collapsed the candidates to a single HP value: "
                 f"**{narrowed_drop_to_single}** ({100 * narrowed_drop_to_single / bucket_cnt:.1f}% of the bucket).")

    lines.append("")
    lines.append("## 15 examples")
    lines.append("")
    lines.append("| year | make | backbone model | displ | drive/trany | matched carlines | HP values | spread | after trans+drive narrowing |")
    lines.append("|---|---|---|---|---|---|---|---|---|")
    for e in picked:
        lines.append(
            f"| {e['year']} | {e['make']} | {e['model']} | {e['displ']} | "
            f"{e['drive'] or '-'} / {e['trany'] or '-'} | "
            f"{', '.join(e['carlines']) if e['carlines'] else '-'} | "
            f"{e['hp_values']} | {e['hp_spread']} | "
            f"{e['narrowed_hp_values']} (spread {e['narrowed_spread']}, n={e['narrowed_count']}/{e['orig_count']}) |"
        )

    (SPIKE_DIR / "b2_spread_diagnosis.md").write_text("\n".join(lines),
                                                     encoding="utf-8")
    print(f"[spread] wrote {SPIKE_DIR / 'b2_spread_diagnosis.md'}")


if __name__ == "__main__":
    match_status_table()
    make_crosswalk()
    spread_diagnosis()
    print("[done]")
