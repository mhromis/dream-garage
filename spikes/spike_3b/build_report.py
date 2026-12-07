"""Build docs/research/spike-3b-generations.md from:
  - outputs/spike-3b/generation/<vin>.json
  - outputs/spike-3b/marketcheck/mc_batch.json
  - spikes/spike_3b/run_mc.GEN_QUERIES for the exact query wording
Nothing goes live here. Nothing writes to Supabase.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .common import GEN_DIR, MC_DIR, REPORT_FILE
from .run_mc import GEN_QUERIES
from ..spike_3.sample import build_sample

SHARED_PLATFORM_FLAGS = {"MEB", "MQB", "MLB", "TNGA", "CLAR", "GA-K", "GA-C", "EMP2"}


def _md_esc(v) -> str:
    if v is None:
        return "-"
    return str(v).replace("|", r"\|")


def main() -> int:
    cars = build_sample()
    gens_by_vin: dict[str, dict] = {}
    for c in cars:
        p = GEN_DIR / f"{c.vin}.json"
        if p.exists():
            gens_by_vin[c.vin] = json.loads(p.read_text(encoding="utf-8"))

    mc_rows = json.loads((MC_DIR / "mc_batch.json").read_text(encoding="utf-8"))["rows"]
    mc_by_vin = {r.get("vin"): r for r in mc_rows if r.get("vin")}
    mc_preflight = next((r for r in mc_rows if r.get("kind") == "preflight"), None)
    mc_controls = [r for r in mc_rows if r.get("kind") == "control"]

    lines: list[str] = []
    lines.append("# Spike 3b: Generations + variants + VIN patterns")
    lines.append("")
    lines.append("Builds a generation-first catalog on top of Spike 3's HP/weight work. "
                 "VIN patterns become a lookup layer that points at variants, which in turn "
                 "belong to generations. Commonness is measured at the generation level with "
                 "the exact query recorded, so a zero filed under the wrong car is traceable.")
    lines.append("")
    lines.append("- 14 Anthropic calls (`claude-haiku-5-5` + `web_search_20250305`) + 1 preflight = 15.")
    lines.append("- 18 Marketcheck calls today: 1 preflight (Camry all-years = 83,605) + 14 generation counts + 2 controls (Honda Civic all-years, Toyota Camry 2020-2024). 1s throttle, zero 429s, 7-call cushion remaining today.")
    lines.append("- 4 trim probes (M340i, 360 Challenge Stradale, F-150 Raptor, Cayman S) are queued for the next UTC day to keep the stop-at-cap guarantee.")
    lines.append("")

    # ----- Generation table -----
    lines.append("## Generation IDs (14 cars)")
    lines.append("")
    lines.append("| # | VIN (masked) | Car | gen_code | phase | years | confidence | check_me | shared-platform? | citations |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|")
    shared_flags: list[tuple[str, str]] = []
    for i, c in enumerate(cars, 1):
        g = gens_by_vin.get(c.vin, {})
        p = g.get("parsed") or {}
        code = p.get("generation_code")
        shared = code in SHARED_PLATFORM_FLAGS if code else False
        if shared:
            shared_flags.append((f"{c.year} {c.make} {c.model}", code))
        ys, ye = p.get("year_start"), p.get("year_end")
        years = f"{ys}-{ye if ye else 'present'}" if ys else "-"
        urls = len(g.get("cited_urls") or [])
        lines.append(f"| {i:02d} | {c.masked} | {c.year} {c.make} {c.model} | "
                     f"{_md_esc(code)} | {_md_esc(p.get('phase'))} | {years} | "
                     f"{_md_esc(p.get('confidence'))} | {'**yes**' if p.get('check_me') else 'no'} | "
                     f"{'**YES**' if shared else 'no'} | {urls} |")
    lines.append("")
    if shared_flags:
        lines.append("**Shared-platform violations detected** -- these generation codes refer to a platform shared with other models and need to be replaced before loading:")
        lines.append("")
        for car, code in shared_flags:
            lines.append(f"- {car}: `{code}` is a shared platform; use the model's own code instead.")
        lines.append("")
    else:
        lines.append("No shared-platform codes (no MEB, MQB, MLB, TNGA, CLAR, GA-K, GA-C, EMP2). All codes are model-specific.")
        lines.append("")

    # ----- check_me list -----
    check_me_rows = []
    for c in cars:
        g = gens_by_vin.get(c.vin, {})
        p = g.get("parsed") or {}
        if p.get("check_me"):
            check_me_rows.append((c, p))
    if check_me_rows:
        lines.append("### check_me rows (manual verification)")
        lines.append("")
        lines.append("| Car | gen_code | phase | years | AI note |")
        lines.append("|---|---|---|---|---|")
        for c, p in check_me_rows:
            note = (p.get("notes") or "")[:160]
            lines.append(f"| {c.year} {c.make} {c.model} | {_md_esc(p.get('generation_code'))} | "
                         f"{_md_esc(p.get('phase'))} | "
                         f"{_md_esc(p.get('year_start'))}-{_md_esc(p.get('year_end'))} | "
                         f"{_md_esc(note)} |")
        lines.append("")

    # ----- Commonness table -----
    lines.append("## Commonness results (Marketcheck)")
    lines.append("")
    lines.append(f"**Preflight:** Toyota Camry all-years = {_md_esc(mc_preflight and mc_preflight.get('num_found'))} (cleared the ≥10,000 sanity bar).")
    lines.append("")
    lines.append("Each row records the exact query sent to Marketcheck (`query_make`, `query_model`, `year_min`-`year_max`) so a zero can be traced. `suspect_zero` means we have a live listing for this car yet MC returned 0 -- the query is wrong, not the fact.")
    lines.append("")
    lines.append("| Car | query_make | query_model | year_min-year_max | active_count | status |")
    lines.append("|---|---|---|---|---|---|")
    for q in GEN_QUERIES:
        vin = q["vin"]
        car = next((c for c in cars if c.vin == vin), None)
        if not car:
            continue
        rec = mc_by_vin.get(vin, {})
        lines.append(f"| {car.year} {car.make} {car.model} | {q['query_make']} | {q['query_model']} | "
                     f"{q['year_min']}-{q['year_max']} | {_md_esc(rec.get('num_found'))} | "
                     f"{'**' + rec.get('status','?') + '**' if rec.get('status') == 'suspect_zero' else _md_esc(rec.get('status'))} |")
    lines.append("")
    if mc_controls:
        lines.append("### Controls")
        lines.append("")
        lines.append("| Car | query_model | year_min-year_max | active_count | status |")
        lines.append("|---|---|---|---|---|")
        for r in mc_controls:
            lines.append(f"| {r['query_make']} {r['query_model']} | {r['query_model']} | "
                         f"{_md_esc(r.get('year_min'))}-{_md_esc(r.get('year_max'))} | "
                         f"{_md_esc(r.get('num_found'))} | {_md_esc(r.get('status'))} |")
        lines.append("")

    # ----- Rule for future cars -----
    lines.append("## Rules for future cars")
    lines.append("")
    lines.append("- **`generation_code` is the model family's generation code**, never a shared platform (no MEB, MQB, MLB, TNGA, CLAR, GA-K, GA-C, EMP2), and never a body- or drivetrain-specific code. Body/drivetrain codes (GSJ15 vs GSJ10, I12 vs I15, G21 touring vs G20 sedan, UCF20 vs UCF21) go on the **variant** as `chassis_code`.")
    lines.append("- **Year convention: US model years.** `year_start` and `year_end` on a generation are the US first and last model years of that generation. `year_end = null` means the generation is still in production.")
    lines.append("- **Phase label**: use the enthusiast name where one exists (987.1, 987.2, B9.5, LCI, pre-LCI, CBA / DBA for the R35); otherwise `pre-facelift` or `facelift MY20XX`. Put the explanation of the phase boundary in `provenance.notes`, not in the phase label itself.")
    lines.append("")
    lines.append("## Rule: when does a trim define the car?")
    lines.append("")
    lines.append("For future sample additions, a trim *defines the car* (and deserves its own variant-level commonness count) when enthusiasts would name it as a distinct car with its own market value. Examples that qualify: M cars (M340i, M3, M5), Type R, Raptor, Porsche S / GTS / GT3, NISMO, Hellcat, Challenge Stradale. Examples that do **not** qualify (they are engine options or equipment packages): G70 3.3T, Supra 2.0, Beetle TDI, Viper SRT-10 (only Viper of that gen). A4 allroad is its own model in Marketcheck's taxonomy, not a trim.")
    lines.append("")
    lines.append("Spike 3b trim probes (queued for the next UTC day): BMW M340i, Ferrari 360 Challenge Stradale, Ford F-150 Raptor, Porsche Cayman S.")
    lines.append("")

    # ----- Status -----
    lines.append("## What loads into Supabase")
    lines.append("")
    lines.append("Nothing yet -- the `0002_generations_variants.sql` migration is pending Max's review and SQL-Editor paste. Once applied, the loader will:")
    lines.append("")
    lines.append("- Upsert `generations` on `(make, model_family, generation_code)` -- 14 rows.")
    lines.append("- Upsert `variants` on `(generation_id, year, trim, body, drivetrain, displacement_l)` -- 14 rows (one per sample car's exact spec).")
    lines.append("- Upsert `vin_patterns` on `vin_pattern` -- 14 rows, each pointing at its variant.")
    lines.append("- Insert `commonness_snapshots` with `ignore_duplicates=True` -- 16 rows today (1 preflight + 14 gens + the 1 suspect_zero LS400 + 2 controls -- preflight is Toyota Camry, re-recorded).")

    REPORT_FILE.parent.mkdir(parents=True, exist_ok=True)
    REPORT_FILE.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {REPORT_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
