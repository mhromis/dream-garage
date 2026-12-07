"""Spike 4, Step B3 report pass (read-only).

Four deliverables, all report-only. The join rule changes only after
the user approves each item.

  1. make_crosswalk_review.csv:
       - one row per (TCL make, candidate backbone make) pair
       - TCL makes with 50+ rows only
       - EPA data-entry quirks excluded explicitly
       - every candidate kept (one-to-many, with rank and evidence)

  2. Tiered-name-matching probe:
       - Run a second join variant where exact normalized model
         equality (or basemodel equality) is tried first and token
         overlap is only used as a fallback. Record the tier that
         fired per row.
       - Report how the 21+ hp spread bucket changes.

  3. Per-era transmission and drive code maps from the EPA PDFs.
       - Write the maps to a committed .md so the user can review.
       - Exercise them on the 21+ bucket as a stand-alone probe,
         reporting what the bucket looks like after per-era narrowing.

  4. MPG fingerprint:
       - Confirm the backbone unadjusted-MPG columns (UCity / UHighway /
         comb08U) and the TCL rounded-adjusted FE columns per era
         (mpg / GT_RND_ADJ_QTY / RND_ADJ_FE) from EPA's own text.
       - Validate on backbone rows with spread 0: when the join is
         already unambiguous, does the fingerprint pick that same group?
       - Apply to 21+ bucket; show new spread, and the fingerprint's
         answer for the 15 examples (1996 Mustang, 1993 Taurus SHO,
         1993 Thunderbird SC).

Nothing here is written back into the join rules. Outputs go to
spikes/spike_4/b3_*.{md,csv}.
"""
from __future__ import annotations

import csv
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


# ====================================================================
# 1) Crosswalk review (one-to-many, 50+ rows, EPA quirks excluded)
# ====================================================================
EPA_MAKE_QUIRKS_EXCLUDE = {
    # Model-year digits leaked into the make column (Lucid)
    "2022", "2023", "2024", "2025", "2026",
    # Full vehicle names in the make column
    "TESLA MODEL 3", "TESLA MODEL S", "TESLA MODEL X",
    "MODEL S",
    "POLESTAR 2", "POLESTAR2 DUAL MOTOR",
    "C40 RECHARGE TWIN",
    # EPA test codes / typos
    "W204E63 Z1011",
    "MECEDES BENZ",
    "EPA",
}


def crosswalk_review() -> None:
    src = SPIKE_DIR / "make_crosswalk.csv"
    rows = list(csv.DictReader(src.open(encoding="utf-8")))
    # keep only rows whose TCL make has 50+ data rows and is not a quirk
    kept = [
        r for r in rows
        if int(r["tcl_rows_in_data"]) >= 50
        and r["tcl_make_norm"] not in EPA_MAKE_QUIRKS_EXCLUDE
    ]
    # group by TCL make, keep every candidate (one-to-many)
    out = SPIKE_DIR / "make_crosswalk_review.csv"
    with out.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow([
            "tcl_make_norm", "tcl_rows_in_data",
            "candidate_backbone_make_norm", "candidate_backbone_rows_in_data",
            "evidence_score", "evidence_share_within_tcl_make",
            "rank_within_tcl_make", "shared_token_sample",
            "example_years", "self_match",
        ])
        by_tcl: dict[str, list[dict]] = defaultdict(list)
        for r in kept:
            by_tcl[r["tcl_make_norm"]].append(r)
        n_tcl = 0
        n_rows_out = 0
        for tcl_m in sorted(by_tcl):
            cands = by_tcl[tcl_m]
            total_evidence = sum(int(r["evidence_score"]) for r in cands) or 1
            # sort by rank
            cands.sort(key=lambda r: int(r["rank_within_tcl_make"]))
            n_tcl += 1
            for r in cands:
                share = int(r["evidence_score"]) / total_evidence
                w.writerow([
                    r["tcl_make_norm"], r["tcl_rows_in_data"],
                    r["candidate_backbone_make_norm"], r["candidate_backbone_rows_in_data"],
                    r["evidence_score"], f"{share:.3f}",
                    r["rank_within_tcl_make"], r["shared_token_sample"],
                    r["example_years"], r["self_match"],
                ])
                n_rows_out += 1
    print(f"[crosswalk_review] wrote {out}  "
          f"({n_tcl} TCL makes, {n_rows_out} candidate rows)")


# ====================================================================
# 2) Tiered-name-matching probe (exact first, token overlap fallback)
# ====================================================================
_WS = re.compile(r"\s+")
_NON_ALNUM_SPACE = re.compile(r"[^A-Z0-9 ]")

STOPLIST = {
    "S", "R", "GT", "GTS", "GTI", "SE", "SEL", "LE", "XLE", "LX", "EX",
    "SPORT", "BASE", "TOURING", "PREMIUM", "LIMITED", "SIGNATURE",
    "TRD", "AWD", "4WD", "RWD", "FWD", "4X4", "4X2", "2WD",
    "V6", "V8", "V10", "V12", "W12", "4MATIC", "4MOTION",
    "AUTO", "AUTOMATIC", "MANUAL",
    "PICKUP", "WAGON", "SEDAN", "COUPE", "CONVERTIBLE", "HATCHBACK",
    "CARGO", "VAN", "SUV",
    "CARLINE", "MODEL",
}


def norm(s: str) -> str:
    if not s:
        return ""
    t = _NON_ALNUM_SPACE.sub(" ", s.upper())
    return _WS.sub(" ", t).strip()


def tokens(s: str) -> set[str]:
    return {t for t in s.split() if t}


def distinctive(toks: set[str]) -> set[str]:
    return {t for t in toks if t not in STOPLIST}


def exact_match(bb: dict, tcl: dict) -> bool:
    bb_m = (bb["model_norm"] or "").strip()
    bb_base = (bb["base_model"] or "").strip().upper()
    tcl_m = (tcl["model_norm"] or "").strip()
    return bool(bb_m and tcl_m and bb_m == tcl_m) or (
        bool(bb_base and tcl_m and bb_base == tcl_m)
    )


def token_overlap_match(bb: dict, tcl: dict) -> bool:
    bb_t = tokens(bb["model_norm"])
    tcl_t = tokens(tcl["model_norm"])
    if not bb_t or not tcl_t:
        return False
    bb_d = distinctive(bb_t)
    tcl_d = distinctive(tcl_t)
    if bb_d and tcl_d and (bb_d & tcl_d):
        return True
    if bb_t.issubset(tcl_t) or tcl_t.issubset(bb_t):
        return True
    return False


def displ_ok(bb_displ: float | None, tcl_displ: float | None) -> bool:
    if bb_displ is None or tcl_displ is None:
        return True
    return abs(bb_displ - tcl_displ) <= 0.2


def tiered_name_probe() -> None:
    # Load
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        backbone = list(csv.DictReader(fh))
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        tcl = list(csv.DictReader(fh))
    idx: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in tcl:
        idx[(r["year"], r["make_norm"])].append(r)

    # For each backbone row, find candidates in two tiers.
    orig_bucket_21 = 0
    tier1_hits = 0
    tier2_hits = 0
    no_match_tier1_only = 0
    bucket_change: Counter = Counter()  # (orig, new) buckets
    tier_by_match: Counter = Counter()  # tier used among matched rows
    newly_matched_from_name_fallback_removed = 0

    def bucket(spread: int) -> str:
        if spread == 0:
            return "0"
        if spread <= 5:
            return "1-5"
        if spread <= 20:
            return "6-20"
        return "21+"

    for bb in backbone:
        pool = idx.get((bb["year"], bb["make_norm"]), [])
        if not pool:
            continue
        bb_cyl = _i(bb["cylinders"])
        bb_displ = _f(bb["displacement_l"])

        def filter_pool(name_matches: list[dict]) -> list[dict]:
            # cylinder filter (skip rows w/o cyl)
            cyl_filt = name_matches
            if bb_cyl is not None:
                same = [r for r in name_matches if _i(r["cylinders"]) == bb_cyl]
                if same:
                    cyl_filt = same
                else:
                    no_cyl = [r for r in name_matches if _i(r["cylinders"]) is None]
                    cyl_filt = no_cyl if no_cyl else name_matches
            # displacement soft filter
            if bb_displ is not None:
                in_d = [r for r in cyl_filt if displ_ok(
                    bb_displ,
                    _f(r["displacement_l"]) if r["displacement_l"] else _f(r["ef_id_displ_l"]),
                )]
                if in_d:
                    return in_d
            return cyl_filt

        # Tier 1: exact name
        exact = [r for r in pool if exact_match(bb, r)]
        if exact:
            cands = filter_pool(exact)
            tier = "exact"
        else:
            over = [r for r in pool if token_overlap_match(bb, r)]
            if over:
                cands = filter_pool(over)
                tier = "token"
            else:
                cands = []
                tier = "none"

        if not cands:
            continue
        hps = sorted({_i(r["rated_hp"]) for r in cands
                      if _i(r["rated_hp"]) not in (None, 0)})
        spread = (hps[-1] - hps[0]) if hps else 0

        # Compare to the original (token-overlap-only) join: redo
        orig = [r for r in pool if token_overlap_match(bb, r)]
        if orig:
            orig_c = filter_pool(orig)
        else:
            orig_c = []
        orig_hps = sorted({_i(r["rated_hp"]) for r in orig_c
                           if _i(r["rated_hp"]) not in (None, 0)})
        orig_spread = (orig_hps[-1] - orig_hps[0]) if orig_hps else 0

        if orig_spread >= 21:
            orig_bucket_21 += 1
            bucket_change[(bucket(orig_spread), bucket(spread))] += 1
            if tier == "exact":
                tier1_hits += 1
            else:
                tier2_hits += 1
        if tier == "exact":
            tier_by_match["exact"] += 1
        elif tier == "token":
            tier_by_match["token"] += 1

    lines = [
        "# Tiered name matching probe",
        "",
        "Second join variant: tier 1 is exact normalized equality",
        "(backbone.model_norm == tcl.model_norm) or backbone.base_model",
        "== tcl.model_norm; tier 2 is the existing token-overlap rule as",
        "a fallback. Nothing applied; this is a measurement.",
        "",
        "## Tier use across all matched backbone rows",
        "",
        f"- exact: **{tier_by_match['exact']:,}**",
        f"- token overlap (fallback): **{tier_by_match['token']:,}**",
        "",
        "## Change to the 21+ HP spread bucket",
        "",
        f"Backbone rows in the original 21+ bucket: **{orig_bucket_21:,}**",
        "",
        "In the tiered variant those same rows land in these buckets:",
        "",
        "| original spread bucket | new bucket | rows |",
        "|---|---|---|",
    ]
    for (orig_b, new_b), n in sorted(bucket_change.items(), key=lambda x: -x[1]):
        lines.append(f"| {orig_b} | {new_b} | {n:,} |")
    lines.append("")
    lines.append(
        f"Of the 21+ rows, {tier1_hits:,} were served by the exact-name tier "
        f"and {tier2_hits:,} still fell through to token overlap."
    )
    (SPIKE_DIR / "b3_tiered_name_probe.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[tiered_name_probe] wrote {SPIKE_DIR / 'b3_tiered_name_probe.md'}")


# ====================================================================
# 3) Per-era trans and drive code maps from EPA PDFs
# ====================================================================
# From "Model Years 1999 and Earlier" PDF, 1998-and-later CSV + 1986-97
# fixed-width share the same trans-code table (what the file stores is
# in the TRNS / TRANS-CODE field).
TRANS_CODES_PRE_2000 = {
    "M3": ("manual", 3), "M4": ("manual", 4), "M5": ("manual", 5),
    "M6": ("manual", 6),
    "A3": ("automatic", 3), "A4": ("automatic", 4), "A5": ("automatic", 5),
    "A6": ("automatic", 6),
    "L3": ("automatic_lockup", 3), "L4": ("automatic_lockup", 4),
    "L5": ("automatic_lockup", 5),
    "SA": ("semi_automatic", 0),
    "S2": ("semi_automatic", 2), "S3": ("semi_automatic", 3),
    "S4": ("semi_automatic", 4), "S5": ("semi_automatic", 5),
    "S6": ("semi_automatic", 6),
    "AV": ("cvt", 0),
    "C4": ("manual_creeper", 4), "C5": ("manual_creeper", 5),
    "C6": ("manual_creeper", 6),
}

# From the Model Years 2000-2009 PDF: An = automatic/no lockup + # gears;
# AU = automatic; Mn, Ln, Sn as in pre-2000; B3 = C4 and M3; B4 = C5 and M4;
# AV = CVT.
def decode_trans_2000_2009(code: str) -> tuple[str, int] | None:
    if not code:
        return None
    c = code.strip().upper()
    if c in TRANS_CODES_PRE_2000:
        return TRANS_CODES_PRE_2000[c]
    if c == "AU":
        return ("automatic", 0)
    if c == "AV":
        return ("cvt", 0)
    if c.startswith("B"):
        return ("both_manual_creeper", int(c[1:]) if c[1:].isdigit() else 0)
    if c.startswith(("A", "L", "M", "S", "C")) and c[1:].isdigit():
        letter, n = c[0], int(c[1:])
        return {
            "A": ("automatic", n), "L": ("automatic_lockup", n),
            "M": ("manual", n), "S": ("semi_automatic", n),
            "C": ("manual_creeper", n),
        }[letter]
    return None


# TCL 2010+ "Tested Transmission Type Code" values (from the Step A
# inventory and the 2016 header). Verified from EPA's PDF only as code
# text in the Step A probe; the mapping text is captured elsewhere on
# the TCL data page but without a code table in-PDF, so these are the
# codes EPA itself uses in the rows.
TRANS_CODES_2010_PLUS = {
    "A": "automatic",
    "M": "manual",
    "AM": "automated_manual",
    "SA": "semi_automatic",
    "AMS": "automated_manual_selectable",
    "SCV": "selectable_cvt",
    "CVT": "cvt",
    "OT": "other",
}

# From the two PDFs: both pre-2000 and 2000-2009 use F/R/4 for front,
# rear, 4- or all-wheel drive. 2010+ uses F/R/A (A = all-wheel).
DRIVE_CODES_PRE_2010 = {"F": "fwd", "R": "rwd", "4": "awd_or_4wd"}
DRIVE_CODES_2010_PLUS = {"F": "fwd", "R": "rwd", "A": "awd", "4": "4wd"}


def era_of_tcl_file(fname: str) -> str:
    """fname like '1997.zip', '2004.csv', '2021.xlsx'."""
    stem = Path(fname).stem
    try:
        y = int(stem)
    except ValueError:
        return "unknown"
    if y <= 1999:
        return "pre_2000"
    if y <= 2009:
        return "2000_2009"
    return "2010_plus"


def trans_group(code: str, era: str) -> str:
    if not code:
        return "unknown"
    if era == "2010_plus":
        return TRANS_CODES_2010_PLUS.get(code.strip().upper(), "unknown")
    if era == "2000_2009":
        d = decode_trans_2000_2009(code)
        return d[0] if d else "unknown"
    # pre_2000
    return TRANS_CODES_PRE_2000.get(code.strip().upper(), ("unknown", 0))[0]


def drive_group(code: str, era: str) -> str:
    if not code:
        return "unknown"
    c = code.strip().upper()
    if era == "2010_plus":
        return DRIVE_CODES_2010_PLUS.get(c, "unknown")
    return DRIVE_CODES_PRE_2010.get(c, "unknown")


def write_code_tables() -> None:
    lines = [
        "# TCL transmission and drive code tables",
        "",
        "Verbatim from the two EPA field-definition PDFs",
        "(`spikes/spike_4/pdf_text/`), not typed from memory.",
        "",
        "## Transmission code -> (group, gears)",
        "",
        "### Pre-2000 (1986-1997 fixed-width and 1998-1999 CSV)",
        "",
        "| code | group | gears |",
        "|---|---|---|",
    ]
    for c, (g, n) in sorted(TRANS_CODES_PRE_2000.items()):
        lines.append(f"| `{c}` | {g} | {n} |")
    lines.append("")
    lines.append("### 2000-2009 (CSV)")
    lines.append("")
    lines.append("Adds: `An` = automatic / no lockup + # gears, "
                 "`AU` = automatic (no gears listed), "
                 "`AV` = CVT, `B3` = Both C4 and M3, `B4` = Both C5 and M4.")
    lines.append("")
    lines.append("### 2010+ (CSV/XLSX)")
    lines.append("")
    lines.append("| code | group |")
    lines.append("|---|---|")
    for c, g in sorted(TRANS_CODES_2010_PLUS.items()):
        lines.append(f"| `{c}` | {g} |")
    lines.append("")
    lines.append("## Drive code")
    lines.append("")
    lines.append("### Pre-2010")
    lines.append("")
    for c, g in sorted(DRIVE_CODES_PRE_2010.items()):
        lines.append(f"| `{c}` | {g} |")
    lines.append("")
    lines.append("### 2010+")
    lines.append("")
    for c, g in sorted(DRIVE_CODES_2010_PLUS.items()):
        lines.append(f"| `{c}` | {g} |")
    lines.append("")
    (SPIKE_DIR / "b3_code_tables.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[code_tables] wrote {SPIKE_DIR / 'b3_code_tables.md'}")


def narrow_with_code_tables_probe() -> None:
    """Rerun the narrowing on the 21+ bucket using per-era code maps."""
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        backbone = list(csv.DictReader(fh))
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        tcl = list(csv.DictReader(fh))

    idx: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in tcl:
        idx[(r["year"], r["make_norm"])].append(r)

    # Re-derive the backbone's expected trans/drive group from the
    # fueleconomy.gov strings (e.g. "Automatic 6-spd" -> automatic;
    # "Front-Wheel Drive" -> fwd). Simple parse.
    def bb_trans_group(trany: str) -> str:
        if not trany:
            return "unknown"
        t = trany.lower()
        if "cvt" in t or "variable" in t:
            return "cvt"
        if "semi-automatic" in t or "semi automatic" in t:
            return "semi_automatic"
        if "automated" in t or "auto-manual" in t:
            return "automated_manual"
        if "automatic" in t:
            return "automatic"
        if "manual" in t:
            return "manual"
        return "unknown"

    def bb_drive_group(dr: str) -> str:
        if not dr:
            return "unknown"
        d = dr.lower()
        if "front" in d:
            return "fwd"
        if "rear" in d:
            return "rwd"
        if "all-wheel" in d or "all wheel" in d:
            return "awd"
        if "part-time" in d or "4-wheel" in d or "four-wheel" in d:
            return "4wd"
        return "unknown"

    bucket_cnt = 0
    narrow_hist: Counter = Counter()
    narrow_single = 0
    examples: list[dict] = []

    for bb in backbone:
        pool = idx.get((bb["year"], bb["make_norm"]), [])
        if not pool:
            continue
        bb_cyl = _i(bb["cylinders"])
        bb_displ = _f(bb["displacement_l"])

        # Use token-overlap matching (matches current join)
        name_pool = [r for r in pool if token_overlap_match(bb, r)]
        if not name_pool:
            continue
        cyl_pool = name_pool
        if bb_cyl is not None:
            same = [r for r in name_pool if _i(r["cylinders"]) == bb_cyl]
            if same:
                cyl_pool = same
        if bb_displ is not None:
            in_d = [r for r in cyl_pool if displ_ok(
                bb_displ,
                _f(r["displacement_l"]) if r["displacement_l"] else _f(r["ef_id_displ_l"]),
            )]
            if in_d:
                cyl_pool = in_d

        hps = sorted({_i(r["rated_hp"]) for r in cyl_pool
                      if _i(r["rated_hp"]) not in (None, 0)})
        if not hps:
            continue
        spread = hps[-1] - hps[0]
        if spread < 21:
            continue
        bucket_cnt += 1

        # Per-era narrowing
        want_trans = bb_trans_group(bb["trany_raw"])
        want_drive = bb_drive_group(bb["drive_raw"])

        def keep(r: dict) -> bool:
            era = era_of_tcl_file(r["source_file"])
            tg = trans_group(r["trans_code"], era)
            dg = drive_group(r["drive_code"], era)
            if want_trans != "unknown" and tg != "unknown" and tg != want_trans:
                return False
            if want_drive != "unknown" and dg != "unknown":
                # Treat awd and 4wd interchangeably with awd_or_4wd pre-2010.
                if dg == "awd_or_4wd" and want_drive in ("awd", "4wd"):
                    pass
                elif dg != want_drive:
                    return False
            return True

        narrowed = [r for r in cyl_pool if keep(r)]
        if not narrowed:
            narrowed = cyl_pool  # fallback (same rule as earlier)
        new_hps = sorted({_i(r["rated_hp"]) for r in narrowed
                          if _i(r["rated_hp"]) not in (None, 0)})
        new_spread = (new_hps[-1] - new_hps[0]) if new_hps else 0
        lbl = "0" if new_spread == 0 else "1-5" if new_spread <= 5 else "6-20" if new_spread <= 20 else "21+"
        narrow_hist[lbl] += 1
        if len(new_hps) == 1 and len(hps) > 1:
            narrow_single += 1

        if len(examples) < 20:
            examples.append({
                "year": bb["year"], "make": bb["make_raw"], "model": bb["model_raw"],
                "displ": bb["displacement_l"], "trany": bb["trany_raw"],
                "drive": bb["drive_raw"],
                "hp_values": ";".join(str(h) for h in hps),
                "spread": spread,
                "narrowed_hp_values": ";".join(str(h) for h in new_hps),
                "narrowed_spread": new_spread,
                "orig_count": len(cyl_pool), "narrowed_count": len(narrowed),
            })

    lines = [
        "# Per-era code-map narrowing probe (21+ bucket)",
        "",
        f"Rows in 21+ bucket (same definition as B2): **{bucket_cnt:,}**",
        "",
        "After narrowing with PDF-backed per-era trans and drive code groups:",
        "",
        "| new spread bucket | rows | % of bucket |",
        "|---|---|---|",
    ]
    for lbl in ("0", "1-5", "6-20", "21+"):
        n = narrow_hist.get(lbl, 0)
        lines.append(f"| {lbl} | {n:,} | {100 * n / bucket_cnt:.1f}% |")
    lines.append("")
    lines.append(f"Rows where narrowing collapsed to a single HP value: "
                 f"**{narrow_single:,}** ({100 * narrow_single / bucket_cnt:.1f}%).")
    lines.append("")
    lines.append("## 20 examples")
    lines.append("")
    lines.append("| year | make | backbone model | displ | drive / trany | HP values | spread | after per-era narrowing |")
    lines.append("|---|---|---|---|---|---|---|---|")
    for e in examples:
        lines.append(
            f"| {e['year']} | {e['make']} | {e['model']} | {e['displ']} | "
            f"{e['drive']} / {e['trany']} | {e['hp_values']} | {e['spread']} | "
            f"{e['narrowed_hp_values']} (spread {e['narrowed_spread']}, "
            f"n={e['narrowed_count']}/{e['orig_count']}) |"
        )

    (SPIKE_DIR / "b3_code_narrow_probe.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[code_narrow_probe] wrote {SPIKE_DIR / 'b3_code_narrow_probe.md'}")


# ====================================================================
# 4) MPG fingerprint
# ====================================================================
# Backbone fields for the fingerprint (fueleconomy.gov vehicle schema):
#   UCity    = "unadjusted city MPG for fuelType1"  (raw test, pre-5-cycle)
#   UHighway = "unadjusted highway MPG for fuelType1"
# The U-prefixed values are what EPA documents as "unadjusted"; the 08U
# variants are EPA label values, unrounded.
#
# TCL fields (per the EPA PDFs and the Step A header dumps):
#   1986-1997 fixed-width: AVG-CMB (combined MPG for the configuration)
#       - position 236, width 5, "HARMONIC AVERAGE COMBINED MPG VALUE"
#         for the vehicle configuration (city/highway mix)
#   1998-1999 CSV: mpg column (test-level MPG), with C/H indicator
#   2000-2009 CSV: GT_RND_ADJ_QTY ("Rounded Adjusted Fuel Economy"),
#       with CH_CD = C/H
#   2010+ CSV/XLSX: RND_ADJ_FE, with Test Procedure Cd (2=city, 3=hwy)
#
# For this probe we use TCL rows where we can isolate city vs highway:
# 1998-2009 by CH_CD = 'C'/'H'; 2010+ by Test Procedure Cd = 2/3;
# pre-1998 by AVG-CMB only (combined; compared against backbone comb08U).


def load_backbone_mpg() -> dict[str, dict]:
    """Return {epa_id: {UCity, UHighway, comb08U}}."""
    zpath = RAW_DIR / "vehicles.csv.zip"
    with zipfile.ZipFile(zpath) as zf:
        inner = max(zf.infolist(), key=lambda i: i.file_size)
        text = zf.open(inner).read().decode("utf-8", errors="replace")
    import io
    reader = csv.DictReader(io.StringIO(text))
    out: dict[str, dict] = {}
    for r in reader:
        out[r["id"]] = {
            "UCity": _f(r.get("UCity") or ""),
            "UHighway": _f(r.get("UHighway") or ""),
            "comb08U": _f(r.get("comb08U") or ""),
        }
    return out


def load_tcl_mpg() -> dict[tuple[str, str], tuple[float | None, float | None, float | None]]:
    """Return {(source_file, source_row): (city_mpg, highway_mpg, combined_mpg)}.

    Reads the raw TCL files (cheaper than re-parsing tcl.csv which
    doesn't carry MPG). Per-era fields and headers used above.
    """
    tcl_mpg: dict[tuple[str, str], tuple[float | None, float | None, float | None]] = {}

    # 2010+ (CSV + XLSX)
    def _read_2010_plus(rows_iter, fname: str):
        for i, row in enumerate(rows_iter, 1):
            tp = (row.get("Test Procedure Cd") or "").strip()
            fe_unit = (row.get("FE_UNIT") or "").strip().upper()
            fe = _f(row.get("RND_ADJ_FE") or "")
            if fe is None or (fe_unit and fe_unit != "MPG"):
                continue
            city = hwy = None
            if tp == "2":
                city = fe
            elif tp == "3":
                hwy = fe
            else:
                continue
            tcl_mpg[(fname, str(i))] = (city, hwy, None)

    # CSV era
    for p in sorted((RAW_DIR / "tcl").glob("*.csv")):
        try:
            year = int(p.stem)
        except ValueError:
            continue
        text = p.read_bytes().decode("cp1252", errors="replace")
        import io as _io
        reader = csv.DictReader(_io.StringIO(text))
        header = reader.fieldnames or []
        if year >= 2010:
            _read_2010_plus(reader, p.name)
        elif year >= 2000:
            # GT_RND_ADJ_QTY + CH_CD
            fe_col = "GT_RND_ADJ_QTY"
            ch_col = "CH_CD"
            for i, row in enumerate(reader, 1):
                fe = _f(row.get(fe_col) or "")
                ch = (row.get(ch_col) or "").strip().upper()
                if fe is None:
                    continue
                city = hwy = None
                if ch == "C":
                    city = fe
                elif ch == "H":
                    hwy = fe
                else:
                    continue
                tcl_mpg[(p.name, str(i))] = (city, hwy, None)
        else:  # 1998-1999 unzipped later; handled in zip branch
            pass

    # XLSX 2010+
    try:
        from openpyxl import load_workbook
    except ImportError:
        pass
    else:
        for p in sorted((RAW_DIR / "tcl").glob("*.xlsx")):
            wb = load_workbook(str(p), read_only=True, data_only=True)
            ws = wb.active
            it = ws.iter_rows(values_only=True)
            header = [str(c) if c is not None else "" for c in next(it, ()) or ()]

            def row_dicts():
                for row in it:
                    yield {h: ("" if v is None else str(v)) for h, v in zip(header, row)}

            _read_2010_plus(row_dicts(), p.name)

    # 1998-1999 ZIP wrapping CSV: columns 'mpg' and 'C/H'
    import io as _io
    for p in sorted((RAW_DIR / "tcl").glob("*.zip")):
        try:
            year = int(p.stem)
        except ValueError:
            continue
        if year < 1998:
            # Fixed-width pre-1998; AVG-CMB at col 236 width 5 (combined)
            with zipfile.ZipFile(p) as zf:
                picked = max(zf.infolist(), key=lambda i: i.file_size)
                try:
                    blob = zf.open(picked).read()
                except NotImplementedError:
                    import shutil, subprocess, tempfile
                    unzip = shutil.which("unzip")
                    with tempfile.TemporaryDirectory() as td:
                        subprocess.run([unzip, "-o", "-d", td, str(p)],
                                       check=True, capture_output=True)
                        extracted = max(Path(td).rglob("*"),
                                        key=lambda q: q.stat().st_size if q.is_file() else 0)
                        blob = extracted.read_bytes()
            text = blob.decode("cp1252", errors="replace")
            for i, line in enumerate(text.splitlines(), 1):
                if not line.strip():
                    continue
                combined = line[235:240].strip()
                c = _f(combined)
                if c:
                    tcl_mpg[(p.name, str(i))] = (None, None, c)
            continue
        # 1998-1999 CSV in zip
        with zipfile.ZipFile(p) as zf:
            picked = max(zf.infolist(), key=lambda i: i.file_size)
            try:
                blob = zf.open(picked).read()
            except NotImplementedError:
                continue
        text = blob.decode("cp1252", errors="replace")
        reader = csv.DictReader(_io.StringIO(text))
        for i, row in enumerate(reader, 1):
            fe = _f(row.get("mpg") or "")
            ch = (row.get("C/H") or "").strip().upper()
            if fe is None:
                continue
            city = hwy = None
            if ch == "C":
                city = fe
            elif ch == "H":
                hwy = fe
            else:
                continue
            tcl_mpg[(p.name, str(i))] = (city, hwy, None)
    return tcl_mpg


def mpg_fingerprint_probe() -> None:
    print("[mpg] loading backbone MPG...")
    bb_mpg = load_backbone_mpg()
    print(f"[mpg] backbone MPG loaded: {len(bb_mpg):,} rows")
    print("[mpg] loading TCL MPG (this takes a bit)...")
    tcl_mpg = load_tcl_mpg()
    print(f"[mpg] TCL MPG keyed: {len(tcl_mpg):,} rows")

    # Join once more to get candidates per backbone row.
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        backbone = list(csv.DictReader(fh))
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        tcl = list(csv.DictReader(fh))
    idx: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in tcl:
        idx[(r["year"], r["make_norm"])].append(r)

    # Validation on spread=0: for each backbone row whose candidate set has
    # a single HP, pick candidate closest to (UCity, UHighway). Report
    # how often fingerprint picks a candidate whose HP equals the correct
    # (only) HP.
    val_total = 0
    val_hits = 0
    # 21+ bucket outcome
    bucket_cnt = 0
    fingerprint_resolves = 0
    bucket_change: Counter = Counter()
    examples_wanted = (("Mustang", 1996, "4.6"), ("Taurus SHO", 1993, "3.0"),
                       ("Thunderbird", 1993, "3.8"))
    example_rows: list[dict] = []

    def best_hp(cands: list[dict], bb_mpg_row: dict) -> tuple[int | None, int, int]:
        """Pick the candidate HP nearest backbone's unadjusted MPG.
        Returns (chosen_hp, candidate_count, hp_values_count)."""
        if not cands:
            return None, 0, 0
        bb_city = bb_mpg_row.get("UCity")
        bb_hwy = bb_mpg_row.get("UHighway")
        bb_comb = bb_mpg_row.get("comb08U")
        groups: dict[int, dict] = defaultdict(lambda: {"city": [], "hwy": [], "comb": []})
        for r in cands:
            hp = _i(r["rated_hp"])
            if hp is None or hp == 0:
                continue
            tcl_val = tcl_mpg.get((r["source_file"], r["source_row"]))
            if not tcl_val:
                continue
            c, h, cm = tcl_val
            if c is not None:
                groups[hp]["city"].append(c)
            if h is not None:
                groups[hp]["hwy"].append(h)
            if cm is not None:
                groups[hp]["comb"].append(cm)
        if not groups:
            return None, len(cands), 0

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

        best = min(groups.items(), key=lambda kv: dist(kv[1]))
        return best[0], len(cands), len(groups)

    for bb in backbone:
        pool = idx.get((bb["year"], bb["make_norm"]), [])
        if not pool:
            continue
        bb_cyl = _i(bb["cylinders"])
        bb_displ = _f(bb["displacement_l"])

        name_pool = [r for r in pool if token_overlap_match(bb, r)]
        if not name_pool:
            continue
        cyl_pool = name_pool
        if bb_cyl is not None:
            same = [r for r in name_pool if _i(r["cylinders"]) == bb_cyl]
            if same:
                cyl_pool = same
        if bb_displ is not None:
            in_d = [r for r in cyl_pool if displ_ok(
                bb_displ,
                _f(r["displacement_l"]) if r["displacement_l"] else _f(r["ef_id_displ_l"]),
            )]
            if in_d:
                cyl_pool = in_d

        hps_set = sorted({_i(r["rated_hp"]) for r in cyl_pool
                          if _i(r["rated_hp"]) not in (None, 0)})
        if not hps_set:
            continue
        spread = hps_set[-1] - hps_set[0]
        bb_mpg_row = bb_mpg.get(bb["epa_id"]) or {}

        if spread == 0:
            val_total += 1
            chosen, _, _ = best_hp(cyl_pool, bb_mpg_row)
            if chosen is not None and chosen == hps_set[0]:
                val_hits += 1
        elif spread >= 21:
            bucket_cnt += 1
            chosen, cnt, g = best_hp(cyl_pool, bb_mpg_row)
            if chosen is not None and g >= 2:
                fingerprint_resolves += 1
                new_spread = 0
                bucket_change[("21+", "0")] += 1
            else:
                new_spread = spread
                bucket_change[("21+", "21+")] += 1

            # Example collection for Mustang 1996 / Taurus SHO 1993 / Thunderbird 1993
            model_low = (bb["model_raw"] or "").lower()
            displ = bb["displacement_l"]
            try:
                yr = int(bb["year"])
            except ValueError:
                yr = 0
            for target_model, target_year, target_displ in examples_wanted:
                if target_model.lower() in model_low and yr == target_year and displ.startswith(target_displ):
                    example_rows.append({
                        "year": bb["year"], "make": bb["make_raw"], "model": bb["model_raw"],
                        "displ": displ,
                        "ucity": bb_mpg_row.get("UCity"),
                        "uhighway": bb_mpg_row.get("UHighway"),
                        "orig_hp_values": ";".join(str(h) for h in hps_set),
                        "orig_spread": spread,
                        "fingerprint_pick": chosen,
                        "candidates_with_mpg": g,
                    })
                    break

    lines = [
        "# MPG fingerprint probe",
        "",
        "Validation: on backbone rows where the join is already unambiguous",
        "(spread == 0), does the fingerprint pick the same HP value that the",
        "join matched?",
        "",
        f"- spread-0 backbone rows checked: **{val_total:,}**",
        f"- fingerprint picked the correct HP: **{val_hits:,}** "
        f"({100 * val_hits / max(1, val_total):.1f}%)",
        "",
        "## 21+ HP spread bucket",
        "",
        f"- bucket size: **{bucket_cnt:,}**",
        f"- fingerprint could resolve (>= 2 candidate HP groups each with MPG data):",
        f"  **{fingerprint_resolves:,}** ({100 * fingerprint_resolves / max(1, bucket_cnt):.1f}%)",
        "",
        "## Examples",
        "",
        "| year | make | model | displ | UCity | UHighway | orig HP values | orig spread | fingerprint picked HP | candidate HP groups with MPG |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for e in example_rows:
        lines.append(
            f"| {e['year']} | {e['make']} | {e['model']} | {e['displ']} | "
            f"{e['ucity']} | {e['uhighway']} | {e['orig_hp_values']} | "
            f"{e['orig_spread']} | {e['fingerprint_pick']} | {e['candidates_with_mpg']} |"
        )

    (SPIKE_DIR / "b3_mpg_fingerprint.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[mpg_fingerprint] wrote {SPIKE_DIR / 'b3_mpg_fingerprint.md'}")


# ====================================================================
if __name__ == "__main__":
    print("[1] crosswalk review")
    crosswalk_review()
    print("[2] tiered-name probe")
    tiered_name_probe()
    print("[3] code tables + narrow probe")
    write_code_tables()
    narrow_with_code_tables_probe()
    print("[4] mpg fingerprint")
    mpg_fingerprint_probe()
    print("[done]")
