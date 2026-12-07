"""Parse a Stage 2 response file + run the free checks + compute cost.

Parses the raw response saved by stage2_generations --live,
extracts the single JSON object (strips ```json``` fences if
present), and runs the free checks D62 lists:

  1. every EPA model year falls inside at least one
     generation returned
  2. overlaps the AI did not declare
  3. confidence below high or check_me = true
  4. EPA engine-set change in a year the AI calls
     mid-generation, OR a new AI generation with no EPA
     engine change (weak signal; queue a look only)

Supabase reconciliation (free check 5) is deferred to the
loader migration commit per the spec.

Pricing (Claude Haiku 5.5, matching
spikes/spike_4/step_d_extras.py):
  input:       $0.10 / 1M tokens
  output:      $0.50 / 1M tokens
  web_search:  $10 / 1,000 requests
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STAGE2_DIR = ROOT / "outputs" / "seed" / "stage2"
ALL_JSONL = STAGE2_DIR / "all_prompts.jsonl"

INPUT_PRICE_PER_M = 0.10
OUTPUT_PRICE_PER_M = 0.50
WEB_SEARCH_PRICE_PER_K = 10.00


def load_prompt_record(make_norm: str,
                        base_model: str) -> dict | None:
    """Return the dry-run record (prompt + member names +
    engine_set_changes) for a family key."""
    if not ALL_JSONL.exists():
        return None
    for line in ALL_JSONL.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        k = r["family_key"]
        if (k["make_norm"] == make_norm
                and k["base_model"] == base_model):
            return r
    return None


def extract_json(text: str) -> dict | None:
    """Pull the first top-level JSON object out of text. Strips
    ```json fences if present."""
    if not text:
        return None
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError:
        return None


def load_response(response_path: Path) -> dict:
    """Return {raw_text, parsed, blocks, usage, stop_reason,
    web_search_requests, web_fetch_requests}."""
    d = json.loads(response_path.read_text(encoding="utf-8"))
    text = ""
    for b in d["blocks"]:
        if b.get("type") == "text":
            text += b.get("text", "") or ""
    parsed = extract_json(text)
    usage = d.get("usage") or {}
    stu = usage.get("server_tool_use") or {}
    return {
        "raw_text": text,
        "parsed": parsed,
        "blocks": d["blocks"],
        "usage": usage,
        "stop_reason": d.get("stop_reason"),
        "pause_continues": d.get("pause_continues", 0),
        "web_search_requests": stu.get("web_search_requests", 0),
        "web_fetch_requests": stu.get("web_fetch_requests", 0),
    }


def compute_cost(usage: dict,
                 web_search_requests: int) -> dict:
    in_tok = int(usage.get("input_tokens") or 0)
    out_tok = int(usage.get("output_tokens") or 0)
    thinking_tok = int((usage.get("output_tokens_details") or {})
                        .get("thinking_tokens") or 0)
    cost_in = in_tok * INPUT_PRICE_PER_M / 1_000_000
    cost_out = out_tok * OUTPUT_PRICE_PER_M / 1_000_000
    cost_ws = (web_search_requests * WEB_SEARCH_PRICE_PER_K
                / 1000)
    return {
        "input_tokens": in_tok,
        "output_tokens": out_tok,
        "thinking_tokens": thinking_tok,
        "web_search_requests": web_search_requests,
        "cost_input": cost_in,
        "cost_output": cost_out,
        "cost_web_search": cost_ws,
        "cost_total": cost_in + cost_out + cost_ws,
    }


def run_free_checks(parsed: dict, prompt_record: dict) -> dict:
    """D62 free checks 1-4. Returns a dict of findings; each
    key maps to a list of strings or dicts."""
    out = {
        "coverage_misses": [],
        "undeclared_overlaps": [],
        "low_or_check_me": [],
        "engine_set_breaks_mid_generation": [],
        "ai_generations_without_engine_break": [],
        "unresolved_member_names": [],
        "member_placement_misses": [],
    }
    gens = (parsed or {}).get("generations", []) or []
    if not gens:
        out["coverage_misses"].append(
            "no generations in parsed response"
        )
        return out

    # Normalize AI generation ranges.
    gens_norm: list[dict] = []
    for g in gens:
        gens_norm.append({
            "code": g.get("chassis_code"),
            "name": g.get("generation_name"),
            "y0": int(g.get("year_start"))
                  if g.get("year_start") is not None else None,
            "y1": (int(g["year_end"])
                   if g.get("year_end") is not None else None),
            "confidence": g.get("confidence"),
            "check_me": bool(g.get("check_me")),
            "member_model_names": [
                m for m in (g.get("member_model_names") or [])
            ],
            "declared_overlaps": g.get("overlap_years") or [],
        })

    # 1. Coverage: every EPA model year in the family's range
    # must land in >=1 generation.
    y_min = prompt_record["year_min"]
    y_max = prompt_record["year_max"]
    for y in range(y_min, y_max + 1):
        covered = [g for g in gens_norm
                   if g["y0"] is not None and g["y0"] <= y
                   and (g["y1"] is None or y <= g["y1"])]
        if not covered:
            out["coverage_misses"].append(
                f"EPA MY {y} falls in no returned generation"
            )

    # 2. Undeclared overlaps: pair-wise interval intersection
    # not already in either side's declared_overlaps.
    def _has_declared(a, b, y):
        for o in a["declared_overlaps"]:
            if o.get("year") == y:
                return True
        for o in b["declared_overlaps"]:
            if o.get("year") == y:
                return True
        return False
    for i in range(len(gens_norm)):
        for j in range(i + 1, len(gens_norm)):
            a, b = gens_norm[i], gens_norm[j]
            if a["y0"] is None or b["y0"] is None:
                continue
            lo = max(a["y0"], b["y0"])
            hi_a = a["y1"] if a["y1"] is not None else 9999
            hi_b = b["y1"] if b["y1"] is not None else 9999
            hi = min(hi_a, hi_b)
            for y in range(lo, hi + 1):
                if y_min <= y <= y_max and not _has_declared(
                        a, b, y):
                    out["undeclared_overlaps"].append(
                        f"MY {y}: {a['code']} ({a['y0']}-"
                        f"{a['y1']}) overlaps {b['code']} "
                        f"({b['y0']}-{b['y1']})"
                    )

    # 3. confidence / check_me.
    for g in gens_norm:
        if g["confidence"] != "high" or g["check_me"]:
            out["low_or_check_me"].append(
                f"{g['code']} ({g['name']}): confidence="
                f"{g['confidence']}, check_me={g['check_me']}"
            )

    # 4. EPA engine-set break years vs generation boundaries.
    # prompt_record["engine_set_changes"] is a list of strings
    # like "engine-set change at MY 2008: added [...]".
    def _gen_for_year(y: int) -> dict | None:
        for g in gens_norm:
            if g["y0"] is None:
                continue
            if g["y0"] <= y and (g["y1"] is None or y <= g["y1"]):
                return g
        return None

    break_years: list[int] = []
    for s in prompt_record.get("engine_set_changes", []):
        m = re.match(r"engine-set change at MY (\d+):", s)
        if m:
            break_years.append(int(m.group(1)))
    # 4a. engine-set break in a year the AI calls mid-generation
    # (i.e. the preceding year is in the same AI generation).
    for y in break_years:
        g_now = _gen_for_year(y)
        g_prev = _gen_for_year(y - 1)
        if (g_now is not None and g_prev is not None
                and g_now["code"] == g_prev["code"]):
            out["engine_set_breaks_mid_generation"].append(
                f"MY {y}: EPA engine-set changed but AI says "
                f"still in {g_now['code']}"
            )
    # 4b. new AI generation with no engine break at its
    # year_start (weak signal).
    for g in gens_norm:
        y0 = g["y0"]
        if y0 is None or y0 <= y_min:
            continue
        if y0 not in break_years:
            out["ai_generations_without_engine_break"].append(
                f"gen {g['code']} starts MY {y0} but no EPA "
                "engine-set change that year"
            )

    # 5. Member placement — "unresolved" top-level AND any
    # EPA member name that doesn't appear in any generation's
    # member_model_names.
    out["unresolved_member_names"] = list(
        parsed.get("unresolved_member_names") or []
    )
    appearance: dict[str, int] = {m: 0 for m in
                                   prompt_record["member_model_names"]}
    for g in gens_norm:
        for m in g["member_model_names"]:
            if m in appearance:
                appearance[m] += 1
    for m, n in appearance.items():
        if n == 0:
            out["member_placement_misses"].append(
                f"{m!r}: placed in 0 generations (should be "
                ">= 1)"
            )
    return out


def report_family(make_norm: str, base_model: str,
                   response_path: Path) -> None:
    rec = load_prompt_record(make_norm, base_model)
    if rec is None:
        print(f"no prompt record for {make_norm}/{base_model}")
        return
    r = load_response(response_path)
    cost = compute_cost(r["usage"], r["web_search_requests"])
    checks = run_free_checks(r["parsed"], rec)

    print(f"# Stage 2 pilot call: {make_norm} / {base_model}")
    print()
    print("## response.usage + cost")
    print(f"- model:                claude-haiku-5-5")
    print(f"- stop_reason:          {r['stop_reason']}")
    print(f"- pause_continues:      {r['pause_continues']}")
    print(f"- input_tokens:         {cost['input_tokens']:,}")
    print(f"- output_tokens:        {cost['output_tokens']:,} "
          f"(thinking: {cost['thinking_tokens']:,})")
    print(f"- web_search_requests:  "
          f"{cost['web_search_requests']}")
    print(f"- cost_input:           "
          f"${cost['cost_input']:.6f} @ ${INPUT_PRICE_PER_M}/1M")
    print(f"- cost_output:          "
          f"${cost['cost_output']:.6f} @ ${OUTPUT_PRICE_PER_M}/1M")
    print(f"- cost_web_search:      "
          f"${cost['cost_web_search']:.6f} @ "
          f"${WEB_SEARCH_PRICE_PER_K}/1K searches")
    print(f"- **cost_total**:       "
          f"**${cost['cost_total']:.6f}**")
    print()
    print("## Parsed JSON")
    if r["parsed"] is None:
        print("(parse failed)")
    else:
        print("```json")
        print(json.dumps(r["parsed"], indent=2,
                          ensure_ascii=False))
        print("```")
    print()
    print("## Free-check findings")
    for k, v in checks.items():
        print(f"### {k} ({len(v)})")
        if not v:
            print("- (none)")
        else:
            for item in v:
                print(f"- {item}")
        print()


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("usage: stage2_review.py MAKE_NORM base_model "
              "[response_path]", file=sys.stderr)
        raise SystemExit(1)
    mk = sys.argv[1]
    bm = sys.argv[2]
    if len(sys.argv) >= 4:
        rp = Path(sys.argv[3])
    else:
        safe = re.sub(r"[^A-Za-z0-9]+", "_", f"{mk}__{bm}")
        rp = STAGE2_DIR / "responses" / f"{safe}.json"
    report_family(mk, bm, rp)
