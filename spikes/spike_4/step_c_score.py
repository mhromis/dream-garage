"""Spike 4, Step C: score the current join against data/spike4/truth.csv.

Report only. No join rule changes.

For each truth row:
  - found: pick the backbone row(s) using the SAME rules as the join
    (make_norm via crosswalk, then exact-name tier -> token overlap),
    narrow by displacement +/- 0.2 L and cylinders when truth has
    them, and take the resulting hp_join entries.
  - hp score:
      (a) when the candidates collapse to one rating, is it within 2%
          / 5% / off vs truth hp;
      (b) when several ratings survive, is truth hp IN the set and
          what is the spread;
      (c) fp_hp within 2% / 5% / off.
      Skip rows 61 and 65. Row 60: system hp (134) is scored; also
      show engine-only (98 per hp_note).
  - weight score: ETW-300 vs [truth.low, truth.high] widened by 3% on
    each side -> inside / outside and the error in lb.
  - trim mapping: truth trim maps to one / several / no backbone rows.

Tags per spec:
  same_engine_tune     = 14,15,24,25,26,27,42,43
  same_name_diff_engine = 1,2,40,77,50,52
  rating_change_in_gen = 24,25
  exotic               = 63,64,65,66,69
  ev_hybrid            = 60,61
  rotary               = 57,58
  pre_2000             = 49,58,59,76

Reports break down by family, era (pre-2000, 2000-2014, 2015+), and
case type, then check the spec's go criteria on 2000+ rows.
"""
from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from pathlib import Path

from .join import (
    STOPLIST, _f, _i, _bb_mpg, _tcl_mpg, exact_model_match, find_candidates,
    index_tcl, model_match, model_tokens, summarize_candidates,
    fingerprint_pick,
)

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "spike-4"
SPIKE_DIR = ROOT / "spikes" / "spike_4"


_WS = re.compile(r"\s+")
_NON_ALNUM_SPACE = re.compile(r"[^A-Z0-9 ]")


def norm(s: str) -> str:
    if not s:
        return ""
    up = s.upper().replace("-", "")
    return _WS.sub(" ", _NON_ALNUM_SPACE.sub(" ", up)).strip()


CASE_TAGS = {
    "same_engine_tune": {"14", "15", "24", "25", "26", "27", "42", "43"},
    "same_name_diff_engine": {"1", "2", "40", "77", "50", "52"},
    "rating_change_in_gen": {"24", "25"},
    "exotic": {"63", "64", "65", "66", "69"},
    "ev_hybrid": {"60", "61"},
    "rotary": {"57", "58"},
    "pre_2000": {"49", "58", "59", "76"},
}
SKIP_HP = {"61", "65"}


def case_tags_for(row_id: str) -> list[str]:
    return [t for t, ids in CASE_TAGS.items() if row_id in ids]


def era(year: int) -> str:
    if year < 2000:
        return "pre-2000"
    if year <= 2014:
        return "2000-2014"
    return "2015+"


# --------------------------------------------------------------------
# Backbone-row selection for a truth row
# --------------------------------------------------------------------
def select_backbone_rows(truth: dict, backbone: list[dict]) -> list[dict]:
    """Pick backbone rows at (year, make_norm) and model_norm, then
    narrow by displacement +/- 0.2 L and by cylinders if truth has them.
    Mirrors the join's model-match rules (exact first, then token overlap)."""
    yr = truth["year"]
    make_n = norm(truth["make"])
    truth_model_n = norm(truth["model"])
    truth_trim_n = norm(truth["trim"])
    truth_displ = _f(truth["displacement_l"])
    truth_cyl = _i(truth["cylinders"])

    # Scope to year + make_norm
    pool = [r for r in backbone
            if r["year"] == yr and r["make_norm"] == make_n]
    if not pool:
        return []

    # Exact-name tier first
    exact = [r for r in pool
             if exact_model_match(r["model_norm"], r["base_model"], truth_model_n)]
    picked = exact
    if not picked:
        tt = model_tokens(truth_model_n)
        over = [r for r in pool
                if model_match(model_tokens(r["model_norm"]), tt,
                               r["base_model"], truth_model_n)]
        # Also accept token overlap with truth_trim_n for cars whose
        # truth "model" is something like "M3" with a distinct TCL
        # carline that writes "M3 COUPE".
        if not over and truth_trim_n:
            tt2 = model_tokens(truth_trim_n)
            over = [r for r in pool
                    if model_match(model_tokens(r["model_norm"]), tt2,
                                   r["base_model"], truth_trim_n)]
        picked = over
    if not picked:
        return []

    # Narrow by displacement
    if truth_displ is not None:
        narrowed = [r for r in picked
                    if _f(r["displacement_l"]) is not None
                    and abs(_f(r["displacement_l"]) - truth_displ) <= 0.2]
        if narrowed:
            picked = narrowed
    # Narrow by cylinders
    if truth_cyl is not None:
        narrowed = [r for r in picked
                    if _i(r["cylinders"]) == truth_cyl]
        if narrowed:
            picked = narrowed
    return picked


# --------------------------------------------------------------------
# HP scoring helpers
# --------------------------------------------------------------------
def pct_err(predicted: int, truth_hp: int) -> float:
    if truth_hp == 0:
        return float("inf")
    return abs(predicted - truth_hp) / truth_hp * 100.0


def hp_bucket(err_pct: float) -> str:
    if err_pct <= 2.0:
        return "within_2"
    if err_pct <= 5.0:
        return "within_5"
    return "off"


# --------------------------------------------------------------------
# Main scoring pass
# --------------------------------------------------------------------
def main() -> None:
    truth = list(csv.DictReader((ROOT / "data" / "spike4" / "truth.csv").open(encoding="utf-8")))
    backbone = list(csv.DictReader((OUT_DIR / "backbone.csv").open(encoding="utf-8")))
    tcl = list(csv.DictReader((OUT_DIR / "tcl.csv").open(encoding="utf-8")))
    bb_by_id = {r["epa_id"]: r for r in backbone}
    tcl_idx = index_tcl(tcl)

    per_row: list[dict] = []
    for t in truth:
        tid = t["id"]
        found = select_backbone_rows(t, backbone)

        # If no backbone found at all, record and continue
        if not found:
            per_row.append({
                "id": tid, "year": t["year"], "make": t["make"], "model": t["model"],
                "trim": t["trim"], "family": t["family"],
                "found": "no", "backbone_count": 0,
                "match_tier": "", "hp_values": "", "hp_spread": 0,
                "distinct_hp_count": 0,
                "single_hp": None, "hp_in_set": None,
                "hp_err_pct": None, "hp_bucket": "no_backbone",
                "fp_hp": None, "fp_err_pct": None, "fp_bucket": "no_fp",
                "weight_etw_minus_300": None, "weight_err_lb": None,
                "weight_inside": None,
                "trim_map_count": 0, "trim_map_class": "no_match",
                "notes": "no backbone row at (year, make, model)",
            })
            continue

        # Aggregate candidates across the picked backbone rows, using
        # the join's exact logic (via find_candidates). Then summarize.
        all_cands: list[dict] = []
        tiers: set[str] = set()
        notes_collected: set[str] = set()
        seen: set[tuple[str, str]] = set()
        for bb in found:
            cands, notes = find_candidates(bb, tcl_idx)
            for n in notes:
                notes_collected.add(n)
                if n.startswith("name_tier_"):
                    tiers.add(n.replace("name_tier_", ""))
            for c in cands:
                k = (c["source_file"], c["source_row"])
                if k not in seen:
                    seen.add(k)
                    all_cands.append(c)

        summary = summarize_candidates(all_cands) if all_cands else None

        # Fingerprint: pick one, use the first backbone row's epa_id
        # (the primary row; aggregated candidates are the pooled set)
        primary_bb = found[0]
        fp_hp, fp_conf = fingerprint_pick(primary_bb["epa_id"], all_cands) if all_cands else (None, "none")

        # HP scoring
        hp_info = {
            "single_hp": None, "hp_in_set": None, "hp_err_pct": None,
            "hp_bucket": "no_hp_data",
        }
        if tid not in SKIP_HP and summary and summary["distinct_hp_count"] > 0 and t["hp"]:
            try:
                thp = int(float(t["hp"]))
            except ValueError:
                thp = None
            hp_vals = [int(x) for x in summary["hp_values"].split(";") if x]
            if thp is not None:
                if summary["distinct_hp_count"] == 1:
                    err = pct_err(hp_vals[0], thp)
                    hp_info["single_hp"] = hp_vals[0]
                    hp_info["hp_err_pct"] = round(err, 2)
                    hp_info["hp_bucket"] = hp_bucket(err)
                else:
                    hp_info["hp_in_set"] = thp in hp_vals
                    # Also report best-case error (closest candidate)
                    best = min(hp_vals, key=lambda h: abs(h - thp))
                    err = pct_err(best, thp)
                    hp_info["hp_err_pct"] = round(err, 2)
                    hp_info["hp_bucket"] = (
                        "in_set_" + hp_bucket(err) if hp_info["hp_in_set"]
                        else "not_in_set_closest_" + hp_bucket(err)
                    )
        elif tid in SKIP_HP:
            hp_info["hp_bucket"] = "skip"

        # fp scoring
        fp_info = {"fp_hp": fp_hp, "fp_err_pct": None, "fp_bucket": "no_fp"}
        if fp_hp is not None and t["hp"] and tid not in SKIP_HP:
            try:
                thp = int(float(t["hp"]))
                err = pct_err(fp_hp, thp)
                fp_info["fp_err_pct"] = round(err, 2)
                fp_info["fp_bucket"] = hp_bucket(err)
            except ValueError:
                pass

        # Weight scoring
        weight = {"weight_etw_minus_300": None, "weight_err_lb": None,
                  "weight_inside": None}
        if t["weight_lb_low"] and t["weight_lb_high"] and summary:
            etws = [int(x) for x in summary["etw_values"].split(";") if x]
            if etws:
                # Pick the median ETW
                etws_sorted = sorted(etws)
                etw = etws_sorted[len(etws_sorted) // 2]
                curb_est = etw - 300
                low = float(t["weight_lb_low"]) * 0.97
                high = float(t["weight_lb_high"]) * 1.03
                weight["weight_etw_minus_300"] = curb_est
                weight["weight_inside"] = low <= curb_est <= high
                # Error vs the nearest end of the band
                tlow = float(t["weight_lb_low"])
                thigh = float(t["weight_lb_high"])
                if curb_est < tlow:
                    weight["weight_err_lb"] = round(tlow - curb_est)
                elif curb_est > thigh:
                    weight["weight_err_lb"] = round(curb_est - thigh)
                else:
                    weight["weight_err_lb"] = 0

        # Trim mapping: how many of the `found` backbone rows carry the
        # truth trim as a token in their model_raw / base_model
        truth_trim_n = norm(t["trim"])
        trim_hit = []
        if truth_trim_n:
            for r in found:
                hay = norm((r["model_raw"] or "") + " " + (r["base_model"] or ""))
                if truth_trim_n and (truth_trim_n == norm(r["model_raw"])
                                     or truth_trim_n == r["base_model"].upper().strip()
                                     or truth_trim_n in hay.split()):
                    trim_hit.append(r)
        trim_map_class = ("no_match" if not trim_hit
                          else "one" if len(trim_hit) == 1 else "several")

        per_row.append({
            "id": tid, "year": t["year"], "make": t["make"], "model": t["model"],
            "trim": t["trim"], "family": t["family"],
            "found": "yes", "backbone_count": len(found),
            "match_tier": "/".join(sorted(tiers)),
            "hp_values": summary["hp_values"] if summary else "",
            "hp_spread": summary["hp_spread"] if summary else 0,
            "distinct_hp_count": summary["distinct_hp_count"] if summary else 0,
            **hp_info, **fp_info, **weight,
            "trim_map_count": len(trim_hit), "trim_map_class": trim_map_class,
            "notes": "|".join(sorted(notes_collected)),
        })

    # Row 60 engine-only fallback (98 hp per truth_notes)
    extra_row_60 = None
    for p in per_row:
        if p["id"] == "60":
            engine_hp = 98
            if p["hp_values"]:
                hp_vals = [int(x) for x in p["hp_values"].split(";")]
                best = min(hp_vals, key=lambda h: abs(h - engine_hp))
                err = pct_err(best, engine_hp)
                extra_row_60 = {
                    "best_candidate_vs_98": best,
                    "err_pct": round(err, 2),
                    "in_set": engine_hp in hp_vals,
                }
            break

    # Write per-row CSV
    csv_path = SPIKE_DIR / "step_c_per_row.csv"
    with csv_path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(per_row[0].keys()))
        w.writeheader()
        for p in per_row:
            w.writerow(p)
    print(f"[per_row] wrote {csv_path}")

    # ----------------------------------------------------------------
    # Aggregate reporting
    # ----------------------------------------------------------------
    def bucketize(subset: list[dict], field: str) -> Counter:
        c: Counter = Counter()
        for r in subset:
            v = r.get(field)
            c[str(v)] += 1
        return c

    # Build report
    lines = ["# Spike 4 Step C: score against truth.csv (77 rows)", ""]
    lines.append("Report-only. Join rules unchanged. Rows 61 and 65 are excluded")
    lines.append("from HP scoring per truth_notes.md (Tesla publishes no SAE rating;")
    lines.append("360 CS stays blank). Row 60 is scored as system HP (134); the")
    lines.append("engine-only (98) is also reported below.")
    lines.append("")

    # Found rate
    found_yes = [p for p in per_row if p["found"] == "yes"]
    found_no = [p for p in per_row if p["found"] == "no"]
    lines.append("## Found rate")
    lines.append("")
    lines.append(f"- backbone row at (year, make, model, engine): "
                 f"**{len(found_yes)} / {len(per_row)}** "
                 f"({100 * len(found_yes) / len(per_row):.1f}%)")
    if found_no:
        lines.append(f"- rows with no backbone row: {len(found_no)}")
        for p in found_no:
            lines.append(f"  - {p['id']} / {p['year']} {p['make']} {p['model']} ({p['trim']}) - {p['family']}")
    lines.append("")

    # Tier use
    tier_c: Counter = Counter()
    for p in found_yes:
        tier_c[p["match_tier"] or "none"] += 1
    lines.append("## Match tier (on found rows)")
    lines.append("")
    for k, v in tier_c.most_common():
        lines.append(f"- `{k}`: {v}")
    lines.append("")

    # HP buckets overall
    hp_c: Counter = Counter()
    for p in per_row:
        hp_c[p["hp_bucket"]] += 1
    lines.append("## HP buckets (overall)")
    lines.append("")
    lines.append("| bucket | count |")
    lines.append("|---|---|")
    for k in ("within_2", "within_5", "off",
              "in_set_within_2", "in_set_within_5", "in_set_off",
              "not_in_set_closest_within_2", "not_in_set_closest_within_5",
              "not_in_set_closest_off",
              "no_hp_data", "no_backbone", "skip"):
        if hp_c.get(k):
            lines.append(f"| {k} | {hp_c[k]} |")
    lines.append("")

    # fp buckets
    fp_c: Counter = Counter()
    for p in per_row:
        fp_c[p["fp_bucket"]] += 1
    lines.append("## fp_hp buckets (overall)")
    lines.append("")
    lines.append("| bucket | count |")
    lines.append("|---|---|")
    for k in ("within_2", "within_5", "off", "no_fp"):
        if fp_c.get(k):
            lines.append(f"| {k} | {fp_c[k]} |")
    lines.append("")

    # Weight
    weight_inside = sum(1 for p in per_row if p["weight_inside"] is True)
    weight_outside = sum(1 for p in per_row if p["weight_inside"] is False)
    weight_no_data = sum(1 for p in per_row if p["weight_inside"] is None)
    errs = [p["weight_err_lb"] for p in per_row if p["weight_err_lb"] is not None]
    errs_sorted = sorted(errs)
    med = errs_sorted[len(errs_sorted) // 2] if errs_sorted else None
    worst = max(errs) if errs else None
    lines.append("## Weight (ETW-300 vs truth range widened +/- 3%)")
    lines.append("")
    lines.append(f"- inside range: {weight_inside}")
    lines.append(f"- outside range: {weight_outside}")
    lines.append(f"- no ETW data: {weight_no_data}")
    if errs:
        lines.append(f"- error in lb: median {med}, worst {worst}")
    lines.append("")

    # Trim mapping
    tm_c: Counter = Counter()
    for p in per_row:
        tm_c[p["trim_map_class"]] += 1
    lines.append("## Trim mapping")
    lines.append("")
    for k in ("one", "several", "no_match"):
        lines.append(f"- {k}: {tm_c.get(k, 0)}")
    lines.append("")

    # By family
    lines.append("## By family")
    lines.append("")
    lines.append("| family | rows | found | hp_within_2 | fp_within_2 | weight_inside | trim_one |")
    lines.append("|---|---|---|---|---|---|---|")
    by_family: dict[str, list[dict]] = defaultdict(list)
    for p in per_row:
        by_family[p["family"]].append(p)
    for fam in sorted(by_family):
        rows = by_family[fam]
        found_n = sum(1 for p in rows if p["found"] == "yes")
        hpw2 = sum(1 for p in rows if p["hp_bucket"] == "within_2"
                   or p["hp_bucket"].startswith("in_set_within_2"))
        fpw2 = sum(1 for p in rows if p["fp_bucket"] == "within_2")
        wti = sum(1 for p in rows if p["weight_inside"] is True)
        trone = sum(1 for p in rows if p["trim_map_class"] == "one")
        lines.append(f"| {fam} | {len(rows)} | {found_n} | {hpw2} | {fpw2} | {wti} | {trone} |")
    lines.append("")

    # By era
    lines.append("## By era")
    lines.append("")
    lines.append("| era | rows | found | hp_within_2 | fp_within_2 | weight_inside | weight_err_median_lb |")
    lines.append("|---|---|---|---|---|---|---|")
    by_era: dict[str, list[dict]] = defaultdict(list)
    for p in per_row:
        by_era[era(int(p["year"]))].append(p)
    for e in ("pre-2000", "2000-2014", "2015+"):
        rows = by_era.get(e, [])
        found_n = sum(1 for p in rows if p["found"] == "yes")
        hpw2 = sum(1 for p in rows if p["hp_bucket"] == "within_2"
                   or p["hp_bucket"].startswith("in_set_within_2"))
        fpw2 = sum(1 for p in rows if p["fp_bucket"] == "within_2")
        wti = sum(1 for p in rows if p["weight_inside"] is True)
        era_errs = sorted([p["weight_err_lb"] for p in rows if p["weight_err_lb"] is not None])
        med_e = era_errs[len(era_errs) // 2] if era_errs else None
        lines.append(f"| {e} | {len(rows)} | {found_n} | {hpw2} | {fpw2} | {wti} | {med_e} |")
    lines.append("")

    # By case type
    lines.append("## By case type")
    lines.append("")
    lines.append("| case type | rows | found | hp_within_2 | fp_within_2 | weight_inside | notes |")
    lines.append("|---|---|---|---|---|---|---|")
    for tag in CASE_TAGS:
        ids = CASE_TAGS[tag]
        rows = [p for p in per_row if p["id"] in ids]
        found_n = sum(1 for p in rows if p["found"] == "yes")
        hpw2 = sum(1 for p in rows if p["hp_bucket"] == "within_2"
                   or p["hp_bucket"].startswith("in_set_within_2"))
        fpw2 = sum(1 for p in rows if p["fp_bucket"] == "within_2")
        wti = sum(1 for p in rows if p["weight_inside"] is True)
        lines.append(f"| {tag} | {len(rows)} | {found_n} | {hpw2} | {fpw2} | {wti} | |")
    lines.append("")

    # Row 60 engine-only fallback
    if extra_row_60:
        lines.append("## Row 60 (2010 Prius) engine-only comparison")
        lines.append("")
        lines.append(f"- truth system HP: 134; truth engine-only HP (per hp_note): 98")
        lines.append(f"- closest candidate to 98: **{extra_row_60['best_candidate_vs_98']}** "
                     f"(err {extra_row_60['err_pct']}%); 98 in candidate set: {extra_row_60['in_set']}")
        lines.append("")

    # Go criteria against 2000+ rows
    lines.append("## Go / no-go criteria (spec; 2000+ rows)")
    lines.append("")
    post_2000 = [p for p in per_row if int(p["year"]) >= 2000 and p["id"] not in SKIP_HP]
    pct = lambda n, d: f"{100 * n / d:.1f}%" if d else "-"
    found_p = sum(1 for p in post_2000 if p["found"] == "yes")
    lines.append(f"**1. Backbone has a row for at least 95%**: "
                 f"{found_p} / {len(post_2000)} = **{pct(found_p, len(post_2000))}**")
    if found_p / max(1, len(post_2000)) >= 0.95:
        lines.append("  - PASS")
    else:
        lines.append("  - FAIL; missing rows:")
        for p in post_2000:
            if p["found"] != "yes":
                lines.append(f"    - {p['id']} / {p['year']} {p['make']} {p['model']} {p['trim']}")
    lines.append("")

    # 2. HP within 2% on at least 95% of covered rows, every miss explained
    covered = [p for p in post_2000 if p["found"] == "yes" and p["hp_bucket"] != "no_hp_data"]
    hp_ok = [p for p in covered
             if p["hp_bucket"] == "within_2" or p["hp_bucket"] == "in_set_within_2"]
    lines.append(f"**2. HP within 2% on at least 95% of covered rows (clean) OR in-set**: "
                 f"{len(hp_ok)} / {len(covered)} = **{pct(len(hp_ok), len(covered))}**")
    misses = [p for p in covered if p not in hp_ok]
    if misses:
        lines.append("  - misses:")
        for p in misses[:30]:
            lines.append(f"    - {p['id']} / {p['year']} {p['make']} {p['model']} {p['trim']}"
                         f" -> hp_bucket={p['hp_bucket']} values=[{p['hp_values']}]"
                         f" err={p['hp_err_pct']}%")
    lines.append("")

    # 3. Same-engine tunes separated by source or curated list
    se_rows = [p for p in per_row if p["id"] in CASE_TAGS["same_engine_tune"]
               and int(p["year"]) >= 2000]
    sep = sum(1 for p in se_rows
              if p["distinct_hp_count"] == 1
              and (p["hp_bucket"] == "within_2" or p["hp_bucket"] == "within_5"))
    lines.append(f"**3. Same-engine tunes separated (unique HP) and within 5%**: "
                 f"{sep} / {len(se_rows)} = **{pct(sep, len(se_rows))}**")
    for p in se_rows:
        lines.append(f"    - {p['id']} / {p['year']} {p['make']} {p['model']} {p['trim']}:"
                     f" distinct_hp={p['distinct_hp_count']} values=[{p['hp_values']}]"
                     f" bucket={p['hp_bucket']}")
    lines.append("")

    # 4. Weight error median under 3% with known worst case
    w_rows = [p for p in post_2000 if p["weight_err_lb"] is not None]
    rel_errs = []
    for p in w_rows:
        # relative error vs truth midpoint
        t_match = next(tr for tr in truth if tr["id"] == p["id"])
        if not (t_match["weight_lb_low"] and t_match["weight_lb_high"]):
            continue
        mid = (float(t_match["weight_lb_low"]) + float(t_match["weight_lb_high"])) / 2
        rel_errs.append(p["weight_err_lb"] / mid * 100 if mid else 0)
    rel_errs.sort()
    med_pct = rel_errs[len(rel_errs) // 2] if rel_errs else None
    worst_pct = max(rel_errs) if rel_errs else None
    lines.append(f"**4. Weight error median under 3%, known worst**: "
                 f"median {med_pct:.1f}% worst {worst_pct:.1f}%" if med_pct is not None else "**4. Weight error**: no data")
    lines.append("")

    (SPIKE_DIR / "step_c_report.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[report] wrote {SPIKE_DIR / 'step_c_report.md'}")


if __name__ == "__main__":
    main()
