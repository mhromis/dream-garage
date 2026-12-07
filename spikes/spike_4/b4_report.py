"""Spike 4, Step B4 reports.

Produces:
  1. b4_applied_join_report.md  (join rule change already applied in
     join.py; this is the before/after summary)
  2. make_crosswalk_exact.csv   (evidence = exact normalized model-name
     matches only; same year; TCL carline_norm == backbone model_norm
     OR TCL carline_norm == backbone baseModel_norm)
  3. b4_mpg_fingerprint_v2.md   (decoy test + coverage test + 1996
     Mustang / 1993 Thunderbird detail)

All report-only except item 1 (already applied per the user's "Apply
to the join" direction). Nothing else is written back into join rules.
"""
from __future__ import annotations

import csv
import io
import random
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw" / "epa"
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


_WS = re.compile(r"\s+")
_NON_ALNUM_SPACE = re.compile(r"[^A-Z0-9 ]")


def norm(s: str) -> str:
    if not s:
        return ""
    up = s.upper().replace("-", "")
    return _WS.sub(" ", _NON_ALNUM_SPACE.sub(" ", up)).strip()


# ====================================================================
# 1) Before/after summary of the applied join change
# ====================================================================
def applied_join_report() -> None:
    with (OUT_DIR / "hp_join.csv").open(encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))

    counts_status: Counter = Counter()
    counts_spread: Counter = Counter()
    counts_tier: Counter = Counter()
    status_by_era: dict = defaultdict(Counter)
    spread_by_era: dict = defaultdict(Counter)
    for r in rows:
        try:
            y = int(r["year"])
        except ValueError:
            continue
        era = ("pre-1998" if y <= 1997
               else "1998-2009" if y <= 2009
               else "2010+")
        counts_status[r["match_status"]] += 1
        status_by_era[era][r["match_status"]] += 1
        if r["match_status"] == "matched":
            try:
                spread = int(r["hp_spread"])
            except ValueError:
                spread = 0
            lbl = ("0" if spread == 0 else "1-5" if spread <= 5
                   else "6-20" if spread <= 20 else "21+")
            counts_spread[lbl] += 1
            spread_by_era[era][lbl] += 1
        for note in r["match_notes"].split("|"):
            if note.startswith("name_tier_"):
                counts_tier[note] += 1

    # Before numbers come from the B2/B3 reports (recorded for comparison):
    before = {
        "spread_0": 14867, "spread_1_5": 993, "spread_6_20": 1675,
        "spread_21_plus": 9015,
    }
    after = {
        "spread_0": counts_spread["0"], "spread_1_5": counts_spread["1-5"],
        "spread_6_20": counts_spread["6-20"], "spread_21_plus": counts_spread["21+"],
    }
    lines = [
        "# Applied join change: exact-name tier + PDF code tables",
        "",
        "`join.py` now runs the exact-name tier (`backbone.model_norm ==",
        "tcl.model_norm` or `backbone.base_model == tcl.model_norm`) before",
        "the token-overlap fallback, and narrows the surviving pool by",
        "transmission and drive using the per-era PDF code tables.",
        "`match_notes` records which name tier fired and whether the",
        "narrowing dropped out.",
        "",
        "## Match status overall",
        "",
        "| match_status | count |",
        "|---|---|",
    ]
    for s in ("matched", "matched_no_hp", "no_name_match", "no_tcl_year_make"):
        lines.append(f"| {s} | {counts_status.get(s, 0):,} |")
    lines.append("")
    lines.append("## Match status by era")
    lines.append("")
    lines.append("| era | matched | no_name_match | no_tcl_year_make | total | matched % |")
    lines.append("|---|---|---|---|---|---|")
    for era in ("pre-1998", "1998-2009", "2010+"):
        d = status_by_era[era]
        total = d["matched"] + d["no_name_match"] + d["no_tcl_year_make"]
        pct = f"{100 * d['matched'] / total:.1f}%" if total else "-"
        lines.append(f"| {era} | {d['matched']:,} | {d['no_name_match']:,} | "
                     f"{d['no_tcl_year_make']:,} | {total:,} | {pct} |")
    lines.append("")
    lines.append("## Name tier distribution (matched rows)")
    lines.append("")
    for t, c in counts_tier.most_common():
        lines.append(f"- `{t}`: {c:,}")
    lines.append("")
    lines.append("## HP spread buckets (matched rows)")
    lines.append("")
    lines.append("| bucket | before (B2) | after (applied) | delta |")
    lines.append("|---|---|---|---|")
    lines.append(f"| 0 | {before['spread_0']:,} | {after['spread_0']:,} | "
                 f"{after['spread_0'] - before['spread_0']:+,} |")
    lines.append(f"| 1-5 | {before['spread_1_5']:,} | {after['spread_1_5']:,} | "
                 f"{after['spread_1_5'] - before['spread_1_5']:+,} |")
    lines.append(f"| 6-20 | {before['spread_6_20']:,} | {after['spread_6_20']:,} | "
                 f"{after['spread_6_20'] - before['spread_6_20']:+,} |")
    lines.append(f"| 21+ | {before['spread_21_plus']:,} | {after['spread_21_plus']:,} | "
                 f"{after['spread_21_plus'] - before['spread_21_plus']:+,} |")
    lines.append("")
    lines.append("## HP spread buckets by era (after)")
    lines.append("")
    lines.append("| era | 0 | 1-5 | 6-20 | 21+ |")
    lines.append("|---|---|---|---|---|")
    for era in ("pre-1998", "1998-2009", "2010+"):
        d = spread_by_era[era]
        lines.append(f"| {era} | {d['0']:,} | {d['1-5']:,} | {d['6-20']:,} | {d['21+']:,} |")

    (SPIKE_DIR / "b4_applied_join_report.md").write_text(
        "\n".join(lines), encoding="utf-8"
    )
    print(f"[applied] wrote {SPIKE_DIR / 'b4_applied_join_report.md'}")


# ====================================================================
# 2) make_crosswalk_exact.csv (evidence from exact name matches only)
# ====================================================================
def crosswalk_exact() -> None:
    # Load backbone (year, make_norm, model_norm, base_model_norm) and
    # TCL (year, make_norm, model_norm). Build evidence as the count of
    # (TCL make, backbone make) pairs connected by an exact name match
    # at the same year.
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        backbone = list(csv.DictReader(fh))
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        tcl = list(csv.DictReader(fh))

    # Backbone side: for (year, make_norm) map model_norm -> set of
    # names it wants to match (model_norm itself + base_model upper).
    bb_by_ym: dict[tuple[str, str], set[str]] = defaultdict(set)
    bb_make_rows: Counter = Counter()
    for r in backbone:
        bb_make_rows[r["make_norm"]] += 1
        y = r["year"]
        m = r["make_norm"]
        if r["model_norm"]:
            bb_by_ym[(y, m)].add(r["model_norm"])
        if r["base_model"]:
            bb_by_ym[(y, m)].add(norm(r["base_model"]))

    tcl_make_rows: Counter = Counter()
    for r in tcl:
        tcl_make_rows[r["make_norm"]] += 1

    # evidence[(tcl_make, bb_make)] = count of TCL rows with carline_norm
    # that exactly matches some backbone model in the same (year, bb_make)
    evidence: dict[tuple[str, str], int] = defaultdict(int)
    example_models: dict[tuple[str, str], set[str]] = defaultdict(set)
    example_years: dict[tuple[str, str], set[str]] = defaultdict(set)

    for r in tcl:
        tcl_model_norm = r["model_norm"]
        if not tcl_model_norm:
            continue
        y = r["year"]
        for (bb_y, bb_m), models in bb_by_ym.items():
            if bb_y != y:
                continue
            if tcl_model_norm in models:
                key = (r["make_norm"], bb_m)
                evidence[key] += 1
                if len(example_models[key]) < 6:
                    example_models[key].add(tcl_model_norm)
                if len(example_years[key]) < 6:
                    example_years[key].add(y)

    # Write one row per candidate pair, with rank within TCL make.
    by_tcl: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for (tcl_m, bb_m), ev in evidence.items():
        by_tcl[tcl_m].append((bb_m, ev))

    out = SPIKE_DIR / "make_crosswalk_exact.csv"
    with out.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow([
            "tcl_make_norm", "tcl_rows_in_data",
            "candidate_backbone_make_norm", "candidate_backbone_rows_in_data",
            "exact_evidence_score", "evidence_share_within_tcl_make",
            "rank_within_tcl_make",
            "exact_shared_models_sample", "example_years", "self_match",
        ])
        for tcl_m in sorted(by_tcl):
            cands = sorted(by_tcl[tcl_m], key=lambda kv: -kv[1])
            total = sum(c[1] for c in cands) or 1
            for rank, (bb_m, ev) in enumerate(cands, 1):
                share = ev / total
                key = (tcl_m, bb_m)
                w.writerow([
                    tcl_m, tcl_make_rows[tcl_m],
                    bb_m, bb_make_rows.get(bb_m, 0),
                    ev, f"{share:.3f}", rank,
                    ";".join(sorted(example_models[key])[:6]),
                    ";".join(sorted(example_years[key])[:6]),
                    "yes" if tcl_m == bb_m else "",
                ])
    print(f"[crosswalk_exact] wrote {out}  "
          f"({len(by_tcl)} TCL makes, {sum(len(v) for v in by_tcl.values())} pairs)")


# ====================================================================
# 3) MPG fingerprint v2: decoy test + coverage + example dumps
# ====================================================================
def _load_backbone_mpg() -> dict[str, dict]:
    zpath = RAW_DIR / "vehicles.csv.zip"
    with zipfile.ZipFile(zpath) as zf:
        inner = max(zf.infolist(), key=lambda i: i.file_size)
        text = zf.open(inner).read().decode("utf-8", errors="replace")
    out = {}
    for row in csv.DictReader(io.StringIO(text)):
        out[row["id"]] = {
            "UCity": _f(row.get("UCity") or ""),
            "UHighway": _f(row.get("UHighway") or ""),
            "comb08U": _f(row.get("comb08U") or ""),
        }
    return out


def _load_tcl_mpg_table() -> dict[tuple[str, str], tuple[float | None, float | None, float | None]]:
    # Reuse the loader from b3_report so the two reports agree.
    from .b3_report import load_tcl_mpg
    return load_tcl_mpg()


def _candidates_for(bb: dict, idx: dict) -> list[dict]:
    """Rebuild the current join's candidate pool for a backbone row."""
    from .join import find_candidates
    cands, _notes = find_candidates(bb, idx)
    return cands


def _group_mpg_by_hp(cands, tcl_mpg):
    """-> {hp: {'city':[], 'hwy':[], 'comb':[]}}"""
    groups: dict[int, dict] = defaultdict(lambda: {"city": [], "hwy": [], "comb": []})
    for r in cands:
        hp = _i(r["rated_hp"])
        if hp is None or hp == 0:
            continue
        key = (r["source_file"], r["source_row"])
        val = tcl_mpg.get(key)
        if not val:
            continue
        c, h, cm = val
        if c is not None:
            groups[hp]["city"].append(c)
        if h is not None:
            groups[hp]["hwy"].append(h)
        if cm is not None:
            groups[hp]["comb"].append(cm)
    return groups


def _pick_closest_hp(groups: dict, bb_mpg: dict) -> int | None:
    if not groups:
        return None
    bb_city = bb_mpg.get("UCity")
    bb_hwy = bb_mpg.get("UHighway")
    bb_comb = bb_mpg.get("comb08U")

    def dist(hp_bucket: dict) -> float:
        parts: list[tuple[float, float]] = []
        if bb_city is not None and hp_bucket["city"]:
            parts.append((bb_city, sum(hp_bucket["city"]) / len(hp_bucket["city"])))
        if bb_hwy is not None and hp_bucket["hwy"]:
            parts.append((bb_hwy, sum(hp_bucket["hwy"]) / len(hp_bucket["hwy"])))
        if bb_comb is not None and hp_bucket["comb"]:
            parts.append((bb_comb, sum(hp_bucket["comb"]) / len(hp_bucket["comb"])))
        if not parts:
            return float("inf")
        return sum((a - b) ** 2 for a, b in parts) ** 0.5

    return min(groups.items(), key=lambda kv: dist(kv[1]))[0]


def mpg_fingerprint_v2() -> None:
    print("[mpg v2] loading...")
    bb_mpg = _load_backbone_mpg()
    tcl_mpg = _load_tcl_mpg_table()
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        backbone = list(csv.DictReader(fh))
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        tcl = list(csv.DictReader(fh))
    from .join import index_tcl
    idx = index_tcl(tcl)

    # ------- (a) decoy test -------
    # For each spread-0 backbone row with MPG data: find another TCL row
    # in the same (year, make) with a different rated hp (not among the
    # spread-0 row's HP set), inject it into the candidate pool, and ask
    # the fingerprint to choose. Correct answer = original HP.
    print("[mpg v2] decoy test...")
    random.seed(12345)
    decoy_total = 0
    decoy_hits = 0
    decoy_no_eligible_decoy = 0
    examples: list[dict] = []

    for bb in backbone:
        cands = _candidates_for(bb, idx)
        hps = sorted({_i(r["rated_hp"]) for r in cands
                      if _i(r["rated_hp"]) not in (None, 0)})
        if len(hps) != 1:
            continue
        orig_hp = hps[0]
        bb_mpg_row = bb_mpg.get(bb["epa_id"]) or {}
        if bb_mpg_row.get("UCity") is None and bb_mpg_row.get("UHighway") is None:
            continue
        # Find decoy candidates in same (year, make) with different HP
        # and valid MPG data.
        pool = idx.get((bb["year"], bb["make_norm"]), [])
        eligible: list[dict] = []
        for r in pool:
            hp = _i(r["rated_hp"])
            if hp is None or hp == 0 or hp == orig_hp:
                continue
            if (r["source_file"], r["source_row"]) not in tcl_mpg:
                continue
            eligible.append(r)
        if not eligible:
            decoy_no_eligible_decoy += 1
            continue
        decoy = random.choice(eligible)
        decoy_total += 1
        groups = _group_mpg_by_hp(cands + [decoy], tcl_mpg)
        pick = _pick_closest_hp(groups, bb_mpg_row)
        if pick == orig_hp:
            decoy_hits += 1
        if len(examples) < 8 and pick != orig_hp:
            examples.append({
                "year": bb["year"], "make": bb["make_raw"],
                "model": bb["model_raw"], "orig_hp": orig_hp,
                "decoy_hp": _i(decoy["rated_hp"]),
                "picked": pick,
                "ucity": bb_mpg_row.get("UCity"),
                "uhwy": bb_mpg_row.get("UHighway"),
            })

    # ------- (b) coverage: for each backbone (year, make, model) with
    # several candidate ratings, does every candidate rating get chosen
    # by at least one backbone row in that group? -------
    print("[mpg v2] coverage test...")
    by_group: dict = defaultdict(list)
    for bb in backbone:
        key = (bb["year"], bb["make_norm"], bb["model_norm"])
        by_group[key].append(bb)

    # For each group, union of candidate HP values across all backbone
    # rows; for each row, run the fingerprint; count how many distinct
    # ratings get chosen.
    cov_total_groups = 0
    cov_all_covered = 0
    cov_partial: list[dict] = []
    cov_detailed: list[dict] = []
    wanted_examples = (("1996", "FORD", "MUSTANG"), ("1993", "FORD", "THUNDERBIRD"))

    for key, bb_rows in by_group.items():
        y, m, mn = key
        # Build pooled candidates for the group (union across rows)
        hp_union: set[int] = set()
        for bb in bb_rows:
            for r in _candidates_for(bb, idx):
                hp = _i(r["rated_hp"])
                if hp not in (None, 0):
                    hp_union.add(hp)
        if len(hp_union) < 2:
            continue
        cov_total_groups += 1
        # For each row in the group, find its fingerprint pick
        picks: set[int] = set()
        row_picks: list[tuple[dict, int | None]] = []
        for bb in bb_rows:
            cands = _candidates_for(bb, idx)
            groups = _group_mpg_by_hp(cands, tcl_mpg)
            bb_mpg_row = bb_mpg.get(bb["epa_id"]) or {}
            pick = _pick_closest_hp(groups, bb_mpg_row)
            if pick is not None:
                picks.add(pick)
            row_picks.append((bb, pick))
        if picks == hp_union:
            cov_all_covered += 1
        else:
            cov_partial.append({
                "year": y, "make": m, "model": mn,
                "hp_union": sorted(hp_union), "picks": sorted(picks),
                "rows": len(bb_rows),
            })
        # Full dump for Mustang 1996 and Thunderbird 1993
        for yr, mk, mdl in wanted_examples:
            if y == yr and m == mk and mdl in mn.upper():
                for bb, pick in row_picks:
                    bb_mpg_row = bb_mpg.get(bb["epa_id"]) or {}
                    cov_detailed.append({
                        "year": y, "make": bb["make_raw"],
                        "model": bb["model_raw"], "displ": bb["displacement_l"],
                        "cyl": bb["cylinders"], "trany": bb["trany_raw"],
                        "drive": bb["drive_raw"],
                        "eng_dscr": bb["eng_dscr"],
                        "s_charger": bb["s_charger"],
                        "t_charger": bb["t_charger"],
                        "ucity": bb_mpg_row.get("UCity"),
                        "uhwy": bb_mpg_row.get("UHighway"),
                        "comb_u": bb_mpg_row.get("comb08U"),
                        "hp_union": sorted(hp_union),
                        "picked_hp": pick,
                    })
                break

    lines = [
        "# MPG fingerprint v2: decoy + coverage",
        "",
        "## (a) Decoy test",
        "",
        "For each backbone row whose join is already unambiguous (spread 0),",
        "inject one additional TCL record from the same (year, make) with a",
        "different rated horsepower and valid MPG data. Rerun the fingerprint.",
        "Correct answer = the original unique HP.",
        "",
        f"- spread-0 backbone rows with MPG data: **{decoy_total + decoy_no_eligible_decoy:,}**",
        f"- eligible (had at least one decoy candidate): **{decoy_total:,}**",
        f"- fingerprint picked the **original** HP despite decoy: "
        f"**{decoy_hits:,}** ({100 * decoy_hits / max(1, decoy_total):.1f}%)",
        f"- fingerprint was fooled by the decoy: "
        f"**{decoy_total - decoy_hits:,}** ({100 * (decoy_total - decoy_hits) / max(1, decoy_total):.1f}%)",
        "",
        "### Example fails (fingerprint picked the decoy)",
        "",
        "| year | make | model | correct HP | decoy HP | fingerprint picked | UCity | UHwy |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for e in examples:
        lines.append(
            f"| {e['year']} | {e['make']} | {e['model']} | {e['orig_hp']} | "
            f"{e['decoy_hp']} | {e['picked']} | {e['ucity']} | {e['uhwy']} |"
        )

    lines.append("")
    lines.append("## (b) Coverage test")
    lines.append("")
    lines.append("For each backbone (year, make_norm, model_norm) group whose")
    lines.append("union of candidate HP values has 2 or more distinct ratings,")
    lines.append("does every rating end up as the fingerprint pick for at least")
    lines.append("one backbone row in the group?")
    lines.append("")
    lines.append(f"- groups with 2+ candidate ratings: **{cov_total_groups:,}**")
    lines.append(f"- all ratings covered by at least one row: **{cov_all_covered:,}** "
                 f"({100 * cov_all_covered / max(1, cov_total_groups):.1f}%)")
    lines.append(f"- partial coverage (some rating never picked): "
                 f"**{len(cov_partial):,}** ({100 * len(cov_partial) / max(1, cov_total_groups):.1f}%)")
    lines.append("")
    lines.append("### 15 partial-coverage examples")
    lines.append("")
    lines.append("| year | make | model | candidate HP union | HP values that were picked |")
    lines.append("|---|---|---|---|---|")
    for e in cov_partial[:15]:
        lines.append(f"| {e['year']} | {e['make']} | {e['model']} | "
                     f"{';'.join(str(h) for h in e['hp_union'])} | "
                     f"{';'.join(str(h) for h in e['picks'])} |")
    lines.append("")
    lines.append("### 1996 Mustang and 1993 Thunderbird: every backbone row")
    lines.append("")
    lines.append("| year | make | model | displ | cyl | trany | drive | eng_dscr | sCharger | tCharger | UCity | UHwy | comb08U | HP union | picked HP |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for d in cov_detailed:
        lines.append(
            f"| {d['year']} | {d['make']} | {d['model']} | {d['displ']} | {d['cyl']} | "
            f"{d['trany']} | {d['drive']} | {d['eng_dscr']} | "
            f"{d['s_charger']} | {d['t_charger']} | {d['ucity']} | {d['uhwy']} | "
            f"{d['comb_u']} | {';'.join(str(h) for h in d['hp_union'])} | {d['picked_hp']} |"
        )

    (SPIKE_DIR / "b4_mpg_fingerprint_v2.md").write_text(
        "\n".join(lines), encoding="utf-8"
    )
    print(f"[mpg v2] wrote {SPIKE_DIR / 'b4_mpg_fingerprint_v2.md'}")


# ====================================================================
if __name__ == "__main__":
    print("[1] applied join report")
    applied_join_report()
    print("[2] exact-only make crosswalk")
    crosswalk_exact()
    print("[3] mpg fingerprint v2 (decoy + coverage)")
    mpg_fingerprint_v2()
    print("[done]")
