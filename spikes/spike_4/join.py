"""Spike 4, Step B: join TCL to backbone and produce the committed
and gitignored output tables.

For each backbone row, find TCL rows at the same year that look like
they describe the same engine configuration, then measure:
  - how many TCL rows matched
  - how many distinct rated_hp values the matches carry (1 = clean,
    2+ = ambiguous); the spread (max - min)
  - what carline strings the TCL rows used
  - whether the displacement soft-filter dropped out

Rules (approved):
  - Year must be equal.
  - Make: make_norm equal (no alias dictionary - mismatches are a finding).
  - Model: token-set overlap with first-token match OR backbone.base_model
    equal to tcl.model_norm.
  - Cylinders: if both have it, must be equal (small gap: off by 1 is a
    note); if one or both missing, cylinders drop out.
  - Displacement soft filter (+/- 0.2 L): if backbone has a displacement
    and so does the TCL candidate (via cid or 2010+ explicit column),
    apply the filter. If applying it leaves zero candidates, fall back
    to the unfiltered pool and set match_notes += 'displ_filter_dropped'.

Reports:
  outputs/spike-4/hp_join.csv            per backbone row (gitignored)
  outputs/spike-4/unmatched_tcl.csv      TCL w/ hp that matched nothing
  outputs/spike-4/grain_counts.csv       committed
  outputs/spike-4/generation_breaks.csv  gitignored
  outputs/spike-4/name_relations.md      committed
  spikes/spike_4/unmatched_rate_by_make.md (committed; numbers only)
  spikes/spike_4/ef_id_parse_report.md     (committed)
"""
from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "spike-4"
SPIKE_DIR = ROOT / "spikes" / "spike_4"

# --------------------------------------------------------------------
# Make crosswalk (applied, rule: exact-name evidence >= 3)
# Loaded on demand from spikes/spike_4/make_crosswalk_exact.csv.
# --------------------------------------------------------------------
CROSSWALK_THRESHOLD = 3


def _load_crosswalk() -> dict[str, set[str]]:
    """{ tcl_make_norm -> set of backbone_make_norm it may match }.
    Only pairs with exact-name evidence >= CROSSWALK_THRESHOLD. The
    self-match is always included so TCL make equals backbone make
    keeps working.
    """
    path = SPIKE_DIR / "make_crosswalk_exact.csv"
    out: dict[str, set[str]] = defaultdict(set)
    if not path.exists():
        return out
    with path.open(encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            try:
                ev = int(r["exact_evidence_score"])
            except ValueError:
                continue
            if ev < CROSSWALK_THRESHOLD and r.get("self_match") != "yes":
                continue
            out[r["tcl_make_norm"]].add(r["candidate_backbone_make_norm"])
    return out


_CROSSWALK_CACHE: dict[str, set[str]] | None = None


def crosswalk() -> dict[str, set[str]]:
    global _CROSSWALK_CACHE
    if _CROSSWALK_CACHE is None:
        _CROSSWALK_CACHE = _load_crosswalk()
    return _CROSSWALK_CACHE


def _backbone_makes_for_tcl(tcl_make_norm: str) -> set[str]:
    cw = crosswalk()
    bbs = cw.get(tcl_make_norm, set())
    return bbs | {tcl_make_norm}  # self-match is always allowed

# Stoplist of generic model tokens that should not drive a match on their own.
# Matches the client-side isDistinctiveTrim stoplist in spirit.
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

HP_SPREAD_BUCKETS = [(0, 0, "0"), (1, 5, "1-5"), (6, 20, "6-20"), (21, 10_000, "21+")]


def hp_bucket(spread: int) -> str:
    for lo, hi, label in HP_SPREAD_BUCKETS:
        if lo <= spread <= hi:
            return label
    return "?"


# --------------------------------------------------------------------
# Load the normalized CSVs into memory. Backbone 50k rows + TCL 127k
# rows are small enough to hold as dicts.
# --------------------------------------------------------------------
def load_backbone() -> list[dict]:
    with (OUT_DIR / "backbone.csv").open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def load_tcl() -> list[dict]:
    with (OUT_DIR / "tcl.csv").open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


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


def model_tokens(s: str) -> set[str]:
    return {t for t in s.split() if t}


def distinctive_tokens(tokens: set[str]) -> set[str]:
    return {t for t in tokens if t not in STOPLIST}


def _is_strong_token(t: str) -> bool:
    """Fix 3: a shared token can carry a token-tier match only when it
    is distinctive. 'GR', 'SS', 'RS' and other 2-letter trim prefixes
    do not qualify. Rules: not in STOPLIST, AND (contains a digit) OR
    (3+ letters)."""
    if not t or t in STOPLIST:
        return False
    if any(c.isdigit() for c in t):
        return True
    return len(t) >= 3


def model_match(bb_tokens: set[str], tcl_tokens: set[str],
                bb_base: str, tcl_model_norm: str) -> bool:
    if not bb_tokens or not tcl_tokens:
        return False
    # Token overlap: require at least one STRONG shared token
    # (non-generic, 3+ letters or digit-bearing). This rejects
    # matches like 'GR Supra' -> 'GR Corolla' on the bare 'GR'.
    shared = bb_tokens & tcl_tokens
    strong_shared = {t for t in shared if _is_strong_token(t)}
    if strong_shared:
        return True
    # Or basemodel equality to the full normalized TCL name.
    if bb_base and bb_base.upper().strip() == tcl_model_norm:
        return True
    # Or either side is a subset of the other, provided at least one
    # of its tokens is strong (prevents 'GT' <= 'GT S' type matches).
    if bb_tokens.issubset(tcl_tokens) and any(_is_strong_token(t) for t in bb_tokens):
        return True
    if tcl_tokens.issubset(bb_tokens) and any(_is_strong_token(t) for t in tcl_tokens):
        return True
    return False


def exact_model_match(bb_model_norm: str, bb_base: str, tcl_model_norm: str) -> bool:
    """Tier 1: strict normalized equality on model name OR basemodel.
    Also accepts equality on the separator-stripped canonical form so
    'Golf-R' <-> 'Golf R' and 'F-150' <-> 'F150' collapse together
    (Fix 1 side-effect cleanup)."""
    if not tcl_model_norm:
        return False
    if bb_model_norm and bb_model_norm == tcl_model_norm:
        return True
    bb_base_u = bb_base.upper().strip() if bb_base else ""
    if bb_base_u and bb_base_u == tcl_model_norm:
        return True
    # Separator-stripped canonical equality (letters and digits only).
    tcl_canon = tcl_model_norm.replace(" ", "")
    if bb_model_norm and bb_model_norm.replace(" ", "") == tcl_canon:
        return True
    if bb_base_u and bb_base_u.replace(" ", "") == tcl_canon:
        return True
    return False


# Per-era transmission and drive code groupings, transcribed from the
# EPA field-definition PDFs (spikes/spike_4/pdf_text/).
_TRANS_PRE_2000 = {
    "M3": "manual", "M4": "manual", "M5": "manual", "M6": "manual",
    "A3": "automatic", "A4": "automatic", "A5": "automatic", "A6": "automatic",
    "L3": "automatic", "L4": "automatic", "L5": "automatic",
    "SA": "semi_automatic",
    "S2": "semi_automatic", "S3": "semi_automatic", "S4": "semi_automatic",
    "S5": "semi_automatic", "S6": "semi_automatic",
    "AV": "cvt",
    "C4": "manual", "C5": "manual", "C6": "manual",
}
_TRANS_2010_PLUS = {
    "A": "automatic", "M": "manual", "AM": "automated_manual",
    "SA": "semi_automatic", "AMS": "automated_manual", "SCV": "cvt",
    "CVT": "cvt", "OT": "other",
}
_DRIVE_PRE_2010 = {"F": "fwd", "R": "rwd", "4": "awd_or_4wd"}
_DRIVE_2010_PLUS = {"F": "fwd", "R": "rwd", "A": "awd", "4": "4wd"}


def _era_of(source_file: str) -> str:
    stem = source_file.rsplit(".", 1)[0]
    try:
        y = int(stem)
    except ValueError:
        return "unknown"
    if y <= 1999:
        return "pre_2000"
    if y <= 2009:
        return "2000_2009"
    return "2010_plus"


def tcl_trans_group(code: str, era: str) -> str:
    if not code:
        return "unknown"
    c = code.strip().upper()
    if era == "2010_plus":
        return _TRANS_2010_PLUS.get(c, "unknown")
    # pre_2000 and 2000_2009 share codes; 2000_2009 adds An/AU/B3/B4
    if c in _TRANS_PRE_2000:
        return _TRANS_PRE_2000[c]
    if c == "AU":
        return "automatic"
    if c.startswith("B"):  # B3 = Both C4 and M3 (manual)
        return "manual"
    if len(c) >= 2 and c[1:].isdigit() and c[0] in "AMLSC":
        return {"A": "automatic", "M": "manual", "L": "automatic",
                "S": "semi_automatic", "C": "manual"}[c[0]]
    return "unknown"


def tcl_drive_group(code: str, era: str) -> str:
    if not code:
        return "unknown"
    c = code.strip().upper()
    if era == "2010_plus":
        return _DRIVE_2010_PLUS.get(c, "unknown")
    return _DRIVE_PRE_2010.get(c, "unknown")


def bb_trans_group(trany: str) -> str:
    """Parse backbone fueleconomy.gov 'trany' into our group label."""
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


# --------------------------------------------------------------------
# Index TCL by (year, backbone_make_norm). A single TCL row is indexed
# under every backbone-make the crosswalk maps its TCL make to; a TCL
# row with no crosswalk entry is indexed under its own make only.
# --------------------------------------------------------------------
def index_tcl(tcl_rows: list[dict]) -> dict[tuple[str, str], list[dict]]:
    idx: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in tcl_rows:
        for bb_make in _backbone_makes_for_tcl(r["make_norm"]):
            idx[(r["year"], bb_make)].append(r)
    return idx


# --------------------------------------------------------------------
# Join for a single backbone row.
# --------------------------------------------------------------------
def find_candidates(bb: dict, idx: dict) -> tuple[list[dict], list[str]]:
    notes: list[str] = []
    tcl_pool = idx.get((bb["year"], bb["make_norm"]), [])
    if not tcl_pool:
        return [], ["no_tcl_for_year_make"]
    bb_tokens = model_tokens(bb["model_norm"])
    bb_cyl = _i(bb["cylinders"])
    bb_displ = _f(bb["displacement_l"])

    # Step 1a: exact-name tier.
    exact = [r for r in tcl_pool
             if exact_model_match(bb["model_norm"], bb["base_model"],
                                  r["model_norm"])]
    if exact:
        name_pool = exact
        notes.append("name_tier_exact")
    else:
        # Step 1b: token-overlap fallback.
        name_pool = [r for r in tcl_pool
                     if model_match(bb_tokens, model_tokens(r["model_norm"]),
                                    bb["base_model"], r["model_norm"])]
        if not name_pool:
            return [], ["no_name_match"]
        notes.append("name_tier_token")

    # Step 2: cylinder filter (no fallback).
    # Fix 2: when every candidate's cylinders disagree with the backbone's,
    # return no_engine_match. TCL rows that have no cylinders field (pre-2000
    # fixed-width) are allowed through alongside a positive match.
    cyl_pool = name_pool
    if bb_cyl is not None:
        same_cyl = [r for r in name_pool if _i(r["cylinders"]) == bb_cyl]
        no_cyl = [r for r in name_pool if _i(r["cylinders"]) is None]
        if same_cyl or no_cyl:
            cyl_pool = same_cyl + no_cyl
            if no_cyl and not same_cyl:
                notes.append("tcl_cyl_missing_only")
        else:
            notes.append("cyl_mismatch_all")
            return [], notes + ["no_engine_match"]

    # Step 3: displacement filter (no fallback).
    # From 2010 on: ±0.2 L on displacement_l (TCL has it explicit).
    # Pre-2010: hybrid rule. Accept a candidate when EITHER
    #   |diff_L|   <= 0.15 L  (same engine, marketing-rounding differs)
    #   |diff_cid| <= 3        (cubic-inch match)
    # This refuses the 6.0 vs 6.2 GM V8 collision (14 cid apart) while
    # still accepting Ford's 302 = 5.0 L marketing vs TCL 4.9 L rounding.
    L_TO_CID = 61.0237
    if bb_displ is not None:
        try:
            yr = int(bb["year"])
        except ValueError:
            yr = 0
        bb_cid = bb_displ * L_TO_CID
        in_displ: list[dict] = []
        for r in cyl_pool:
            td_L = _f(r["displacement_l"])
            if td_L is None:
                td_L = _f(r["ef_id_displ_l"])
            if td_L is None:
                continue
            if yr >= 2010:
                if abs(td_L - bb_displ) <= 0.2:
                    in_displ.append(r)
            else:
                td_cid = _i(r["displacement_cid"])
                if td_cid is None:
                    td_cid = int(round(td_L * L_TO_CID))
                if abs(td_L - bb_displ) <= 0.15 or abs(td_cid - bb_cid) <= 3:
                    in_displ.append(r)
        if in_displ:
            cyl_pool = in_displ
            notes.append("displ_matched")
        else:
            notes.append("displ_filter_dropped")
            return [], notes + ["no_engine_match"]

    # Step 4: per-era trans + drive narrowing (PDF-backed).
    want_t = bb_trans_group(bb["trany_raw"])
    want_d = bb_drive_group(bb["drive_raw"])

    def _keep(r: dict) -> bool:
        era = _era_of(r["source_file"])
        tg = tcl_trans_group(r["trans_code"], era)
        dg = tcl_drive_group(r["drive_code"], era)
        if want_t != "unknown" and tg != "unknown" and tg != want_t:
            return False
        if want_d != "unknown" and dg != "unknown":
            if dg == "awd_or_4wd" and want_d in ("awd", "4wd"):
                pass
            elif dg != want_d:
                return False
        return True

    narrowed = [r for r in cyl_pool if _keep(r)]
    if narrowed:
        cyl_pool = narrowed
        notes.append("trans_drive_narrowed")
    else:
        notes.append("trans_drive_narrow_dropped")
    return cyl_pool, notes


def summarize_candidates(cands: list[dict]) -> dict:
    hps: list[int] = []
    etws: list[int] = []
    for r in cands:
        hp = _i(r["rated_hp"])
        if hp is not None and hp > 0:
            hps.append(hp)
        etw = _i(r["etw_lbs"])
        if etw is not None and etw > 0:
            etws.append(etw)
    distinct_hp = sorted(set(hps))
    distinct_etw = sorted(set(etws))
    hp_spread = (max(hps) - min(hps)) if hps else 0
    carlines = sorted({(r["model_raw"] or r["model_norm"]).strip()
                       for r in cands if r.get("model_raw") or r.get("model_norm")})
    return {
        "match_count": len(cands),
        "hp_values": ";".join(str(h) for h in distinct_hp),
        "distinct_hp_count": len(distinct_hp),
        "hp_spread": hp_spread,
        "etw_values": ";".join(str(w) for w in distinct_etw),
        "distinct_etw_count": len(distinct_etw),
        "tcl_carlines": ";".join(carlines[:10]),  # cap so cell stays small
    }


# --------------------------------------------------------------------
# Main join pass
# --------------------------------------------------------------------
HP_JOIN_FIELDS = [
    "year", "make_raw", "model_raw", "base_model",
    "make_norm", "model_norm",
    "displacement_l", "cylinders", "drive_raw", "trany_raw",
    "match_status", "match_count",
    "distinct_hp_count", "hp_spread", "hp_values",
    "distinct_etw_count", "etw_values",
    "fp_hp", "fp_confidence",
    "tcl_carlines", "match_notes",
]


# --------------------------------------------------------------------
# MPG fingerprint (stored but never the matched rating).
# --------------------------------------------------------------------
_BB_MPG_CACHE: dict[str, dict] | None = None
_TCL_MPG_CACHE: dict[tuple[str, str], tuple[float | None, float | None, float | None]] | None = None


def _bb_mpg() -> dict[str, dict]:
    global _BB_MPG_CACHE
    if _BB_MPG_CACHE is not None:
        return _BB_MPG_CACHE
    import io, zipfile
    zpath = ROOT / "data" / "raw" / "epa" / "vehicles.csv.zip"
    with zipfile.ZipFile(zpath) as zf:
        inner = max(zf.infolist(), key=lambda i: i.file_size)
        text = zf.open(inner).read().decode("utf-8", errors="replace")
    out: dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(text)):
        out[row["id"]] = {
            "UCity": _f(row.get("UCity") or ""),
            "UHighway": _f(row.get("UHighway") or ""),
            "comb08U": _f(row.get("comb08U") or ""),
        }
    _BB_MPG_CACHE = out
    return out


def _tcl_mpg() -> dict:
    global _TCL_MPG_CACHE
    if _TCL_MPG_CACHE is not None:
        return _TCL_MPG_CACHE
    from .b3_report import load_tcl_mpg
    _TCL_MPG_CACHE = load_tcl_mpg()
    return _TCL_MPG_CACHE


def fingerprint_pick(bb_epa_id: str, cands: list[dict]) -> tuple[int | None, str]:
    """Return (fp_hp, fp_confidence). Confidence is always 'low' per
    the B4 decoy and coverage findings; 'none' if no MPG signal exists."""
    bb_row = _bb_mpg().get(bb_epa_id) or {}
    if (bb_row.get("UCity") is None and bb_row.get("UHighway") is None
            and bb_row.get("comb08U") is None):
        return None, "none"
    tcl_mpg = _tcl_mpg()
    groups: dict[int, dict] = defaultdict(lambda: {"city": [], "hwy": [], "comb": []})
    for r in cands:
        hp = _i(r["rated_hp"])
        if hp is None or hp == 0:
            continue
        val = tcl_mpg.get((r["source_file"], r["source_row"]))
        if not val:
            continue
        c, h, cm = val
        if c is not None:
            groups[hp]["city"].append(c)
        if h is not None:
            groups[hp]["hwy"].append(h)
        if cm is not None:
            groups[hp]["comb"].append(cm)
    if not groups:
        return None, "none"

    bb_city = bb_row.get("UCity")
    bb_hwy = bb_row.get("UHighway")
    bb_comb = bb_row.get("comb08U")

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

    return min(groups.items(), key=lambda kv: dist(kv[1]))[0], "low"


def run_join(backbone: list[dict], tcl: list[dict]) -> dict:
    idx = index_tcl(tcl)
    hp_path = OUT_DIR / "hp_join.csv"
    totals = {
        "backbone_rows": len(backbone),
        "matched": 0,
        "matched_no_hp": 0,
        "no_name_match": 0,
        "no_engine_match": 0,
        "no_tcl_year_make": 0,
    }
    spread_hist: Counter = Counter()
    distinct_hp_hist: Counter = Counter()
    matched_tcl_keys: set[tuple[str, int]] = set()
    unmatched_rate_by_make: dict[str, dict] = defaultdict(
        lambda: {"total": 0, "matched": 0, "no_name_match": 0}
    )

    with hp_path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=HP_JOIN_FIELDS)
        w.writeheader()
        for bb in backbone:
            cands, notes = find_candidates(bb, idx)
            make_n = bb["make_norm"]
            unmatched_rate_by_make[make_n]["total"] += 1
            if not cands:
                if "no_tcl_for_year_make" in notes:
                    status = "no_tcl_year_make"
                elif "no_engine_match" in notes:
                    status = "no_engine_match"
                else:
                    status = "no_name_match"
                totals[status] = totals.get(status, 0) + 1
                if status == "no_name_match":
                    unmatched_rate_by_make[make_n]["no_name_match"] += 1
                w.writerow({
                    "year": bb["year"], "make_raw": bb["make_raw"], "model_raw": bb["model_raw"],
                    "base_model": bb["base_model"],
                    "make_norm": bb["make_norm"], "model_norm": bb["model_norm"],
                    "displacement_l": bb["displacement_l"], "cylinders": bb["cylinders"],
                    "drive_raw": bb["drive_raw"], "trany_raw": bb["trany_raw"],
                    "match_status": status, "match_count": 0,
                    "distinct_hp_count": 0, "hp_spread": 0, "hp_values": "",
                    "distinct_etw_count": 0, "etw_values": "",
                    "fp_hp": "", "fp_confidence": "none",
                    "tcl_carlines": "", "match_notes": "|".join(notes),
                })
                continue
            s = summarize_candidates(cands)
            if s["distinct_hp_count"] == 0:
                status = "matched_no_hp"
                totals["matched_no_hp"] += 1
            else:
                status = "matched"
                totals["matched"] += 1
                spread_hist[hp_bucket(s["hp_spread"])] += 1
                distinct_hp_hist[s["distinct_hp_count"]] += 1
                unmatched_rate_by_make[make_n]["matched"] += 1
            for r in cands:
                matched_tcl_keys.add((r["source_file"], int(r["source_row"])))
            fp_hp, fp_conf = fingerprint_pick(bb["epa_id"], cands)
            w.writerow({
                "year": bb["year"], "make_raw": bb["make_raw"], "model_raw": bb["model_raw"],
                "base_model": bb["base_model"],
                "make_norm": bb["make_norm"], "model_norm": bb["model_norm"],
                "displacement_l": bb["displacement_l"], "cylinders": bb["cylinders"],
                "drive_raw": bb["drive_raw"], "trany_raw": bb["trany_raw"],
                "match_status": status, "match_count": s["match_count"],
                "distinct_hp_count": s["distinct_hp_count"],
                "hp_spread": s["hp_spread"], "hp_values": s["hp_values"],
                "distinct_etw_count": s["distinct_etw_count"], "etw_values": s["etw_values"],
                "fp_hp": fp_hp if fp_hp is not None else "",
                "fp_confidence": fp_conf,
                "tcl_carlines": s["tcl_carlines"], "match_notes": "|".join(notes),
            })
    totals["hp_spread_hist"] = dict(spread_hist)
    totals["distinct_hp_hist"] = dict(distinct_hp_hist)
    return {
        "totals": totals,
        "matched_tcl_keys": matched_tcl_keys,
        "unmatched_rate_by_make": dict(unmatched_rate_by_make),
    }


# --------------------------------------------------------------------
# Reverse: TCL rows with HP that matched no backbone row
# --------------------------------------------------------------------
def write_unmatched_tcl(tcl: list[dict], matched_keys: set) -> dict:
    path = OUT_DIR / "unmatched_tcl.csv"
    totals_by_year: Counter = Counter()
    totals_by_make: Counter = Counter()
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=[
            "year", "make_raw", "make_norm", "model_raw", "model_norm",
            "cylinders", "displacement_l", "rated_hp",
            "trans_code", "drive_code", "source_file",
        ])
        w.writeheader()
        for r in tcl:
            if (r["source_file"], int(r["source_row"])) in matched_keys:
                continue
            hp = _i(r["rated_hp"])
            if hp is None or hp <= 0:
                continue
            w.writerow({
                "year": r["year"], "make_raw": r["make_raw"],
                "make_norm": r["make_norm"], "model_raw": r["model_raw"],
                "model_norm": r["model_norm"],
                "cylinders": r["cylinders"], "displacement_l": r["displacement_l"],
                "rated_hp": r["rated_hp"], "trans_code": r["trans_code"],
                "drive_code": r["drive_code"], "source_file": r["source_file"],
            })
            totals_by_year[r["year"]] += 1
            totals_by_make[r["make_norm"]] += 1
    return {"path": path, "by_year": dict(totals_by_year), "by_make": dict(totals_by_make)}


# --------------------------------------------------------------------
# Grain counts + generation-break signal
# --------------------------------------------------------------------
def write_grain_counts(backbone: list[dict], totals: dict,
                       unmatched_by_year: dict) -> None:
    year_level: set = set()
    gen_merged: set = set()
    distinct_eng: set = set()
    by_year: dict = defaultdict(lambda: {"rows": 0, "year_level": set(),
                                         "gen_merged": set(), "distinct_eng": set()})
    for r in backbone:
        key_year = (r["year"], r["make_norm"], r["model_norm"],
                    r["displacement_l"], r["cylinders"],
                    r["trany_raw"], r["drive_raw"])
        key_gen = (r["make_norm"], r["model_norm"], r["displacement_l"],
                   r["cylinders"], r["trany_raw"], r["drive_raw"])
        key_eng = (r["make_norm"], r["displacement_l"], r["cylinders"],
                   r["s_charger"] if "s_charger" in r else "",
                   r["t_charger"] if "t_charger" in r else "")
        year_level.add(key_year)
        gen_merged.add(key_gen)
        distinct_eng.add(key_eng)
        yr = r["year"]
        by_year[yr]["rows"] += 1
        by_year[yr]["year_level"].add(key_year)
        by_year[yr]["gen_merged"].add(key_gen)
        by_year[yr]["distinct_eng"].add(key_eng)

    path = OUT_DIR / "grain_counts.csv"
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["metric", "count"])
        w.writerow(["backbone_total_rows", len(backbone)])
        w.writerow(["grain.year_level_distinct", len(year_level)])
        w.writerow(["grain.generation_merged_distinct", len(gen_merged)])
        w.writerow(["grain.distinct_engines", len(distinct_eng)])
        w.writerow(["join.matched_backbone_rows", totals["matched"]])
        w.writerow(["join.matched_no_hp_backbone_rows", totals["matched_no_hp"]])
        w.writerow(["join.no_name_match_backbone_rows", totals.get("no_name_match", 0)])
        w.writerow(["join.no_tcl_year_make_backbone_rows", totals.get("no_tcl_year_make", 0)])
        for bucket_lo, bucket_hi, label in HP_SPREAD_BUCKETS:
            w.writerow([f"hp_spread_bucket.{label}", totals["hp_spread_hist"].get(label, 0)])
        for n, c in sorted(totals["distinct_hp_hist"].items()):
            w.writerow([f"distinct_hp_count.{n}", c])
        w.writerow([])
        w.writerow(["year", "backbone_rows", "year_level_distinct",
                    "gen_merged_distinct", "distinct_engines", "unmatched_tcl_with_hp"])
        for yr in sorted(by_year):
            d = by_year[yr]
            w.writerow([yr, d["rows"], len(d["year_level"]),
                        len(d["gen_merged"]), len(d["distinct_eng"]),
                        unmatched_by_year.get(yr, 0)])
    print(f"[grain_counts] wrote {path}")


def write_generation_breaks(backbone: list[dict]) -> None:
    by_mm: dict = defaultdict(lambda: defaultdict(set))
    for r in backbone:
        if not r["year"] or not r["model_norm"]:
            continue
        try:
            yr = int(r["year"])
        except ValueError:
            continue
        key = (r["make_norm"], r["model_norm"])
        signature = (r["displacement_l"], r["cylinders"])
        by_mm[key][yr].add(signature)
    path = OUT_DIR / "generation_breaks.csv"
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["make_norm", "model_norm", "year", "break_vs_prev_year",
                    "added", "removed", "engines_this_year"])
        for key in sorted(by_mm):
            years = sorted(by_mm[key])
            prev: set = set()
            for yr in years:
                cur = by_mm[key][yr]
                added = cur - prev
                removed = prev - cur
                is_break = bool(prev) and (added or removed)
                w.writerow([key[0], key[1], yr,
                            "yes" if is_break else "",
                            ";".join(f"{d}L/{c}" for d, c in sorted(added)),
                            ";".join(f"{d}L/{c}" for d, c in sorted(removed)),
                            ";".join(f"{d}L/{c}" for d, c in sorted(cur))])
                prev = cur
    print(f"[generation_breaks] wrote {path}")


# --------------------------------------------------------------------
# name_relations.md: top 100 (make, model) by row count + every make
# touching the test families and breadth cars in the spec
# --------------------------------------------------------------------
TEST_MAKES = [
    "BMW", "VOLKSWAGEN", "FORD", "HONDA", "SUBARU", "CHEVROLET",
    "PORSCHE", "PONTIAC", "MERCEDES-BENZ", "MAZDA", "LEXUS", "TOYOTA",
    "NISSAN", "DODGE", "JEEP", "VOLVO", "FIAT", "AUDI", "GENESIS",
    "LOTUS", "FERRARI", "TESLA",
]


def write_name_relations(backbone: list[dict], tcl: list[dict]) -> None:
    # Index TCL carlines by (year, make_norm); we care about make-level union
    # of TCL carlines matched to each backbone (make, model).
    tcl_by_ym: dict = defaultdict(set)
    for r in tcl:
        tcl_by_ym[(r["year"], r["make_norm"])].add(r["model_raw"] or r["model_norm"])

    bb_counts: Counter = Counter()
    bb_models_by_make: dict = defaultdict(set)
    bb_year_counts: dict = defaultdict(Counter)  # (make, model) -> {year: n}
    for r in backbone:
        key = (r["make_norm"], r["model_norm"])
        bb_counts[key] += 1
        bb_models_by_make[r["make_norm"]].add(r["model_norm"])
        bb_year_counts[key][r["year"]] += 1

    def tcl_carlines_for(make_n: str, model_n: str, bb_base: str) -> list[str]:
        out: set[str] = set()
        bb_tokens = model_tokens(model_n)
        for (yr, make_key), carlines in tcl_by_ym.items():
            if make_key != make_n:
                continue
            for cl in carlines:
                tcl_norm = re.sub(r"[^A-Z0-9 ]", " ", cl.upper())
                tcl_norm = re.sub(r"\s+", " ", tcl_norm).strip()
                if model_match(bb_tokens, model_tokens(tcl_norm), bb_base, tcl_norm):
                    out.add(cl)
        return sorted(out)[:10]

    lines: list[str] = []
    lines.append("# Backbone <-> TCL name relations")
    lines.append("")
    lines.append("Measured, not stipulated. Backbone names on the left, TCL carlines ")
    lines.append("that matched them on the right.")
    lines.append("")
    lines.append("## Top 100 (make, model) pairs by backbone row count")
    lines.append("")
    lines.append("| rank | make_norm | model_norm | backbone rows | TCL carlines matched |")
    lines.append("|---|---|---|---|---|")
    for i, (key, cnt) in enumerate(bb_counts.most_common(100), 1):
        # find a base_model for this make/model
        bb_base = ""  # not tracked here; best-effort empty
        carlines = tcl_carlines_for(key[0], key[1], bb_base)
        lines.append(f"| {i} | {key[0]} | {key[1]} | {cnt} | {', '.join(carlines) or '_none_'} |")

    lines.append("")
    lines.append("## Test-family and breadth makes")
    lines.append("")
    lines.append("Every (make, model) pair in the backbone for makes in the spec's test families and breadth cases.")
    lines.append("")
    for mk in TEST_MAKES:
        lines.append(f"### {mk}")
        lines.append("")
        pairs = sorted(bb_models_by_make.get(mk, set()))
        if not pairs:
            lines.append("_no backbone rows for this make_")
            lines.append("")
            continue
        lines.append("| model_norm | backbone rows | TCL carlines matched |")
        lines.append("|---|---|---|")
        for m in pairs:
            cnt = bb_counts[(mk, m)]
            carlines = tcl_carlines_for(mk, m, "")
            lines.append(f"| {m} | {cnt} | {', '.join(carlines) or '_none_'} |")
        lines.append("")

    (OUT_DIR / "name_relations.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[name_relations] wrote {OUT_DIR / 'name_relations.md'}")


# --------------------------------------------------------------------
# Unmatched rate per make (committed; numbers only)
# --------------------------------------------------------------------
def write_unmatched_rate(rates: dict) -> None:
    path = SPIKE_DIR / "unmatched_rate_by_make.md"
    lines = [
        "# Backbone rows per make: match rate",
        "",
        "Measured against TCL after Step B's join. Numbers only.",
        "",
        "| make_norm | backbone rows | matched | no_name_match | matched % | no_name_match % |",
        "|---|---|---|---|---|---|",
    ]
    for mk in sorted(rates, key=lambda m: -rates[m]["total"]):
        d = rates[mk]
        t = d["total"]
        if t == 0:
            continue
        matched_pct = f"{100 * d['matched'] / t:.1f}"
        no_name_pct = f"{100 * d['no_name_match'] / t:.1f}"
        lines.append(f"| {mk} | {t} | {d['matched']} | {d['no_name_match']} | {matched_pct} | {no_name_pct} |")
    path.write_text("\n".join(lines), encoding="utf-8")
    print(f"[unmatched_rate_by_make] wrote {path}")


# --------------------------------------------------------------------
# EF_ID parse report (per Step B addition point 3)
# --------------------------------------------------------------------
def write_ef_id_report(backbone: list[dict], tcl: list[dict]) -> None:
    # Build backbone displacement set per (year, make, model)
    bb_displ: dict = defaultdict(set)
    for r in backbone:
        if r["displacement_l"]:
            try:
                bb_displ[(r["year"], r["make_norm"], r["model_norm"])].add(
                    round(float(r["displacement_l"]), 1)
                )
            except ValueError:
                pass

    lines = [
        "# EF_ID parse-rate check (1998-2009)",
        "",
        "For each year, how often EF_ID at TCL characters 5-8 parses to NN.N,",
        "and - of the parsed values - how often that displacement is in the",
        "backbone's displacement set for the same (year, make, model_norm).",
        "",
        "| year | TCL rows | EF_ID present | parsed NN.N | parse rate | parsed-in-backbone-set | backbone-match rate |",
        "|---|---|---|---|---|---|---|",
    ]
    examples_by_year: dict = defaultdict(list)
    counts: dict = defaultdict(lambda: {
        "total": 0, "ef_present": 0, "parsed": 0, "backbone_match": 0,
        "parsed_without_bb_match": 0,
    })
    for r in tcl:
        try:
            yr_int = int(r["year"])
        except ValueError:
            continue
        if not 1998 <= yr_int <= 2009:
            continue
        c = counts[yr_int]
        c["total"] += 1
        if r["ef_id"]:
            c["ef_present"] += 1
        if r["ef_id_displ_l"]:
            c["parsed"] += 1
            try:
                ef_d = round(float(r["ef_id_displ_l"]), 1)
            except ValueError:
                continue
            key = (r["year"], r["make_norm"], r["model_norm"])
            if ef_d in bb_displ.get(key, set()):
                c["backbone_match"] += 1
            else:
                c["parsed_without_bb_match"] += 1
                if len(examples_by_year[yr_int]) < 4:
                    examples_by_year[yr_int].append(
                        f"`{r['ef_id']}` -> {ef_d}L vs backbone set for "
                        f"({r['year']}, {r['make_raw']}, {r['model_raw']}): "
                        f"{sorted(bb_displ.get(key, set())) or '[none]'}"
                    )
    for yr in sorted(counts):
        c = counts[yr]
        parse_pct = f"{100 * c['parsed'] / c['total']:.1f}" if c["total"] else "-"
        match_pct = f"{100 * c['backbone_match'] / c['parsed']:.1f}" if c["parsed"] else "-"
        lines.append(f"| {yr} | {c['total']} | {c['ef_present']} | {c['parsed']} | "
                     f"{parse_pct}% | {c['backbone_match']} | {match_pct}% |")
    lines.append("")
    lines.append("## Example parsed EF_ID values whose displacement was not in the backbone's set")
    lines.append("")
    for yr in sorted(examples_by_year):
        lines.append(f"### {yr}")
        lines.append("")
        for e in examples_by_year[yr]:
            lines.append(f"- {e}")
        lines.append("")
    (SPIKE_DIR / "ef_id_parse_report.md").write_text(
        "\n".join(lines), encoding="utf-8"
    )
    print(f"[ef_id_parse_report] wrote {SPIKE_DIR / 'ef_id_parse_report.md'}")


# --------------------------------------------------------------------
# Main
# --------------------------------------------------------------------
if __name__ == "__main__":
    print("[load] backbone + tcl")
    backbone = load_backbone()
    tcl = load_tcl()
    print(f"[load] backbone {len(backbone):,} rows; tcl {len(tcl):,} rows")

    print("[join] starting...")
    r = run_join(backbone, tcl)
    totals = r["totals"]
    print(f"[join] matched {totals['matched']:,}  "
          f"matched_no_hp {totals['matched_no_hp']:,}  "
          f"no_name_match {totals.get('no_name_match', 0):,}  "
          f"no_tcl_year_make {totals.get('no_tcl_year_make', 0):,}")
    print(f"[join] hp spread buckets: {totals['hp_spread_hist']}")
    print(f"[join] distinct hp count hist (top 5): "
          f"{dict(sorted(totals['distinct_hp_hist'].items())[:5])}")

    print("[unmatched_tcl] writing...")
    um = write_unmatched_tcl(tcl, r["matched_tcl_keys"])
    unmatched_by_year = {yr: n for yr, n in um["by_year"].items()}
    print(f"[unmatched_tcl] {sum(um['by_year'].values()):,} TCL rows with HP matched no backbone")

    print("[grain_counts] writing...")
    write_grain_counts(backbone, totals, unmatched_by_year)

    print("[generation_breaks] writing...")
    write_generation_breaks(backbone)

    print("[name_relations] writing (this takes a bit)...")
    write_name_relations(backbone, tcl)

    print("[unmatched_rate_by_make] writing...")
    write_unmatched_rate(r["unmatched_rate_by_make"])

    print("[ef_id_parse_report] writing...")
    write_ef_id_report(backbone, tcl)

    print("[done]")
