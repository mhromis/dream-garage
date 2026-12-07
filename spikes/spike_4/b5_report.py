"""Spike 4, Step B5 applied report: crosswalk + fingerprint column.

join.py now applies make_crosswalk_exact.csv (exact-name evidence >= 3
or self-match) as a rule: a TCL make matches a backbone make when the
pair survives that threshold. The fingerprint pick is stored as
fp_hp + fp_confidence on every matched row but is NOT the matched
rating.

This script reads the new hp_join.csv and reports match status and
spread by era, especially 1998-2009.
"""
from __future__ import annotations

import csv
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "spike-4"
SPIKE_DIR = ROOT / "spikes" / "spike_4"


def era_of(year: int) -> str:
    if year <= 1997:
        return "pre-1998 (fixed-width)"
    if year <= 2009:
        return "1998-2009 (CSV, no brand col)"
    return "2010+ (CSV/XLSX, brand col)"


def spread_bucket(spread: int) -> str:
    if spread == 0:
        return "0"
    if spread <= 5:
        return "1-5"
    if spread <= 20:
        return "6-20"
    return "21+"


def main() -> None:
    status_by_era: dict = defaultdict(Counter)
    spread_by_era: dict = defaultdict(Counter)
    fp_by_era: dict = defaultdict(Counter)
    total_status: Counter = Counter()
    total_spread: Counter = Counter()
    fp_conf: Counter = Counter()

    with (OUT_DIR / "hp_join.csv").open(encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            try:
                y = int(r["year"])
            except ValueError:
                continue
            era = era_of(y)
            total_status[r["match_status"]] += 1
            status_by_era[era][r["match_status"]] += 1
            if r["match_status"] == "matched":
                try:
                    sp = int(r["hp_spread"])
                except ValueError:
                    sp = 0
                b = spread_bucket(sp)
                total_spread[b] += 1
                spread_by_era[era][b] += 1
                fp_conf[r["fp_confidence"]] += 1
                fp_by_era[era][r["fp_confidence"]] += 1

    # BEFORE/AFTER tables. Before = B4 final (crosswalk off):
    before_status = {
        "matched": 26550, "no_name_match": 2384, "no_tcl_year_make": 21713,
    }
    before_status_by_era = {
        "pre-1998 (fixed-width)": {"matched": 2973, "no_name_match": 176, "no_tcl_year_make": 13164},
        "1998-2009 (CSV, no brand col)": {"matched": 4367, "no_name_match": 462, "no_tcl_year_make": 7491},
        "2010+ (CSV/XLSX, brand col)": {"matched": 19210, "no_name_match": 1746, "no_tcl_year_make": 1058},
    }
    before_spread_by_era = {
        "pre-1998 (fixed-width)": {"0": 1692, "1-5": 154, "6-20": 255, "21+": 872},
        "1998-2009 (CSV, no brand col)": {"0": 3492, "1-5": 110, "6-20": 227, "21+": 538},
        "2010+ (CSV/XLSX, brand col)": {"0": 15062, "1-5": 330, "6-20": 590, "21+": 3228},
    }

    lines = ["# B5 applied: make crosswalk + fp_hp column", ""]
    lines.append("`join.py` now applies `make_crosswalk_exact.csv` as a rule:")
    lines.append("a TCL make may match a backbone make when their pair has")
    lines.append("exact-name evidence >= 3, with self-match always allowed.")
    lines.append("Exact-name tier and PDF code tables stay applied.")
    lines.append("MPG fingerprint is stored as `fp_hp` + `fp_confidence` on")
    lines.append("every matched row but is NOT the matched rating.")
    lines.append("")
    lines.append("## Match status overall")
    lines.append("")
    lines.append("| status | B4 (before) | B5 (after) | delta |")
    lines.append("|---|---|---|---|")
    for s in ("matched", "no_name_match", "no_tcl_year_make"):
        b = before_status[s]
        a = total_status.get(s, 0)
        lines.append(f"| {s} | {b:,} | {a:,} | {a - b:+,} |")
    lines.append("")
    lines.append("## Match status by era")
    lines.append("")
    for era in ("pre-1998 (fixed-width)", "1998-2009 (CSV, no brand col)",
                "2010+ (CSV/XLSX, brand col)"):
        d = status_by_era[era]
        b = before_status_by_era[era]
        t_before = sum(b.values())
        t_after = sum(d.values())
        lines.append(f"### {era}")
        lines.append("")
        lines.append("| status | before | after | delta |")
        lines.append("|---|---|---|---|")
        for s in ("matched", "no_name_match", "no_tcl_year_make"):
            lines.append(f"| {s} | {b[s]:,} | {d.get(s, 0):,} | "
                         f"{d.get(s, 0) - b[s]:+,} |")
        lines.append(f"| **total** | **{t_before:,}** | **{t_after:,}** | "
                     f"**{t_after - t_before:+,}** |")
        matched_pct_before = f"{100 * b['matched'] / t_before:.1f}%" if t_before else "-"
        matched_pct_after = f"{100 * d.get('matched', 0) / t_after:.1f}%" if t_after else "-"
        lines.append("")
        lines.append(f"matched %: **{matched_pct_before} -> {matched_pct_after}**")
        lines.append("")
    lines.append("## HP spread buckets overall (matched rows)")
    lines.append("")
    lines.append("| bucket | B4 | B5 | delta |")
    lines.append("|---|---|---|---|")
    totals_before = {"0": 20246, "1-5": 594, "6-20": 1072, "21+": 4638}
    for b in ("0", "1-5", "6-20", "21+"):
        bv = totals_before[b]
        av = total_spread.get(b, 0)
        lines.append(f"| {b} | {bv:,} | {av:,} | {av - bv:+,} |")
    lines.append("")
    lines.append("## HP spread buckets by era")
    lines.append("")
    for era in ("pre-1998 (fixed-width)", "1998-2009 (CSV, no brand col)",
                "2010+ (CSV/XLSX, brand col)"):
        before = before_spread_by_era[era]
        after = spread_by_era[era]
        lines.append(f"### {era}")
        lines.append("")
        lines.append("| bucket | before | after | delta |")
        lines.append("|---|---|---|---|")
        for b in ("0", "1-5", "6-20", "21+"):
            lines.append(f"| {b} | {before[b]:,} | {after.get(b, 0):,} | "
                         f"{after.get(b, 0) - before[b]:+,} |")
        lines.append("")
    lines.append("## fp_hp coverage (matched rows)")
    lines.append("")
    lines.append("| fp_confidence | count |")
    lines.append("|---|---|")
    for k, v in sorted(fp_conf.items()):
        lines.append(f"| {k} | {v:,} |")
    lines.append("")
    lines.append("### fp_hp coverage by era")
    lines.append("")
    lines.append("| era | low | none |")
    lines.append("|---|---|---|")
    for era in ("pre-1998 (fixed-width)", "1998-2009 (CSV, no brand col)",
                "2010+ (CSV/XLSX, brand col)"):
        d = fp_by_era[era]
        lines.append(f"| {era} | {d.get('low', 0):,} | {d.get('none', 0):,} |")

    (SPIKE_DIR / "b5_applied_report.md").write_text(
        "\n".join(lines), encoding="utf-8"
    )
    print(f"[b5] wrote {SPIKE_DIR / 'b5_applied_report.md'}")


if __name__ == "__main__":
    main()
