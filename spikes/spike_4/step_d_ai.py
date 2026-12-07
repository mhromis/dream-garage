"""Spike 4, Step D: AI per engine rating.

Runs the D57 prompt (ported from web/src/lib/catalog/aiEstimate.ts
buildPrompt) with an engine_hint built from the backbone row that
Step C matched for each truth car. Cap: 80 calls total. Dry run is
the default and prints prompts without making any calls.

Modes (one per run):
  --dry-run   (default) Build every prompt, write them to
              spikes/spike_4/step_d_dry_run.jsonl, print 3 diverse
              samples. No network, no budget reservation.
  --one       Live call for exactly one truth row (default: id 1),
              print the response, cache to outputs/spike-4/ai/<id>.json.
              Pick a specific id with --id N.
  --batch     Live calls for every un-cached truth row (skips rows 61
              and 65 per truth_notes). 1s spacing. Hard cap 80 total
              calls across cache + this run.

Key handling: reads ANTHROPIC_KEY from env (web/.env.local), passes
it EXPLICITLY to the SDK; nothing in this script reads or prints the
key. Budget counter: spikes.spike_3.budget.try_reserve("anthropic").

Scoring: --score reads cached responses and compares to truth.hp.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

from .join import _f, _i, exact_model_match, find_candidates, index_tcl, model_match, model_tokens

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "spike-4"
SPIKE_DIR = ROOT / "spikes" / "spike_4"
AI_CACHE = OUT_DIR / "ai"
AI_CACHE.mkdir(parents=True, exist_ok=True)

MODEL = "claude-haiku-5-5"
WEB_SEARCH_TOOL_TYPE = "web_search_20250305"
HARD_CAP = 80
SKIP_HP = {"61", "65"}
MAX_TOKENS = 2048


# --------------------------------------------------------------------
# Backbone row selection (mirrors step_c_score.select_backbone_rows)
# --------------------------------------------------------------------
_WS = re.compile(r"\s+")
_NON_ALNUM = re.compile(r"[^A-Z0-9 ]")


def norm(s: str) -> str:
    if not s:
        return ""
    up = s.upper().replace("-", "")
    return _WS.sub(" ", _NON_ALNUM.sub(" ", up)).strip()


def select_backbone_rows(truth: dict, backbone: list[dict]) -> list[dict]:
    yr = truth["year"]
    make_n = norm(truth["make"])
    t_model = norm(truth["model"])
    t_trim = norm(truth["trim"])
    t_displ = _f(truth["displacement_l"])
    t_cyl = _i(truth["cylinders"])
    pool = [r for r in backbone if r["year"] == yr and r["make_norm"] == make_n]
    if not pool:
        return []
    exact = [r for r in pool
             if exact_model_match(r["model_norm"], r["base_model"], t_model)]
    picked = exact
    if not picked:
        tt = model_tokens(t_model)
        over = [r for r in pool
                if model_match(model_tokens(r["model_norm"]), tt,
                               r["base_model"], t_model)]
        if not over and t_trim:
            tt2 = model_tokens(t_trim)
            over = [r for r in pool
                    if model_match(model_tokens(r["model_norm"]), tt2,
                                   r["base_model"], t_trim)]
        picked = over
    if not picked:
        return []
    if t_displ is not None:
        n = [r for r in picked if _f(r["displacement_l"]) is not None
             and abs(_f(r["displacement_l"]) - t_displ) <= 0.2]
        if n:
            picked = n
    if t_cyl is not None:
        n = [r for r in picked if _i(r["cylinders"]) == t_cyl]
        if n:
            picked = n
    return picked


# --------------------------------------------------------------------
# Transmission code mapping for the engine_hint (D43-normalized).
# M6, A6, SA6, AV, ...
# --------------------------------------------------------------------
def trany_to_code(trany: str) -> str | None:
    if not trany:
        return None
    t = trany.lower()
    # Count gears from parenthetical or "N-spd"
    m = re.search(r"([0-9]+)[- ]?(?:spd|speed)?", trany)
    gears = m.group(1) if m else ""
    if "cvt" in t or "variable" in t:
        return "AV"
    if "automated" in t or "auto-manual" in t or "am-" in t:
        return f"SA{gears}" if gears else "SA"
    if "semi-automatic" in t:
        return f"SA{gears}" if gears else "SA"
    if "automatic" in t:
        return f"A{gears}" if gears else "A"
    if "manual" in t:
        return f"M{gears}" if gears else "M"
    return None


# --------------------------------------------------------------------
# D57 prompt (ported from web/src/lib/catalog/aiEstimate.ts buildPrompt)
# No value typed from truth here; only backbone/engine_hint fields.
# --------------------------------------------------------------------
def build_prompt(truth: dict, bb: dict | None, confidence: str = "confident") -> str:
    year = truth["year"]
    make = truth["make"]
    model = truth["model"]
    trim = truth.get("trim") or ""
    # Cosmetic: don't repeat the trim when it equals the model
    # (e.g. BMW "328i" / trim "328i" -> single "328i" in the prompt).
    trim_bit = f" {trim}" if trim and trim.strip().lower() != model.strip().lower() else ""

    engine_bits: list[str] = []
    if bb is not None:
        displ = _f(bb["displacement_l"])
        cyl = _i(bb["cylinders"])
        trans = trany_to_code(bb["trany_raw"])
        if displ is not None and cyl is not None:
            engine_label = f"{displ:.1f}L {cyl}-cylinder"
        elif displ is not None:
            engine_label = f"{displ:.1f}L"
        elif cyl is not None:
            engine_label = f"{cyl}-cylinder"
        else:
            engine_label = ""
        if engine_label:
            soft = "likely " if confidence == "likely" else ""
            trans_bit = f" paired with a {trans} transmission" if trans else ""
            engine_bits.append(
                f"This car {soft}has a {engine_label} engine{trans_bit} "
                f"(from the EPA fueleconomy.gov match).\n"
                f"Report horsepower (SAE net) and curb weight for THIS engine, "
                f"not the base trim's.\n"
                f'Also report "trim_for_engine": the trim name this engine '
                f"belongs to in this model year."
            )
    engine_block = engine_bits[0] + "\n\n" if engine_bits else ""

    return (
        f"Find the manufacturer-rated peak horsepower (SAE net, hp), curb "
        f"weight (pounds), engine configuration, aspiration and drivetrain "
        f"for the {year} {make} {model}{trim_bit}.\n\n"
        + engine_block
        + "Use the web_search tool to find authoritative sources (the "
        "manufacturer's own specs page, Car and Driver, Motor Trend, "
        "NHTSA, or EPA). Prefer the OE rating over aftermarket figures. "
        "If the exact trim is ambiguous and you cannot pin it down, "
        "report the base-trim values and say so in notes.\n\n"
        'engine_configuration is one of: "inline", "v", "flat", "rotary", '
        '"w", "none" (electric with no ICE), "unknown".\n'
        'aspiration is one of: "na", "turbo", "supercharged", "twincharged", '
        '"none" (electric), "unknown".\n'
        'drivetrain is one of: "rwd", "fwd", "awd", "unknown". If the car '
        "was sold in multiple drivetrains for this trim and no one dominates, "
        "pick the base/stock configuration for that trim.\n"
        'A pure electric car (no ICE at all) gets engine_configuration="none" '
        'and aspiration="none".\n'
        'trim_for_engine is a string (e.g. "GT", "Si", "AMG") or null when '
        "no engine_hint was given or you cannot pin it down.\n"
        'If a field is not confirmable, use "unknown".\n\n'
        "Respond ONLY with a single JSON object, no prose before or after:\n"
        '{"horsepower": <int or null>, "curb_weight_lb": <int or null>, '
        '"engine_configuration": "...", "aspiration": "...", "drivetrain": "...", '
        '"trim_for_engine": "<string>" | null, '
        '"confidence": "high" | "medium" | "low", '
        '"sources": [{"url": "<full URL>", "field": "horsepower" | "curb_weight_lb" | '
        '"engine_configuration" | "aspiration" | "drivetrain" | "trim_for_engine" | "all"}], '
        '"notes": "<one short line>"}\n\n'
        "If no source found, set numbers to null, non-numeric fields to "
        '"unknown", "trim_for_engine" to null, and confidence to "low". '
        "Do not include any other text."
    )


# --------------------------------------------------------------------
# Live call
# --------------------------------------------------------------------
def _load_env_once() -> None:
    """Load web/.env.local via python-dotenv so ANTHROPIC_KEY is in
    os.environ. Never prints or reads the value in plaintext."""
    env_path = ROOT / "web" / ".env.local"
    try:
        from dotenv import load_dotenv  # type: ignore
    except ImportError:
        return
    if env_path.exists():
        load_dotenv(env_path, override=False)


def _available() -> bool:
    _load_env_once()
    return bool(os.environ.get("ANTHROPIC_KEY"))


def _client():
    _load_env_once()
    from anthropic import Anthropic  # type: ignore
    key = os.environ.get("ANTHROPIC_KEY") or ""
    if not key:
        raise RuntimeError("ANTHROPIC_KEY missing")
    return Anthropic(api_key=key)


def _extract_json(text: str) -> dict | None:
    s = text or ""
    start = s.find("{")
    end = s.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(s[start:end + 1])
    except Exception:
        return None


def call_one(truth_id: str, prompt: str) -> dict:
    """Make one live call. Reserves budget. Returns the parsed object
    plus metadata."""
    from spikes.spike_3.budget import try_reserve
    ok, reason = try_reserve("anthropic")
    if not ok:
        return {"error": f"budget: {reason}"}
    try:
        client = _client()
        msg = client.messages.create(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            tools=[{"type": WEB_SEARCH_TOOL_TYPE, "name": "web_search",
                    "max_uses": 3}],
            messages=[{"role": "user", "content": prompt}],
        )
    except Exception as e:
        return {"error": f"{type(e).__name__}"}
    text_parts: list[str] = []
    cited: list[str] = []
    web_err: str | None = None
    for b in getattr(msg, "content", []) or []:
        bt = getattr(b, "type", "")
        if bt == "text":
            text_parts.append(getattr(b, "text", "") or "")
        elif bt == "web_search_tool_result":
            content = getattr(b, "content", None)
            if isinstance(content, list):
                for r in content:
                    url = getattr(r, "url", None) or (
                        r.get("url") if isinstance(r, dict) else None)
                    if url:
                        cited.append(url)
            elif content is not None:
                code = getattr(content, "error_code", None) or (
                    content.get("error_code") if isinstance(content, dict) else None)
                if code:
                    web_err = code
    text = "".join(text_parts)
    parsed = _extract_json(text)
    return {
        "truth_id": truth_id,
        "model": MODEL,
        "parsed": parsed,
        "raw_text": text,
        "cited_urls": cited[:10],
        "stop_reason": getattr(msg, "stop_reason", None),
        "web_search_error": web_err,
    }


# --------------------------------------------------------------------
# Orchestration
# --------------------------------------------------------------------
def load_truth() -> list[dict]:
    return list(csv.DictReader(
        (ROOT / "data" / "spike4" / "truth.csv").open(encoding="utf-8")))


def load_backbone_tcl():
    backbone = list(csv.DictReader((OUT_DIR / "backbone.csv").open(encoding="utf-8")))
    tcl = list(csv.DictReader((OUT_DIR / "tcl.csv").open(encoding="utf-8")))
    return backbone, tcl


def build_all_prompts() -> list[dict]:
    truth = load_truth()
    backbone, _tcl = load_backbone_tcl()
    out = []
    for t in truth:
        tid = t["id"]
        if tid in SKIP_HP:
            out.append({"truth_id": tid, "year": t["year"], "make": t["make"],
                        "model": t["model"], "trim": t["trim"],
                        "skip": True, "reason": "hp blank in truth"})
            continue
        bb_rows = select_backbone_rows(t, backbone)
        bb = bb_rows[0] if bb_rows else None
        prompt = build_prompt(t, bb,
                              confidence="confident" if bb else "likely")
        out.append({
            "truth_id": tid, "year": t["year"], "make": t["make"],
            "model": t["model"], "trim": t["trim"],
            "backbone_found": bb is not None,
            "backbone_count": len(bb_rows),
            "engine_hint": None if bb is None else {
                "displacement_l": _f(bb["displacement_l"]),
                "cylinders": _i(bb["cylinders"]),
                "transmission_code": trany_to_code(bb["trany_raw"]),
                "confidence": "confident",
            },
            "prompt": prompt,
        })
    return out


def write_dry_run(prompts: list[dict]) -> Path:
    p = SPIKE_DIR / "step_d_dry_run.jsonl"
    with p.open("w", encoding="utf-8") as fh:
        for row in prompts:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    return p


# --------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--dry-run", action="store_true", default=True,
                   help="(default) build and save prompts; no calls")
    g.add_argument("--one", action="store_true",
                   help="one live call for a single truth id, then stop")
    g.add_argument("--batch", action="store_true",
                   help="live batch for every un-cached row")
    g.add_argument("--score", action="store_true",
                   help="score cached responses vs truth.hp")
    ap.add_argument("--id", default="1", help="truth id to call with --one")
    args = ap.parse_args()

    if args.score:
        return _cmd_score()
    if args.one:
        return _cmd_one(args.id)
    if args.batch:
        return _cmd_batch()
    return _cmd_dry_run()


def _cmd_dry_run() -> int:
    prompts = build_all_prompts()
    path = write_dry_run(prompts)
    n_total = len(prompts)
    n_skip = sum(1 for p in prompts if p.get("skip"))
    n_bb = sum(1 for p in prompts if p.get("backbone_found"))
    print(f"[dry-run] wrote {path}")
    print(f"[dry-run] prompts: {n_total}; backbone-hinted: {n_bb}; "
          f"skipped (hp blank): {n_skip}; hint-less but called: "
          f"{n_total - n_bb - n_skip}")
    # Sampled prompts
    SAMPLE_IDS = ["1", "25", "62"]
    print(f"[dry-run] sample prompt ids: {SAMPLE_IDS}")
    for s in SAMPLE_IDS:
        rec = next((p for p in prompts if p["truth_id"] == s), None)
        if not rec:
            continue
        print("=" * 78)
        print(f"TRUTH #{s}  {rec['year']} {rec['make']} {rec['model']} / {rec['trim']}")
        print(f"  backbone_found={rec.get('backbone_found')}  "
              f"backbone_count={rec.get('backbone_count')}")
        print(f"  engine_hint={rec.get('engine_hint')}")
        print("--- PROMPT ---")
        print(rec.get("prompt", "(skipped)"))
    return 0


def _cmd_one(truth_id: str) -> int:
    prompts = build_all_prompts()
    rec = next((p for p in prompts if p["truth_id"] == truth_id), None)
    if not rec:
        print(f"[one] no truth id {truth_id}")
        return 2
    if rec.get("skip"):
        print(f"[one] truth id {truth_id} is marked skip: {rec.get('reason')}")
        return 2
    if not _available():
        print("[one] ANTHROPIC_KEY missing; cannot call")
        return 2
    cache_path = AI_CACHE / f"{truth_id}.json"
    if cache_path.exists():
        print(f"[one] cached at {cache_path}; skipping call")
        return 0
    # Guard: call count across cache + this call must stay <= HARD_CAP
    cached = len(list(AI_CACHE.glob("*.json")))
    if cached >= HARD_CAP:
        print(f"[one] hard cap reached ({cached}/{HARD_CAP})")
        return 2
    print(f"[one] calling truth id {truth_id}, cached so far: {cached}/{HARD_CAP}")
    result = call_one(truth_id, rec["prompt"])
    cache_path.write_text(json.dumps(result, ensure_ascii=False, indent=2),
                          encoding="utf-8")
    print(f"[one] wrote {cache_path}")
    print(json.dumps(result.get("parsed"), indent=2))
    return 0


def _cmd_batch() -> int:
    if not _available():
        print("[batch] ANTHROPIC_KEY missing; cannot call")
        return 2
    prompts = build_all_prompts()
    cached = {p.stem for p in AI_CACHE.glob("*.json")}
    todo = [p for p in prompts
            if not p.get("skip") and p["truth_id"] not in cached]
    quota_left = HARD_CAP - len(cached)
    if quota_left <= 0:
        print(f"[batch] hard cap reached ({len(cached)}/{HARD_CAP})")
        return 2
    todo = todo[:quota_left]
    print(f"[batch] will call {len(todo)} rows (cached {len(cached)}/{HARD_CAP})")
    for rec in todo:
        tid = rec["truth_id"]
        print(f"[batch] -> {tid}")
        result = call_one(tid, rec["prompt"])
        (AI_CACHE / f"{tid}.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        if result.get("error"):
            print(f"[batch] stopped on error: {result['error']}")
            return 2
        time.sleep(1.1)
    return 0


# --------------------------------------------------------------------
# Source-domain classification for the AI citation flag.
# Manufacturer = OE sites; Wikipedia; aggregator = spec sites; other.
# No value typed from memory - just URL substring buckets.
# --------------------------------------------------------------------
_MANUFACTURER_DOMAINS = (
    "bmw.com", "bmwusa.com", "ford.com", "ford.ca", "fordmedia.com",
    "honda.com", "hondanews.com", "automobiles.honda.com",
    "toyota.com", "pressroom.toyota.com", "toyotanewsroom.com",
    "vw.com", "volkswagen.com", "vwvortex.com", "media.vw.com",
    "chevrolet.com", "gm.com", "gmauthority.com", "media.chevrolet.com",
    "dodge.com", "stellantis.com", "stellantisnorthamerica.com", "chrysler.com",
    "mercedes-benz.com", "mbusa.com", "media.mbusa.com",
    "audi.com", "audiusa.com", "porsche.com", "newsroom.porsche.com",
    "subaru.com", "media.subaru.com", "mazda.com", "mazdausa.com",
    "nissanusa.com", "nissannews.com", "pressroom.nissan-global.com",
    "lexus.com", "pressroom.lexus.com", "pontiac", "ferrari.com",
    "lamborghini.com", "astonmartin.com", "bentleymedia.com", "bugatti.com",
    "lucidmotors.com", "polestar.com", "rivian.com", "hyundaiusa.com",
    "genesis.com", "kia.com", "volvocars.com", "jaguarusa.com",
    "landroverusa.com", "mini.com", "fiatusa.com", "maseratiusa.com",
    "alfaromeousa.com", "gmc.com", "buick.com", "cadillac.com",
    "lincoln.com", "ramtrucks.com", "jeep.com", "scion.com",
    "lotuscars.com", "rimac-automobili.com",
)
_WIKIPEDIA_DOMAINS = ("wikipedia.org",)
_AGGREGATOR_DOMAINS = (
    "cars.com", "edmunds.com", "truedelta.com", "carspecs.us",
    "automobile-catalog.com", "caranddriver.com", "motortrend.com",
    "autotk.com", "carbuzz.com", "carsguide.com.au", "topspeed.com",
    "supercars.net", "conceptcarz.com", "autoblog.com", "jalopnik.com",
    "autoevolution.com", "caredge.com", "lmr.com", "wheelsage.org",
    "redbookmotors", "kbb.com", "autodata", "roadandtrack.com",
    "ultimatespecs.com", "specdatabase",
)


def _classify_url(url: str) -> str:
    u = (url or "").lower()
    for d in _MANUFACTURER_DOMAINS:
        if d in u:
            return "manufacturer"
    for d in _WIKIPEDIA_DOMAINS:
        if d in u:
            return "wikipedia"
    for d in _AGGREGATOR_DOMAINS:
        if d in u:
            return "aggregator"
    return "other"


def _source_classes_for_hp(sources: list, cited_urls: list) -> set:
    """Classes cited specifically for horsepower (or 'all'), plus any
    cited_urls that appear only in the web_search result list."""
    classes: set = set()
    for s in sources or []:
        field = (s.get("field") or "").lower() if isinstance(s, dict) else ""
        if field in ("horsepower", "all"):
            classes.add(_classify_url(s.get("url") if isinstance(s, dict) else ""))
    for u in cited_urls or []:
        classes.add(_classify_url(u))
    classes.discard("")
    return classes


def _load_epa_hp_for_truth() -> dict[str, dict]:
    """For each truth id, pull the EPA rated HP the current join found.
    The join indexes the backbone row that step_c selected; here we
    recreate the step_c selection and pull hp_values + distinct_hp_count."""
    truth = load_truth()
    backbone, tcl = load_backbone_tcl()
    tcl_idx = index_tcl(tcl)
    out: dict[str, dict] = {}
    for t in truth:
        tid = t["id"]
        bb_rows = select_backbone_rows(t, backbone)
        if not bb_rows:
            out[tid] = {"epa_hps": [], "n_candidates": 0, "note": "no backbone"}
            continue
        all_cands: list[dict] = []
        seen: set[tuple[str, str]] = set()
        for bb in bb_rows:
            cands, _notes = find_candidates(bb, tcl_idx)
            for c in cands:
                k = (c["source_file"], c["source_row"])
                if k not in seen:
                    seen.add(k)
                    all_cands.append(c)
        hps = sorted({_i(c["rated_hp"]) for c in all_cands
                      if _i(c["rated_hp"]) not in (None, 0)})
        out[tid] = {"epa_hps": hps, "n_candidates": len(all_cands)}
    return out


def _cmd_score() -> int:
    truth_rows = load_truth()
    truth = {t["id"]: t for t in truth_rows}
    epa_hp_by_id = _load_epa_hp_for_truth()

    rows: list[dict] = []
    for p in sorted(AI_CACHE.glob("*.json"), key=lambda q: int(q.stem)):
        tid = p.stem
        t = truth.get(tid)
        if not t:
            continue
        rec = json.loads(p.read_text(encoding="utf-8"))
        parsed = (rec or {}).get("parsed") or {}
        ai_hp = parsed.get("horsepower")
        try:
            thp = int(float(t["hp"])) if t["hp"] else None
        except ValueError:
            thp = None

        # AI HP bucket
        ai_err = None
        ai_bucket = "no_ai_hp"
        if ai_hp is not None and thp:
            ai_err = abs(ai_hp - thp) / thp * 100.0
            ai_bucket = ("within_2" if ai_err <= 2
                         else "within_5" if ai_err <= 5 else "off")

        # EPA HP bucket (from current join)
        epa_entry = epa_hp_by_id.get(tid, {"epa_hps": []})
        epa_hps = epa_entry["epa_hps"]
        epa_bucket = "no_epa"
        epa_err = None
        if epa_hps and thp:
            closest = min(epa_hps, key=lambda h: abs(h - thp))
            epa_err = abs(closest - thp) / thp * 100.0
            epa_bucket = (
                "within_2" if epa_err <= 2
                else "within_5" if epa_err <= 5 else "off")

        # Source classes for AI's horsepower
        sources = parsed.get("sources") or []
        cited = rec.get("cited_urls") or []
        src_classes = _source_classes_for_hp(sources, cited)
        src_classes_str = ";".join(sorted(src_classes))
        domain_overlap = len(src_classes - {"other"}) >= 2

        rows.append({
            "id": tid, "year": t["year"], "make": t["make"],
            "model": t["model"], "trim": t["trim"],
            "family": t["family"],
            "truth_hp": thp,
            "ai_hp": ai_hp,
            "ai_err_pct": round(ai_err, 2) if ai_err is not None else None,
            "ai_bucket": ai_bucket,
            "ai_confidence": parsed.get("confidence"),
            "ai_trim": parsed.get("trim_for_engine"),
            "epa_hps": ";".join(str(h) for h in epa_hps),
            "epa_err_pct": round(epa_err, 2) if epa_err is not None else None,
            "epa_bucket": epa_bucket,
            "source_classes": src_classes_str,
            "domain_overlap_flag": domain_overlap,
        })

    out = SPIKE_DIR / "step_d_score.csv"
    if rows:
        with out.open("w", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)

    from collections import Counter
    report: list[str] = ["# Step D scoring (AI vs truth vs EPA rated_hp)", ""]

    def _section(label: str, subset: list[dict]) -> None:
        if not subset:
            return
        c_ai = Counter(r["ai_bucket"] for r in subset)
        c_epa = Counter(r["epa_bucket"] for r in subset)
        c_ov = sum(1 for r in subset if r["domain_overlap_flag"])
        report.append(f"## {label} ({len(subset)} rows)")
        report.append("")
        report.append("| bucket | AI | EPA |")
        report.append("|---|---|---|")
        for b in ("within_2", "within_5", "off", "no_ai_hp", "no_epa"):
            if c_ai.get(b) or c_epa.get(b):
                report.append(f"| {b} | {c_ai.get(b, 0)} | {c_epa.get(b, 0)} |")
        report.append("")
        report.append(f"- domain_overlap (>=2 source classes cited for HP): {c_ov}")
        report.append("")

    _section("Overall", rows)

    # Case-type breakouts
    SE = {"14", "15", "24", "25", "26", "27", "42", "43"}
    SN = {"1", "2", "40", "77", "50", "52"}
    _section("same_engine_tune", [r for r in rows if r["id"] in SE])
    _section("same_name_diff_engine", [r for r in rows if r["id"] in SN])

    # Per-row listing
    report.append("## Per-row (AI vs truth vs EPA)")
    report.append("")
    report.append("| id | year | make | model/trim | truth hp | AI hp | AI err | AI bucket | EPA hps | EPA err | EPA bucket | sources | overlap |")
    report.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        report.append(
            f"| {r['id']} | {r['year']} | {r['make']} | {r['model']} / {r['trim']} | "
            f"{r['truth_hp']} | {r['ai_hp']} | {r['ai_err_pct']}% | {r['ai_bucket']} | "
            f"{r['epa_hps']} | {r['epa_err_pct']}% | {r['epa_bucket']} | "
            f"{r['source_classes']} | {'yes' if r['domain_overlap_flag'] else 'no'} |"
        )

    (SPIKE_DIR / "step_d_report.md").write_text(
        "\n".join(report), encoding="utf-8")
    print(f"[score] rows scored: {len(rows)}")
    c = Counter(r["ai_bucket"] for r in rows)
    for k, v in c.most_common():
        print(f"  AI {k}: {v}")
    print(f"[score] wrote {out}")
    print(f"[score] wrote {SPIKE_DIR / 'step_d_report.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
