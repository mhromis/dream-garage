"""Stage 2 generation runner (per docs/specs/seed-build.md, D62).

Dry-run default. No Anthropic calls fire; this commit wires
the plan, the prompt builder, the pilot set (families
containing a Spike 4 truth car), and the free checks only.
Later commits add the live call path behind --live after Max
approves a budget for it.

Grain: ONE call per family. Prompt rewritten from
web/src/lib/catalog/aiGen.ts rules at the family level:
  - give family name, EPA member model names, first / last
    EPA model year;
  - return EVERY US generation sold, with US model-year
    ranges, the model's own chassis code, name, facelift
    phases with their model years, confidence, citations,
    notes;
  - state that model years are US model years, not production
    years;
  - state that body-specific codes (E92 coupe, G21 Touring)
    are chassis_code values on a variant, not separate
    generations (D45).
Placeholders in examples only; never in the prompt sent for
a real family.

Normal-form rules: scripts.seed.normal_form; tested at
scripts/seed/tests/test_normal_form.py.

Pilot: families that contain a Spike 4 truth car (D62
guidance "pilot on the truth families before the full run").
A family contains a truth car when at least one of its
member model_raws matches a truth row by (make_norm, model)
after the same `make_norm` normalization the backbone uses.

Outputs:
  - outputs/seed/review/stage2_plan.md
      counts, budget plan, normal-form rule table, free-check
      list, pilot family list and per-family prompt counts.
  - outputs/seed/stage2/pilot_prompts.jsonl
      one JSON record per pilot family (family key, prompt,
      inputs) so a later --live run reads this file instead
      of re-building.
  - outputs/seed/stage2/all_prompts.jsonl
      prompts for every family (840), for review and future
      resumable runs.

Run (dry-run, default):
  .venv/Scripts/python.exe -m scripts.seed.stage2_generations
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from scripts.seed.apply_undermerge import compute_final_assignments  # noqa: E402
from scripts.seed.normal_form import normal_form_report  # noqa: E402

BB = ROOT / "outputs" / "spike-4" / "backbone.csv"
FAMILIES_CSV = ROOT / "outputs" / "seed" / "families_final.csv"
TRUTH_CSV = ROOT / "data" / "spike4" / "truth.csv"

STAGE2_DIR = ROOT / "outputs" / "seed" / "stage2"
REVIEW_DIR = ROOT / "outputs" / "seed" / "review"
PLAN_MD = REVIEW_DIR / "stage2_plan.md"
PILOT_JSONL = STAGE2_DIR / "pilot_prompts.jsonl"
ALL_JSONL = STAGE2_DIR / "all_prompts.jsonl"
COMPLETED_JSONL = STAGE2_DIR / "completed.jsonl"
RESPONSES_DIR = STAGE2_DIR / "responses"

ANTHROPIC_MODEL = "claude-haiku-5-5"
# aiGen.ts and the Spike 4 Step D ran with `web_search_20250305`
# on Haiku. The newer 20260209 variant exists for Claude 4.6+
# models but the first Mustang call with that type returned
# `server_tool_use: null` (no searches fired); fall back to
# the type the Spike 4 runs already proved on Haiku.
WEB_SEARCH_TOOL_TYPE = os.environ.get(
    "SEED_WEB_SEARCH_TOOL_TYPE", "web_search_20250305"
)
# Family-level answers can carry 5+ generations with per-gen
# member lists and overlap arrays. First call hit 4000/4000
# output with 2493 thinking tokens; raise the ceiling so
# thinking + JSON both fit.
MAX_TOKENS = 8000
PAUSE_TURN_LIMIT = 3  # continue a paused response at most 3 times

SYSTEM = """You identify every US generation of a car family for an enthusiast catalog.

Rules:
- Return every generation of this family that OVERLAPS the family's EPA model-year range given in the user message. Skip generations that ended before the family's first EPA year or began after its last EPA year.
- `year_start` and `year_end` are US model years, NOT production years; `year_end` is null if the generation is still on sale.
- `chassis_code` is the model's own chassis / platform / production code as enthusiasts use it (examples: Porsche Cayman 987, 981, 982; BMW 3 Series E46, E90, F30, G20; Mazda Miata NA, NB, NC, ND; Toyota Supra A80, A90; Ford Mustang S197, S550, S650). Never a shared-platform code like MEB, MQB, TNGA, CLAR. If no common code exists, use an ordinal ("1st gen", "2nd gen").
- Body-specific codes (E92 coupe, G21 Touring) are `chassis_code` values on a variant, not separate generations (D45). Return them under the generation's main code, in `variant_chassis_codes` for the generation.
- `phases` lists facelift splits only, each with its own US model-year range (examples: 987.1 vs 987.2; E46 pre-LCI vs LCI; G20 pre-LCI vs LCI; LS 400 1997 vs 1998 facelift). Empty array if the generation has no facelift split.
- `generation_name` is a short human label ("987 Cayman", "E46 3 Series").
- `member_model_names` on each generation is the subset of the EPA member model names from the user message that belong to THAT generation. Every member listed in the user message must appear in AT LEAST ONE generation's `member_model_names`; a name may appear in several generations (long-running nameplates like GTI, Golf, Mustang, Civic, Prius span many generations - list each in every generation it belongs to). `unresolved_member_names` is ONLY for names you cannot place in any generation at all.
- `overlap_years` on each generation lists the US model years in which this generation's rows COULD overlap with another generation returned here (e.g. a cross-over year where two generations share showroom time), with a per-year note naming which generations share that year and, where known, which EPA member names fall on each side. Empty array if no overlap.
- `confidence`: "high" if an enthusiast reference or OEM source explicitly confirms the code and years; "medium" if inferred from year ranges; "low" if guessing.
- `check_me` = true ONLY when `confidence` is below "high" OR when you are unsure which generation a specific EPA model year or member name belongs to. Facelift boundaries alone do not set `check_me`.

Return ONE JSON object only (no prose, no markdown fences). The schema below uses placeholders inside quotes for clarity; in your actual response every `<year>` is a real INTEGER (e.g. 2006, not quoted) and every `year_end` is either an integer or `null`:
{"family": "<family name>", "generations": [{"chassis_code": "<code>", "generation_name": "<label>", "year_start": <year>, "year_end": <year>, "variant_chassis_codes": [{"code": "<code>", "note": "<=80 chars"}], "phases": [{"phase": "<phase>", "year_start": <year>, "year_end": <year>}], "member_model_names": ["<name>", "<name>"], "overlap_years": [{"year": <year>, "with_generation": "<code>", "note": "<=80 chars"}], "confidence": "high"|"medium"|"low", "check_me": false, "sources": [{"url": "<url>", "note": "<=80 chars"}], "notes": "<=200 chars"}], "unresolved_member_names": ["<name>"]}
"""


_NON_ALNUM = re.compile(r"[^A-Z0-9]+")


def norm(s: str) -> str:
    return _NON_ALNUM.sub("", (s or "").upper())


def load_families() -> list[dict]:
    with open(FAMILIES_CSV, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def load_backbone() -> list[dict]:
    with open(BB, encoding="utf-8", newline="") as f:
        return [r for r in csv.DictReader(f) if int(r["year"]) >= 2000]


def load_truth() -> list[dict]:
    if not TRUTH_CSV.exists():
        return []
    with open(TRUTH_CSV, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def build_family_views(
    backbone: list[dict], final: dict,
) -> dict[tuple[str, str], dict]:
    """Return {(make_norm, base_model): {year_min, year_max,
    member_model_names, rows, engine_fingerprints_by_year}}."""
    fams: dict[tuple[str, str], dict] = {}
    for r in backbone:
        a = final.get(r["epa_id"])
        if a is None:
            continue
        key = a
        f = fams.setdefault(key, {
            "make_norm": key[0], "base_model": key[1],
            "year_min": None, "year_max": None,
            "member_model_names": set(),
            "rows": [], "engine_sets_by_year": {},
        })
        yr = int(r["year"])
        f["year_min"] = yr if f["year_min"] is None else min(f["year_min"], yr)
        f["year_max"] = yr if f["year_max"] is None else max(f["year_max"], yr)
        model_raw = (r.get("model_raw") or "").strip()
        if model_raw:
            f["member_model_names"].add(model_raw)
        fp = (
            r.get("cylinders") or "", r.get("displacement_l") or "",
            r.get("s_charger") or "", r.get("t_charger") or "",
            r.get("atv_type") or "",
        )
        f["engine_sets_by_year"].setdefault(yr, set()).add(fp)
        f["rows"].append(r)
    return fams


def build_truth_make_model_set() -> set[tuple[str, str]]:
    truth = load_truth()
    out: set[tuple[str, str]] = set()
    for t in truth:
        make = (t.get("make") or "").upper()
        model = (t.get("model") or "").strip()
        if make and model:
            out.add((norm(make), model))
    return out


def pilot_family_keys(
    fams: dict[tuple[str, str], dict],
    truth_pairs: set[tuple[str, str]],
) -> list[tuple[str, str]]:
    """A family is 'pilot' if, for the same normalized make,
    the truth row's model matches by any of:
      - base_model equal (case-insensitive) to truth model
      - any member_model_raw equal (case-insensitive) to it
      - any member_model_raw starts with "<truth model> "
        (space-delimited prefix; catches "G70 AWD" vs "G70",
        "360 Modena/Spider" vs "360")
    """
    pilot: set[tuple[str, str]] = set()
    truth_by_make: dict[str, set[str]] = {}
    for mk, m in truth_pairs:
        truth_by_make.setdefault(mk, set()).add(m.lower())
    for key, f in fams.items():
        mk = key[0]
        wants = truth_by_make.get(mk, set())
        if not wants:
            continue
        bm_lower = key[1].lower()
        if bm_lower in wants:
            pilot.add(key)
            continue
        names_lower = [n.lower() for n in f["member_model_names"]]
        for want in wants:
            if want in names_lower:
                pilot.add(key)
                break
            prefix = want + " "
            if any(n.startswith(prefix) for n in names_lower):
                pilot.add(key)
                break
    return sorted(pilot)


def build_prompt(fam: dict) -> str:
    names = sorted(fam["member_model_names"])
    # Trim the list so no single prompt bloats; the full list
    # is at most a few hundred model_raws for a handful of
    # mega-families, but 60 is enough signal for the AI.
    shown = names[:60]
    omitted = len(names) - len(shown)
    tail = f" ... (+{omitted} more)" if omitted > 0 else ""
    joined = "; ".join(shown) + tail
    return (
        f"Family: {fam['base_model']}  (make: {fam['make_norm']})\n"
        f"EPA member model names: {joined}\n"
        f"EPA model year range (US, from backbone): "
        f"{fam['year_min']} - {fam['year_max']}\n\n"
        "Return only generations that OVERLAP this model-year "
        f"range ({fam['year_min']} - {fam['year_max']}). For "
        "each generation, include the subset of the EPA member "
        "names above that belong to it in "
        "`member_model_names`, and list any `overlap_years` "
        "with other generations returned here. Prefer OEM, "
        "press-kit and enthusiast references. Return JSON only."
    )


def free_checks(fam_key: tuple[str, str], fam: dict) -> list[str]:
    """The data-side free checks that run with or without the
    AI call: they describe engine-set breaks the AI should
    at least be able to see once we have its output.

    This dry-run emits each break so Max can sanity-check the
    'EPA engine-set change' free-check logic before any paid
    call."""
    years = sorted(fam["engine_sets_by_year"].keys())
    breaks: list[str] = []
    if not years:
        return breaks
    prev = fam["engine_sets_by_year"][years[0]]
    for y in years[1:]:
        cur = fam["engine_sets_by_year"][y]
        if cur != prev and cur - prev:
            breaks.append(
                f"engine-set change at MY {y}: added "
                f"{sorted({str(x) for x in (cur - prev)})}"
            )
        prev = cur
    return breaks


def write_jsonl(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def write_plan_md(
    total_families: int,
    pilot_keys: list[tuple[str, str]],
    engine_break_counts: dict[tuple[str, str], int],
) -> None:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    nf = normal_form_report()
    lines: list[str] = []
    lines.append("# Stage 2 (Generations) plan")
    lines.append("")
    lines.append(
        "Dry-run only. No Anthropic calls fired. Grain: ONE "
        "call per family (D62). Prompt built per family from "
        "the aiGen.ts rules rewritten at the family grain."
    )
    lines.append("")
    lines.append(f"Total families: **{total_families}**")
    lines.append(f"Pilot families (contain a Spike 4 truth car): "
                 f"**{len(pilot_keys)}**")
    lines.append(f"Pilot calls at 1/family: **{len(pilot_keys)}**")
    lines.append(f"Full-run calls (post-pilot, when Max approves): "
                 f"**{total_families}**")
    lines.append("")
    lines.append("## Normal-form rules for generation codes")
    for r in nf["rules"]:
        lines.append(f"- {r}")
    lines.append("")
    lines.append("## Normal-form rules for phases")
    for r in nf["phase_rules"]:
        lines.append(f"- {r}")
    lines.append("")
    lines.append("## Free checks (no calls, review-only)")
    lines.append("1. every EPA model year falls inside at least "
                 "one generation (checked after AI output)")
    lines.append("2. overlaps the AI did not declare "
                 "(checked after AI output)")
    lines.append("3. confidence < high or `check_me = true` "
                 "goes to review")
    lines.append("4. an EPA engine-set change in a year the AI "
                 "calls mid-generation, OR a new AI generation "
                 "with no EPA engine change (weak signal, queue "
                 "a look only)")
    lines.append("5. a generation code already in Supabase for "
                 "the family under a different spelling or year "
                 "range (not loaded now; scheduled for the "
                 "later migration commit)")
    lines.append("")
    lines.append("## Pilot families (Spike 4 truth)")
    lines.append("")
    lines.append("| make | family | engine-break years (EPA) |")
    lines.append("|---|---|---|")
    for key in pilot_keys:
        lines.append(
            f"| {key[0]} | {key[1]} | "
            f"{engine_break_counts.get(key, 0)} break(s) |"
        )
    lines.append("")
    lines.append(
        "Full family-level prompts for the pilot are written "
        "to `outputs/seed/stage2/pilot_prompts.jsonl`; prompts "
        "for all 840 families are at "
        "`outputs/seed/stage2/all_prompts.jsonl` (both "
        "gitignored)."
    )
    PLAN_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")


def load_completed() -> set[tuple[str, str]]:
    """Resumable state: which family keys have a stored response
    in completed.jsonl. A later --live run skips these."""
    if not COMPLETED_JSONL.exists():
        return set()
    out: set[tuple[str, str]] = set()
    for line in COMPLETED_JSONL.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            rec = json.loads(line)
            k = rec["family_key"]
            out.add((k["make_norm"], k["base_model"]))
        except Exception:
            continue
    return out


def _append_completed(record: dict) -> None:
    COMPLETED_JSONL.parent.mkdir(parents=True, exist_ok=True)
    with open(COMPLETED_JSONL, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def _response_path(key: tuple[str, str]) -> Path:
    safe = re.sub(r"[^A-Za-z0-9]+", "_", f"{key[0]}__{key[1]}")
    return RESPONSES_DIR / f"{safe}.json"


def call_anthropic(client, prompt: str, system: str) -> dict:
    """Wrapper around messages.create with pause_turn continue
    loop (max PAUSE_TURN_LIMIT). Returns a dict with raw text
    blocks, stop_reason, usage, citations. Safe to extend later
    (web search tool already attached)."""
    messages = [{"role": "user", "content": prompt}]
    turns_used = 0
    blocks: list = []
    last_usage = None
    last_stop = None
    while True:
        resp = client.messages.create(
            model=ANTHROPIC_MODEL,
            max_tokens=MAX_TOKENS,
            system=system,
            messages=messages,
            tools=[{"type": WEB_SEARCH_TOOL_TYPE,
                    "name": "web_search", "max_uses": 3}],
        )
        last_usage = getattr(resp, "usage", None)
        last_stop = getattr(resp, "stop_reason", None)
        blocks.extend(list(resp.content))
        if last_stop != "pause_turn" or turns_used >= PAUSE_TURN_LIMIT:
            break
        turns_used += 1
        # Continue: feed assistant's partial back as context.
        messages.append({"role": "assistant",
                          "content": list(resp.content)})
        messages.append({"role": "user",
                          "content": "continue"})
    # Serialize blocks to plain dicts for on-disk storage.
    serialized = []
    for b in blocks:
        bd = (b.model_dump() if hasattr(b, "model_dump")
              else getattr(b, "__dict__", {}))
        serialized.append(bd)
    return {
        "model": ANTHROPIC_MODEL,
        "stop_reason": last_stop,
        "usage": (last_usage.model_dump()
                   if hasattr(last_usage, "model_dump")
                   else None),
        "blocks": serialized,
        "pause_continues": turns_used,
    }


def run_live(records: list[dict], scope_label: str,
             max_calls: int | None) -> int:
    """Live loop. Reserves a seed-local Anthropic slot per
    call, writes raw response (with usage) BEFORE moving on,
    appends to completed.jsonl. Skips families already in
    completed.jsonl so a stopped run resumes exactly where it
    left off."""
    from scripts.seed._budget import status, try_reserve  # local
    try:
        import anthropic  # type: ignore
    except Exception as e:
        print(f"anthropic SDK missing: {e}", file=sys.stderr)
        return 2

    sys.path.insert(0, str(ROOT))
    from spikes.spike_3.common import load_web_env  # type: ignore
    env = load_web_env()
    key = env.get("ANTHROPIC_KEY")
    if not key:
        print("ANTHROPIC_KEY missing (web/.env.local); "
              "see aiGen.ts comment on key naming.",
              file=sys.stderr)
        return 3

    print(f"seed anthropic budget (before): "
          f"{status('anthropic')}")
    client = anthropic.Anthropic(api_key=key)
    RESPONSES_DIR.mkdir(parents=True, exist_ok=True)

    completed = load_completed()
    to_run = [r for r in records
              if (r["family_key"]["make_norm"],
                  r["family_key"]["base_model"]) not in completed]
    if max_calls is not None:
        to_run = to_run[:max_calls]
    print(f"{scope_label}: {len(records)} total, "
          f"{len(records) - len(to_run)} already done, "
          f"{len(to_run)} to call this run.")

    for i, rec in enumerate(to_run, 1):
        key_t = (rec["family_key"]["make_norm"],
                 rec["family_key"]["base_model"])
        ok, msg = try_reserve("anthropic")
        if not ok:
            print(f"budget refused: {msg}; stopping.",
                  file=sys.stderr)
            break
        print(f"[{i}/{len(to_run)}] calling for "
              f"{key_t[0]} / {key_t[1]} ...")
        try:
            out = call_anthropic(client, rec["prompt"],
                                  rec["system"])
        except Exception as e:
            print(f"  call failed: {type(e).__name__}",
                  file=sys.stderr)
            continue
        # Persist raw + usage BEFORE next call.
        rp = _response_path(key_t)
        rp.write_text(json.dumps(out, indent=2,
                                   ensure_ascii=False),
                       encoding="utf-8")
        _append_completed({
            "family_key": rec["family_key"],
            "response_path": str(rp.relative_to(ROOT)),
            "usage": out["usage"],
            "stop_reason": out["stop_reason"],
            "pause_continues": out["pause_continues"],
        })
    print(f"seed anthropic budget (after):  "
          f"{status('anthropic')}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true",
                    help="fire Anthropic calls. Reads the "
                         "jsonls built by a prior dry-run; "
                         "reserves a seed-local Anthropic slot "
                         "per call; writes raw response + usage "
                         "before the next call.")
    ap.add_argument("--scope", choices=("pilot", "all"),
                    default="pilot",
                    help="--live: which jsonl drives the run "
                         "(default pilot)")
    ap.add_argument("--max-calls", type=int, default=None,
                    help="--live: stop after N calls this run "
                         "(default: run until completed or "
                         "budget refuses)")
    ap.add_argument("--only", default=None,
                    help="--live: restrict the call set to a "
                         "single family, given as "
                         "'MAKE_NORM/base_model' "
                         "(e.g. 'FORD/Mustang')")
    ap.add_argument("--go", action="store_true",
                    help="--live safety switch: Max's explicit "
                         "go for the session. Without it, "
                         "--live reports the plan and exits.")
    ap.add_argument("--print-pilot", action="store_true",
                    help="dry-run: also print every pilot "
                         "prompt to stdout")
    args = ap.parse_args()

    if args.live:
        from scripts.seed._budget import status as _st  # local
        jsonl = PILOT_JSONL if args.scope == "pilot" else ALL_JSONL
        if not jsonl.exists():
            print(f"{jsonl} missing; run the dry-run first.",
                  file=sys.stderr)
            return 1
        records = [json.loads(l) for l in
                   jsonl.read_text(encoding="utf-8").splitlines()
                   if l.strip()]
        if args.only:
            if "/" not in args.only:
                print("--only expects 'MAKE_NORM/base_model'",
                      file=sys.stderr)
                return 1
            mk, bm = args.only.split("/", 1)
            records = [r for r in records
                       if r["family_key"]["make_norm"] == mk
                       and r["family_key"]["base_model"] == bm]
            if not records:
                print(f"--only {args.only!r}: no match in "
                      f"{jsonl.name}", file=sys.stderr)
                return 1
        print(f"seed anthropic budget (current): "
              f"{_st('anthropic')}")
        print(f"scope={args.scope}; records available: "
              f"{len(records)}")
        completed = load_completed()
        to_run = [
            r for r in records
            if (r["family_key"]["make_norm"],
                r["family_key"]["base_model"]) not in completed
        ]
        if args.max_calls is not None:
            planned = min(args.max_calls, len(to_run))
        else:
            planned = len(to_run)
        print(f"already completed: {len(records) - len(to_run)}; "
              f"would call: {planned}")
        if not args.go:
            print("--live without --go: plan shown, no calls fire. "
                  "Add --go after Max approves the budget for "
                  "this run.")
            return 0
        return run_live(records, args.scope, args.max_calls)

    backbone = load_backbone()
    final = compute_final_assignments()
    fams = build_family_views(backbone, final)
    truth = build_truth_make_model_set()
    pilot_keys = pilot_family_keys(fams, truth)

    pilot_records: list[dict] = []
    all_records: list[dict] = []
    engine_break_counts: dict[tuple[str, str], int] = {}
    for key in sorted(fams):
        f = fams[key]
        prompt = build_prompt(f)
        breaks = free_checks(key, f)
        engine_break_counts[key] = len(breaks)
        rec = {
            "family_key": {"make_norm": key[0],
                            "base_model": key[1]},
            "year_min": f["year_min"], "year_max": f["year_max"],
            "member_model_names": sorted(f["member_model_names"]),
            "engine_set_changes": breaks,
            "system": SYSTEM,
            "prompt": prompt,
        }
        all_records.append(rec)
        if key in pilot_keys:
            pilot_records.append(rec)

    STAGE2_DIR.mkdir(parents=True, exist_ok=True)
    write_jsonl(PILOT_JSONL, pilot_records)
    write_jsonl(ALL_JSONL, all_records)
    write_plan_md(len(fams), pilot_keys, engine_break_counts)

    print(f"Total families: {len(fams)}")
    print(f"Pilot families (Spike 4 truth): {len(pilot_keys)}")
    print(f"Pilot calls at 1/family: {len(pilot_keys)}")
    print(f"Full-run calls when approved: {len(fams)}")
    print(f"Written:")
    print(f"  {PLAN_MD.relative_to(ROOT)}")
    print(f"  {PILOT_JSONL.relative_to(ROOT)}  (gitignored)")
    print(f"  {ALL_JSONL.relative_to(ROOT)}  (gitignored)")

    if args.print_pilot:
        print()
        print("--- Pilot prompts ---")
        for rec in pilot_records:
            k = rec["family_key"]
            print()
            print(f"### {k['make_norm']} / {k['base_model']}")
            print(rec["prompt"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
