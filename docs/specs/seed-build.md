# Seed Build, Part 1: build the catalog seed offline

**Status:** draft for Max's approval, Nov 17, 2026.
**Decisions:** D60, D61, D62, D63. Research: `docs/research/spike-4-catalog-seed.md`, `docs/research/generations-options.md`.

**Goal.** Build a catalog seed for model years 2000 and later from EPA's vehicle file. It has three layers: model families, generations, and engine ratings (horsepower by year and curb weight). Every value carries a source, and a review queue holds anything uncertain. The seed is built and checked offline, then loaded into Supabase.

**Part 2** (a separate spec, written after Part 1 lands) changes intake so the paste step reads the seed first, with the live vPIC/EPA/AI path as the fallback. Nothing in Part 1 changes intake.

---

## Why in two parts

Part 1 is a batch job with paid calls and a review step; Part 2 changes the live app. Splitting them keeps a bad seed out of the app until Max has reviewed it, and keeps the app change small.

---

## What gets built

### Stage 1: Families (free, offline)

- **Source:** EPA vehicle file, model years 2000+ (the Spike 4 backbone, re-parsed by the seed code, not read from `outputs/spike-4/`).
- **Family = make + EPA `baseModel`** (D61). For 2000+ that is 1,032 families, or 1,002 without families that only have cargo-van or special-purpose rows (exclude those).
- **Over-merge audit:** list every family whose rows span more than one body group (car, wagon, SUV, pickup, van, minivan, two-seater) or more than one EPA size class. About 100 families span body groups. Most are legitimate (A4 sedan and Avant), but some are not: BMW "M", Legacy/Outback, Impreza/Outback Sport. Write `review/family_overmerge.csv` with each family's member model names, row counts and classes. **Max or the lead chat decides splits.** Claude Code proposes nothing in that file.
- **vPIC lookup (D61):** built from data, with evidence counts. Use vPIC's free model lists per make (one request per make and year range, 1 s spacing) and match vPIC model names to EPA model names by normalized string, then to families. Every lookup row records the vPIC make and model, the family it maps to, the match rule used, and how many EPA rows support it. A vPIC model that maps to more than one family, or to none, goes to `review/vpic_family_unmatched.csv`. **No lookup row is typed by hand**; fixes go in the override file (below) with a reason.
- **Marketcheck alignment (D61):** for each make with seeded families (86 makes have 2000+ rows), compare family names with Marketcheck's model vocabulary. This needs live Marketcheck calls, so: dry run first, show the planned call count, and wait for Max's go-ahead. It stays inside the existing caps (25/day, 400/month) and may span several days. Check the facet endpoint against Marketcheck's current docs before the first call (CLAUDE.md 12a). Output: `review/family_marketcheck.csv` with family, Marketcheck model name(s), listing count, and match status (exact, alias, none).

### Stage 2: Generations (paid AI, D62)

- **One call per family**, using the existing generation-lookup rules in `web/src/lib/catalog/aiGen.ts`, rewritten as a family-level prompt:
  - give the family name, its EPA model names, and its first and last EPA model year;
  - return **every** generation sold in the US, with US model-year ranges, the model's own chassis code, generation name, facelift phases with their model years, confidence, citations and notes;
  - the prompt states that model years are US model years, not production years;
  - the prompt also states that body-specific codes (E92 coupe, G21 Touring) are `chassis_code` values on a variant, not separate generations (D45).
- **Normal form for codes** before insert: trim spaces, keep the manufacturer's case for real chassis codes ("E46", "S197", "FL5"), and normalize ordinals and "Mk" spellings to one form ("Mk7", "1st gen"). Write the rules down in the plan and test them.
- **Free checks** (no calls), each producing review rows, never fixes:
  1. every EPA model year of the family falls inside at least one generation;
  2. overlaps the AI did not declare;
  3. confidence below high, or `check_me`;
  4. an EPA engine-set change in a year the AI calls mid-generation, or a new AI generation with no engine change (weak signal; queues a look only);
  5. a generation code already in Supabase for that family under a different spelling or year range (reconcile with existing paste-created rows; don't delete or edit them, report them).
- **Row assignment:** every backbone row gets a generation. In an overlap year, body and engine decide; if they don't settle it, the row is marked `generation_ambiguous` and goes to review, **with no default** (D62).
- **Overrides:** `data/seed/generation_overrides.csv` is append-only, one row per fix, with a source URL and date. Overrides are applied after the AI output and win over it.

### Stage 3: Engine ratings (paid AI, D63)

- **Group** backbone rows by family + generation + engine fingerprint. The fingerprint is: displacement, cylinders, supercharger flag, turbo flag, EPA fuel/powertrain type (`atvType`), and the hybrid or EV marker. Engine descriptors (EPA `eng_dscr`) are kept on the rows but don't split groups unless the plan shows they separate real engines; report the effect either way.
- **One call per group**, built on the Spike 4 Step D prompt (`spikes/spike_4/step_d_ai.py`). The hint includes the family, generation code and name, model-year range, the engine fingerprint, and the transmissions and drivetrains EPA lists for the group. Ask for:
  - `hp_by_year`: base SAE net rating for this engine, per model year in the group's range;
  - `trims`: every trim that uses this engine, with its rating per year where it differs from the base (GT, Bullitt, Mach 1; GTI vs GTI with the performance package);
  - `torque_lb_ft` by year if found (store it; nothing uses it yet);
  - curb weight by body and drivetrain, as a range per combination;
  - `engine_configuration`, `aspiration`, engine code if commonly used;
  - for hybrids: `engine_hp` and `system_hp` separately; for EVs: `system_hp` only;
  - sources (up to 5 URLs) and confidence, per field group (hp, weight, trims).
- **Ambiguous hints (Spike 4 lesson):** when one family + generation + year has more than one fingerprint, each fingerprint is its own group and call. Never pick one silently. Groups that EPA itself collapses (the 2012 WRX and STI share one EPA row) are flagged `hint_ambiguous` and go to review.
- **TCL cross-check:** for each group and year, compare the AI base rating and every trim rating with the EPA Test Car List rated-hp values for the matching backbone rows. Set `tcl_concur` when any TCL value is within 2%, else `tcl_divergence`. Divergence is not an error (TCL is a certification figure), but divergence on a group with no trim explanation goes to review.
- **Weight cross-check:** compare each AI weight range with EPA equivalent test weight minus 300 lb for the matching rows. Report agreement; send gaps over 10% to review.

### Stage 4: Curated special trims (offline)

- `data/seed/special_trims.csv`, hand-maintained, one row per trim that the EPA backbone and the grouped call can't place cleanly. Examples include Boss 302 (filed as plain Mustang), Shelby GT500 2013 (filed under Mustang), 2013 Police Interceptor (no EPA row), and trims whose rating differs from the base on the same engine.
- **Seeded automatically from the `trims` field**: every trim with a rating different from its group's base becomes a candidate row, with its source URLs from the AI call. The lead chat and Max approve candidates; Claude Code doesn't edit approved rows.
- Columns: family, generation code, trim name as players would paste it, years, engine fingerprint, hp per year, weight range, source URLs, status (candidate / approved / rejected), note.

### Stage 5: Review queue and load

- One file per review kind under `outputs/seed/review/` plus a summary count table in `outputs/seed/review_summary.md`. Every review row says why it's there and which raw rows support it.
- **Load into Supabase only after Max approves the review summary.** The load is idempotent (upserts on unique keys), never deletes, and never edits `variants`, `variant_corrections` or existing `generations` rows. New tables are added by a migration Max pastes.

---

## Tables (migration 0008, shape to confirm in the plan)

| Table | Grain | Holds |
|---|---|---|
| `model_families` | make + EPA `baseModel` | display name, Marketcheck model name(s), over-merge status |
| `family_aliases` | vPIC make + model | family id, match rule, evidence count, source |
| `generations` (existing) | make + family + code | seed rows added with provenance `source: seed`; existing rows untouched |
| `generation_overrides` | one fix | append-only, source URL, date |
| `epa_vehicles` | EPA vehicle id | backbone fields kept raw next to normalized ones, mpg, family id, generation id or `generation_ambiguous` |
| `engine_ratings` | family + generation + fingerprint | `hp_by_year`, trims, weight by body/drivetrain, aspiration, configuration, `engine_hp` / `system_hp`, sources, confidence, `tcl_concur` / `tcl_divergence`, `hint_ambiguous`, model id, usage and cost per call |
| `special_trims` | trim + years | as in Stage 4 |

EPA data is public domain (D19, D43), so storing it is fine. No Marketcheck payloads are stored; only the matched model name and count go in `review/family_marketcheck.csv`, and that stays local.

**Not decided here, for the Part 2 spec:** whether `variants` rows are created on paste from the seed (recommended: yes, so trim stays vPIC's per D57 and there are no blank-trim variants) or pre-created.

---

## Pilot first (D62, D63)

Before any full run:

1. **Generation pilot:** run the family call on every family that contains a Spike 4 truth car. Score against `data/spike4/truth.csv`:
   - generation code after normal form;
   - start year within 1 year (truth rows that cite production years are scored separately and marked as such).
2. **Engine pilot:** run the grouped engine call on every group that contains a truth car, plus these traps:
   - every S550 Mustang 5.0 group (GT rating change, Bullitt, Mach 1);
   - S197 Mustang 5.0 (Boss 302);
   - every 6.2 V8 Camaro group in the 5th and 6th gens (SS manual vs automatic, 1LE, ZL1);
   - GTI and Golf R across Mk6, Mk7 and Mk8;
   - WRX and STI across both EPA naming eras.
3. **Score:**
   - hp within 2% per truth row, using the base rating or the matching trim rating;
   - compare with Spike 4 Step D's per-row results;
   - **drift** = a truth row Spike 4 got within 2% that the grouped call misses, or a year missing from `hp_by_year`. Report each drift row with the raw response.
4. **Cost:** log `response.usage` (input, output and web-search counts) for every call. Report the real cost per call and re-price both full runs.
5. **Cap:** 250 calls for the whole pilot. Dry run first (print every prompt, no calls), then one live call, show it and stop for review, then the rest with at least 1 s spacing.

**Go for the full run** when the generation code matches on at least 90% of truth rows, hp is within 2% on at least 95% of 2000+ truth rows (as in Spike 4), and every miss and drift row is explained. Groups that drift get per-year calls (D63); the plan states how many.

---

## Budget and safety

- **Anthropic:** the seed runner gets its own counter and caps, separate from the app's 100/day and 500/month, because the full run is several thousand calls. Max sets the caps after the pilot re-price. The runner stops at the cap and says so.
- Check the Anthropic docs for whether batch processing lowers the cost of these calls, including web search, and report what the docs say. Don't assume.
- Web search `max_uses` per call: state the value in the plan; the pilot reports whether fewer searches hurt accuracy, from at least 20 paired calls.
- **Marketcheck:** only the alignment step, inside existing caps, with Max's go-ahead.
- **vPIC and EPA:** free; 1 s spacing; honest user agent.
- The runner is resumable: every call result is written to disk (`outputs/seed/ai/`) before the next call, and a re-run skips groups that already have a good result.
- No spec number typed from memory anywhere: code, prompts, fixtures, tests or reports. Truth values come only from `truth.csv`.
- Keys from the environment only; never read `.env`; never log full request URLs.

---

## Files

```
scripts/seed/
  README.md          how to run each stage
  families.py        Stage 1 (families, over-merge audit, vPIC lookup)
  mc_align.py        Stage 1 Marketcheck alignment, --dry-run default
  generations.py     Stage 2, --dry-run default
  engines.py         Stage 3, --dry-run default
  special_trims.py   Stage 4 candidate builder
  checks.py          free checks and review files
  pilot_score.py     pilot scoring against truth
  load.py            Stage 5 loader, --dry-run default
data/seed/generation_overrides.csv
data/seed/special_trims.csv
data/seed/family_overrides.csv
supabase/migrations/0008_catalog_seed.sql
docs/research/seed-pilot.md   pilot report (committed)
```

Python, standard library + `requests` + `python-dotenv` + the Anthropic SDK if the plan explains it (Spike 4 precedent). Outputs under `outputs/seed/` are gitignored except the summary reports.

## Commit plan

1. Families, over-merge audit, vPIC lookup (free). Max reviews the review files.
2. Marketcheck alignment (after go-ahead).
3. Generation runner + checks; pilot dry run.
4. Engine runner + TCL and weight cross-checks; pilot dry run.
5. Pilot live (one call, stop, then the rest) and `docs/research/seed-pilot.md`. **Stop for Max: re-price and caps.**
6. Full generation run, then full engine run, each after Max's go-ahead.
7. Special-trim candidates and review summary.
8. Migration 0008 and loader; load after Max approves the review summary.

Plan before building. Diff summary before each push.

## Not in scope

Intake changes (Part 2), creating `variants` rows, pre-2000 cars, commonness snapshots, scoring changes, buying data, editing existing catalog rows.

## Things that might tempt Claude Code to overreach (don't)

- Don't fix review rows by hand or pick a default for ambiguous ones. A review row is a finding.
- Don't edit `truth.csv`, `special_trims.csv` approved rows, or any override row once written.
- Don't merge or split families without Max's decision.
- Don't build a general ETL framework. Plain scripts.
- Don't cite file lines, engine codes or explanations without the raw rows behind them.

## Questions to resolve in the plan

1. Exact fingerprint fields and whether `eng_dscr` splits real engines (show examples from raw rows).
2. How vPIC model lists are fetched (endpoint, years per request) and the normalization rules for matching.
3. Marketcheck endpoint and call count for alignment.
4. Code normal-form rules, with tests.
5. JSON shape for both AI responses, and how a malformed response is retried (once) and recorded.
6. Loader method: SQL generated for Max to paste, or a Python loader using a server key from the root `.env` (and whether that key exists there; don't open the file, ask Max).
