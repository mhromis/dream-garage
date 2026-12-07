"""Step D extras: domain breakdown + curb weight scoring.

Report-only. Reads cached AI responses from outputs/spike-4/ai/, truth.csv,
and the join's step_c selection, and appends two sections to
spikes/spike_4/step_d_report.md.
"""
from __future__ import annotations

import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from spikes.spike_4.step_d_ai import (
    _classify_url,
    _source_classes_for_hp,
)

TRUTH = ROOT / "data" / "spike4" / "truth.csv"
AI_DIR = ROOT / "outputs" / "spike-4" / "ai"
STEP_C = ROOT / "spikes" / "spike_4" / "step_c_per_row.csv"
REPORT = ROOT / "spikes" / "spike_4" / "step_d_report.md"


def _f(x):
    try:
        if x is None or x == "":
            return None
        return float(x)
    except (ValueError, TypeError):
        return None


def load_truth() -> list[dict]:
    with open(TRUTH, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def load_ai(tid: str) -> dict | None:
    p = AI_DIR / f"{tid}.json"
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def load_step_c() -> dict[str, dict]:
    with open(STEP_C, encoding="utf-8", newline="") as f:
        return {r["id"]: r for r in csv.DictReader(f)}


def _load_prompts() -> dict[str, str]:
    """Load dry-run prompts keyed by truth id. Used only for token counts."""
    f = ROOT / "spikes" / "spike_4" / "step_d_dry_run.jsonl"
    if not f.exists():
        return {}
    out = {}
    for line in f.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            continue
        tid = str(rec.get("truth_id") or "")
        if tid and "prompt" in rec:
            out[tid] = rec["prompt"]
    return out


def truth_source_classes(row: dict) -> set[str]:
    """Classes cited in truth's hp_source_1 / hp_source_2 fields."""
    cls = set()
    for k in ("hp_source_1", "hp_source_2"):
        u = row.get(k)
        if u:
            cls.add(_classify_url(u))
    cls.discard("")
    return cls


def ai_source_classes(ai: dict) -> set[str]:
    parsed = ai.get("parsed") or {}
    return _source_classes_for_hp(parsed.get("sources") or [], ai.get("cited_urls") or [])


def truth_hp_domains(row: dict) -> set[str]:
    """Bare hostnames from truth's hp sources."""
    import re
    doms = set()
    for k in ("hp_source_1", "hp_source_2"):
        u = (row.get(k) or "").lower()
        m = re.match(r"https?://([^/]+)", u)
        if m:
            d = m.group(1).replace("www.", "")
            doms.add(d)
    return doms


def ai_hp_domains(ai: dict) -> set[str]:
    import re
    doms = set()
    parsed = ai.get("parsed") or {}
    for s in parsed.get("sources") or []:
        if not isinstance(s, dict):
            continue
        field = (s.get("field") or "").lower()
        if field in ("horsepower", "all"):
            u = (s.get("url") or "").lower()
            m = re.match(r"https?://([^/]+)", u)
            if m:
                doms.add(m.group(1).replace("www.", ""))
    for u in ai.get("cited_urls") or []:
        m = re.match(r"https?://([^/]+)", (u or "").lower())
        if m:
            doms.add(m.group(1).replace("www.", ""))
    return doms


def score_hp(ai_hp, truth_hp):
    if ai_hp is None or truth_hp is None or truth_hp == 0:
        return None, None
    err = abs(ai_hp - truth_hp) / truth_hp * 100
    bucket = "within_2" if err <= 2 else "within_5" if err <= 5 else "off"
    return err, bucket


def main() -> int:
    truth = load_truth()
    step_c = load_step_c()

    # --- Section 1: domain breakdown -------------------------------
    # A) accuracy by truth source class
    # B) accuracy by AI-truth overlap (share a class vs not; share a domain vs not)
    by_truth_class = defaultdict(lambda: Counter())
    by_overlap_class = {True: Counter(), False: Counter()}
    by_overlap_dom = {True: Counter(), False: Counter()}

    # Also list each row's classification for the table
    rows = []
    for r in truth:
        tid = r["id"]
        if r.get("hp") in ("", None):
            continue  # rows 61/65 have blank truth hp
        ai = load_ai(tid)
        if not ai:
            continue
        parsed = ai.get("parsed") or {}
        ai_hp = parsed.get("horsepower")
        try:
            ai_hp = float(ai_hp) if ai_hp not in ("", None) else None
        except (ValueError, TypeError):
            ai_hp = None
        truth_hp = _f(r["hp"])
        err, bucket = score_hp(ai_hp, truth_hp)
        if bucket is None:
            continue

        t_cls = truth_source_classes(r)
        a_cls = ai_source_classes(ai)
        t_dom = truth_hp_domains(r)
        a_dom = ai_hp_domains(ai)

        shares_class = bool(t_cls & a_cls)
        shares_dom = bool(t_dom & a_dom)

        # Categorise truth: has manufacturer or wikipedia vs aggregator-only
        has_mfg_or_wiki = ("manufacturer" in t_cls) or ("wikipedia" in t_cls)
        aggregator_only = (not has_mfg_or_wiki) and ("aggregator" in t_cls)
        if has_mfg_or_wiki:
            by_truth_class["mfg_or_wiki"][bucket] += 1
        elif aggregator_only:
            by_truth_class["aggregator_only"][bucket] += 1
        else:
            by_truth_class["other"][bucket] += 1

        by_overlap_class[shares_class][bucket] += 1
        by_overlap_dom[shares_dom][bucket] += 1

        rows.append({
            "id": tid,
            "truth_classes": ",".join(sorted(t_cls)) or "-",
            "ai_classes": ",".join(sorted(a_cls)) or "-",
            "shared_dom": ",".join(sorted(t_dom & a_dom)) or "-",
            "err_pct": err,
            "bucket": bucket,
        })

    def fmt_counter(c: Counter) -> str:
        total = sum(c.values())
        if total == 0:
            return "0 rows"
        w2 = c.get("within_2", 0)
        w5 = c.get("within_5", 0)
        off = c.get("off", 0)
        return f"n={total}  within_2={w2} ({w2/total*100:.1f}%)  within_5={w5}  off={off}"

    # --- Section 2: curb weight scoring ----------------------------
    weight_lines = []
    weight_counts = Counter()
    for r in truth:
        tid = r["id"]
        w_lo = _f(r.get("weight_lb_low"))
        w_hi = _f(r.get("weight_lb_high"))
        if w_lo is None or w_hi is None:
            continue  # no truth weight band
        # Widen by 3% each side
        band_lo = w_lo * 0.97
        band_hi = w_hi * 1.03
        ai = load_ai(tid)
        ai_w = None
        if ai:
            parsed = ai.get("parsed") or {}
            v = parsed.get("curb_weight_lb")
            try:
                ai_w = float(v) if v not in ("", None) else None
            except (ValueError, TypeError):
                ai_w = None
        sc = step_c.get(tid, {})
        etw = _f(sc.get("weight_etw_minus_300"))
        ai_in = None if ai_w is None else (band_lo <= ai_w <= band_hi)
        etw_in = None if etw is None else (band_lo <= etw <= band_hi)
        if ai_in is True:
            weight_counts["ai_in"] += 1
        elif ai_in is False:
            weight_counts["ai_out"] += 1
        else:
            weight_counts["ai_missing"] += 1
        if etw_in is True:
            weight_counts["etw_in"] += 1
        elif etw_in is False:
            weight_counts["etw_out"] += 1
        else:
            weight_counts["etw_missing"] += 1

        ai_err = None if ai_w is None else (ai_w - (w_lo + w_hi) / 2)
        etw_err = None if etw is None else (etw - (w_lo + w_hi) / 2)
        weight_lines.append({
            "id": tid,
            "year": r["year"], "make": r["make"], "model": r["model"], "trim": r.get("trim", ""),
            "truth": f"{int(w_lo)}-{int(w_hi)}",
            "ai_w": "-" if ai_w is None else f"{ai_w:.0f}",
            "ai_in": "-" if ai_in is None else ("yes" if ai_in else "no"),
            "ai_err": "-" if ai_err is None else f"{ai_err:+.0f}",
            "etw": "-" if etw is None else f"{etw:.0f}",
            "etw_in": "-" if etw_in is None else ("yes" if etw_in else "no"),
            "etw_err": "-" if etw_err is None else f"{etw_err:+.0f}",
        })

    # --- Build the appendix markdown -------------------------------
    out = []
    out.append("\n---\n")
    out.append("## Appendix: Domain breakdown and curb weights\n")

    out.append("### AI hp accuracy by truth source class\n")
    out.append("Truth source classes come from hp_source_1 / hp_source_2 URLs.")
    out.append("")
    out.append("| truth class | result |")
    out.append("|---|---|")
    out.append(f"| manufacturer or wikipedia cited | {fmt_counter(by_truth_class['mfg_or_wiki'])} |")
    out.append(f"| aggregator only | {fmt_counter(by_truth_class['aggregator_only'])} |")
    out.append(f"| other | {fmt_counter(by_truth_class['other'])} |")
    out.append("")

    out.append("### AI hp accuracy by AI/truth source overlap\n")
    out.append("Overlap by class (both cite at least one of manufacturer/wikipedia/aggregator):")
    out.append("")
    out.append("| overlap | result |")
    out.append("|---|---|")
    out.append(f"| share a class | {fmt_counter(by_overlap_class[True])} |")
    out.append(f"| no shared class | {fmt_counter(by_overlap_class[False])} |")
    out.append("")
    out.append("Overlap by exact domain (same hostname cited for hp):")
    out.append("")
    out.append("| overlap | result |")
    out.append("|---|---|")
    out.append(f"| share a domain | {fmt_counter(by_overlap_dom[True])} |")
    out.append(f"| no shared domain | {fmt_counter(by_overlap_dom[False])} |")
    out.append("")

    out.append("### AI curb weight vs truth range (widened +-3%)\n")
    ai_in, ai_out, ai_miss = weight_counts["ai_in"], weight_counts["ai_out"], weight_counts["ai_missing"]
    etw_in, etw_out, etw_miss = weight_counts["etw_in"], weight_counts["etw_out"], weight_counts["etw_missing"]
    total_w = ai_in + ai_out + ai_miss
    out.append("| source | in band | out of band | missing | in-band rate |")
    out.append("|---|---|---|---|---|")
    out.append(f"| AI `curb_weight_lb` | {ai_in} | {ai_out} | {ai_miss} | {ai_in/max(total_w,1)*100:.1f}% |")
    out.append(f"| EPA `etw_minus_300` | {etw_in} | {etw_out} | {etw_miss} | {etw_in/max(total_w,1)*100:.1f}% |")
    out.append("")

    out.append("Per-row (truth range shown as low-high, err vs midpoint):\n")
    out.append("| id | year make model trim | truth_lb | ai_lb | ai_in | ai_err | etw-300 | etw_in | etw_err |")
    out.append("|---|---|---|---|---|---|---|---|---|")
    for w in weight_lines:
        label = f"{w['year']} {w['make']} {w['model']} {w['trim']}".strip()
        out.append(f"| {w['id']} | {label} | {w['truth']} | {w['ai_w']} | {w['ai_in']} | {w['ai_err']} | {w['etw']} | {w['etw_in']} | {w['etw_err']} |")
    out.append("")

    # --- Step D cost ---
    # Count web searches: step_d_ai set max_uses=3; the cache did not save
    # response.usage.server_tool_use.web_search_requests, so we report the
    # upper bound (3 x calls) and also a lower bound from the cited_urls
    # list (each search returns multiple urls; we count distinct search
    # domains per call as a loose lower bound).
    n_calls = 0
    cited_sum = 0
    for p in AI_DIR.glob("*.json"):
        rec = json.loads(p.read_text(encoding="utf-8"))
        if rec.get("web_search_error"):
            continue
        n_calls += 1
        cited_sum += len(rec.get("cited_urls") or [])

    max_searches = n_calls * 3  # tool had max_uses=3
    # Estimated tokens from prompt + response chars (approx 4 chars/token)
    in_chars = sum(len(p) for p in _load_prompts().values())
    out_chars = sum(
        len(json.loads((AI_DIR / f"{tid}.json").read_text(encoding="utf-8")).get("raw_text") or "")
        for tid in _load_prompts()
        if (AI_DIR / f"{tid}.json").exists()
    )
    in_tok = in_chars // 4
    out_tok = out_chars // 4
    # web-search results also consume input tokens; the API prices the fetched
    # content as part of the next request's input. We report tokens WITHOUT a
    # fabricated search-content overhead to avoid double-counting.
    cost_in = in_tok * 0.10 / 1_000_000
    cost_out = out_tok * 0.50 / 1_000_000
    search_rate_per_1k = 10.00  # Anthropic web_search: $10 / 1,000 searches
    search_cost_upper = max_searches * search_rate_per_1k / 1000

    out.append("### Step D cost (measured where possible)\n")
    out.append(
        f"{n_calls} live calls (model=claude-haiku-5-5). The cache did not "
        "save `response.usage` fields, so token and search counts are "
        "estimated from cached prompts/responses and the tool's `max_uses` "
        "setting; verify against the Console for the authoritative number."
    )
    out.append("")
    out.append("| bucket | count | rate | cost |")
    out.append("|---|---|---|---|")
    out.append(
        f"| input tokens (prompts only) | ~{in_tok:,} | $0.10/1M | ${cost_in:.4f} |"
    )
    out.append(
        f"| output tokens | ~{out_tok:,} | $0.50/1M | ${cost_out:.4f} |"
    )
    out.append(
        f"| web_search (upper bound: max_uses=3 x {n_calls}) | {max_searches} | $10/1K | ${search_cost_upper:.2f} |"
    )
    out.append(
        f"| **total upper bound** | | | **${cost_in + cost_out + search_cost_upper:.2f}** |"
    )
    out.append("")
    out.append(
        f"Cited-URL count across {n_calls} calls: {cited_sum} (avg "
        f"{cited_sum / max(n_calls,1):.1f} per call); each search returns "
        "multiple URLs, so this does not equal the search count."
    )
    out.append("")
    out.append(
        "Also note: web_search's fetched content is billed as input tokens "
        "on the next hop in the loop; those input tokens are included in "
        "`response.usage.input_tokens` by Anthropic. Not captured here. "
        "Future Step D runs should log `response.usage.input_tokens`, "
        "`output_tokens` and `server_tool_use.web_search_requests` per call."
    )
    out.append("")

    appendix = "\n".join(out)
    existing = REPORT.read_text(encoding="utf-8")
    # strip ALL prior appendix content from the first match onward
    marker = "## Appendix: Domain breakdown and curb weights"
    if marker in existing:
        head = existing.split(marker, 1)[0]
        head = head.rstrip()
        if head.endswith("---"):
            head = head[:-3].rstrip()
        existing = head + "\n"
    REPORT.write_text(existing + appendix, encoding="utf-8")
    print("appended to", REPORT)
    print(f"domain: n_rows_graded = {sum(sum(c.values()) for c in by_truth_class.values())}")
    print(f"weight: ai_in={ai_in} etw_in={etw_in} total={total_w}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
