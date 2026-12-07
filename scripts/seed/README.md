# Seed Build scripts

Stages for `docs/specs/seed-build.md` (D60-D63). Every runner
defaults to `--dry-run`. No live call fires without Max's
go-ahead.

## Stage 1a: families + over-merge audit (free, offline)

Group 2000+ EPA backbone rows into `(make, base_model)`
families and flag families that span more than one body group
or size class.

```
.venv/Scripts/python.exe -m scripts.seed.families
```

Reads `outputs/spike-4/backbone.csv` (gitignored; produced by
Spike 4). Writes:

- `outputs/seed/families.csv` - one row per family, with member
  model names, row count, year range, body groups, size
  classes, over-merge flag.
- `outputs/seed/review/family_overmerge.csv` - every flagged
  family, no splits proposed.
- `outputs/seed/review/family_overmerge_summary.md` - counts
  and the 15 families with the most distinct body groups.

## Stage 1b: apply family over-merge decisions (free, offline)

Translates each `rows_selector` in
`data/seed/family_overmerge_decisions.csv` into an exact
(model_raw, year) rule, validates uniqueness (zero-match or
double-match aborts), applies splits / merges / exclusions, and
rebuilds the family set.

```
.venv/Scripts/python.exe -m scripts.seed.apply_decisions
```

Default is offline, no live calls. Decision 33a
(Nissan Rogue Sport -> Rogue) is pending Max's confirmation and
runs only behind `--apply-rogue-sport-merge`. Writes:

- `outputs/seed/review/decision_rules.md` - every decision row
  with its plain-language selector and the exact Python rule.
- `outputs/seed/review/decision_matches.csv` - matched row count,
  distinct model names, year range per decision row.
- `outputs/seed/review/decision_to_review.csv` - rows parked for
  review (not placed in any family).
- `outputs/seed/review/decision_excluded.csv` - rows removed by
  `exclude_rows`.
- `outputs/seed/families_adjusted.csv` - families after decisions
  applied, with `changed_from` for rows gained or lost.
- `outputs/seed/review/families_changed.md` - before/after count
  and every changed family.

## Stage 1c: vPIC model lookup (free, live network at 1 s spacing)

One call per EPA make to NHTSA vPIC's year-less
`GetModelsForMakeId/{makeId}` (86 calls; AllMakes resolves the
Make_ID once). No API key. Raw JSON cached under
`outputs/seed/vpic/` (gitignored). Matches vPIC model names
against `outputs/seed/families_adjusted.csv`; only exact
normalized matches are auto-accepted. Prefix / token matches go
to the candidates file, never auto-accepted.

```
.venv/Scripts/python.exe -m scripts.seed.vpic_lookup --live
```

Default (no `--live`) reads the cache only and aborts if any
file is missing. Matches against the FINAL family set
(output of Stage 1c under-merge, below). Match tiers, in
order (first hit wins):

1. `exact_model_raw` - vPIC model name exact-normalized equals
   an EPA `model_raw`, and every such row maps to a single
   final `base_model` (e.g. vPIC "M3" -> EPA 3 Series).
2. `model_raw_stripped` - vPIC model name equals an EPA
   `model_raw` after stripping body and drivetrain words
   from the EPA side (Coupe, Convertible, Gran Coupe, Sedan,
   Wagon, Cabriolet, Roadster, Spider, Hatchback, xDrive,
   sDrive, quattro, 4matic, AWD, FWD, RWD, 2WD, 4WD). Auto-
   accept only when all stripped hits map to one family
   (e.g. vPIC "428i" -> EPA model_raw "428i Coupe"/"428i
   Convertible"/"428i Gran Coupe"/"428i xDrive Coupe" all
   in 4 Series). Covers the BMW 4/8 Series naming gap.
3. `exact_normalized` - vPIC model name equals a final
   `base_model`.
4. `exact_alias` - vPIC model name equals a `vpic_alias`
   recorded on a family in `data/seed/family_undermerge_decisions.csv`
   (e.g. vPIC "Mazda3" -> EPA family `3`, vPIC "EQE-Class Sedan"
   -> EPA family `EQE`).
5. `prefix` / `token_overlap` - never auto-accepted; go to
   the candidates file.
6. `model_raw_ambiguous`, `model_raw_stripped_ambiguous` -
   the vPIC name matches EPA model_raws that span more than
   one final family; candidates.

Writes:

- `outputs/seed/review/vpic_family_matches.csv` - tiers 1-2
  only (auto-accepted); `match_tier` on every row.
- `outputs/seed/review/vpic_family_candidates.csv` - tiers 3
  and 4 (prefix, token_overlap, model_raw_ambiguous).
- `outputs/seed/review/vpic_family_unmatched_no_epa.csv` -
  vPIC model names that appear nowhere in EPA model_raw or
  adjusted base_model for the make.
- `outputs/seed/review/vpic_family_unmatched_other.csv` -
  vPIC model names that appear in EPA under a different
  adjusted family.
- `outputs/seed/review/vpic_make_candidates.csv` - make-name
  candidates for EPA makes with no exact vPIC Make_Name match
  and no entry in `data/seed/vpic_make_map.csv` yet (prefix /
  token / cross_make rules). **Not auto-accepted**; Max
  approves in the map file before any follow-up model fetch.
- `outputs/seed/review/vpic_run_log.md` - EPA make -> vPIC
  Make_ID map, unresolved EPA makes, model count per make.
- `outputs/seed/review/vpic_coverage_report.md` - families
  with at least one auto-accepted match, before vs after.

Approved make mappings go in `data/seed/vpic_make_map.csv`
(append-only). Each row says which vPIC Make_ID handles a
previously-unresolved EPA make plus an optional model filter
(`all`, `name_exact=X`, `name_prefix=X`, `name_contains=X`,
`none`) and an optional `strip_prefix` to normalize the
Model_Name for matching. Example: SCION routes to Toyota
Make_ID=448 with `name_prefix=Scion ` and `strip_prefix=Scion `
so matching sees "xA", "tC", "FR-S" against the SCION EPA
families.

## Stage 1c under-merge gate (free, offline)

Applies `data/seed/family_undermerge_decisions.csv` (D65) on
top of the Stage 1b adjusted view and rebuilds the final
family set. Mirror safety rules of the Stage 1b gate: every
non-keep/alias/check decision row must match at least one EPA
family, no EPA row may be moved twice, and the Porsche 718
split is required to cover every 718 row (or abort).

```
.venv/Scripts/python.exe -m scripts.seed.apply_undermerge
```

Actions:

- `merge`: all rows of the family move to `target_family`
  (cross-make targets supported: BMW ALPINA -> BMW; VPG ->
  MOBILITY VENTURES LLC). New target names are expected.
  Metris sub-exclude: on the Metris Cargo merge, rows whose
  `model_raw` contains "US Postal" are dropped, logged.
- `split`: row-level matcher per rule (Porsche 718 only).
  "718 Boxster*" or "718 Spyder*" -> Boxster; "718 Cayman*"
  or "718 GT4 RS" -> Cayman. Any 718 row matching neither
  aborts.
- `alias`: keep the family, record `vpic_alias` in
  `outputs/seed/review/vpic_family_aliases.csv`. Blank alias
  asserts the family name already matches a vPIC Model_Name
  by normalized compare; rows that fail that check go to
  `outputs/seed/review/undermerge_alias_warnings.md`.
- `exclude`: drop every row in the family, log them.
- `review`: drop rows from the family set, add to the review
  file.
- `check`: no action; emit a report for the vPIC naming gap.

Writes:

- `outputs/seed/families_final.csv` - post over+under merge
  family view (same columns as families_adjusted.csv plus
  `vpic_aliases`).
- `outputs/seed/review/undermerge_rules.md` - every decision
  row with its action and the exact rule the code uses.
- `outputs/seed/review/undermerge_matches.csv` - matched row
  count per decision row (merge, split).
- `outputs/seed/review/undermerge_to_review.csv` - rows
  parked for review.
- `outputs/seed/review/undermerge_excluded.csv` - rows
  excluded (plus the Metris US Postal sub-exclude).
- `outputs/seed/review/undermerge_check.md` - check report
  for BMW 4 Series / 8 Series (vPIC naming gap).
- `outputs/seed/review/vpic_family_aliases.csv` - alias rows
  (consumed by Stage 1c vPIC matching as the `exact_alias`
  tier).

## Stage 1c under-merge review (offline)

Mirror of the Stage 1a over-merge audit. EPA sometimes splits
one real model across several `base_model` families (Porsche
911 across Carrera / Turbo / Targa / GT3; Lexus IS F vs IS;
Mazda Speed 3 vs 3; Toyota GR Supra vs Supra; Mazda MX-5 Miata
vs MX-5). Lists each uncovered family (no accepted vPIC match)
with `year_max >= 2000` along with nearby candidates it might
really belong to. Evidence only; nothing proposed.

```
.venv/Scripts/python.exe -m scripts.seed.undermerge
```

Writes:

- `outputs/seed/review/family_undermerge.csv` - one row per
  candidate, grouped by make with priority makes first
  (Porsche, Ferrari, McLaren, Mercedes-Benz, Mazda, Lexus,
  Toyota). Candidate types: `vpic_model` (a vPIC Model_Name
  for the make, after the make-map filter) and `other_family`
  (another EPA family in the same make). Match rules:
  `prefix` or `token`. Tokens include digit-only single
  chars so Mazda `3` / `6` count as evidence.
- `outputs/seed/review/family_undermerge_summary.md` - total
  uncovered families (year_max >= 2000); counts per make,
  split into with-candidates and true orphans (orphans are
  not listed in the CSV).

## Stage 1d: Marketcheck taxonomy alignment (live; preflight landed)

Per D61 and the seed-build spec: for each make with seeded
families, compare the family names with Marketcheck's model
vocabulary. Marketcheck's `v2/specs/car/terms` (Taxonomy
Facets) returns `{"model": [model_name, ...]}` filtered by
`make=<slug>`, independent of current inventory.

```
.venv/Scripts/python.exe -m scripts.seed.marketcheck_preflight --live
```

The preflight is one live call for one make (default `bmw`).
Counts against the shared Marketcheck budget (25/day,
400/month) at `outputs/budget/marketcheck.json`. The URL is
never logged (`api_key=` is a query parameter); only the
endpoint path + status print. Raw response saves to
`outputs/seed/marketcheck/preflight_<make>_<utc stamp>.json`
(gitignored).

Rest of the batch runs through `scripts/seed/marketcheck_vocab.py`
at <=20 calls/day:

```
.venv/Scripts/python.exe -m scripts.seed.marketcheck_vocab --live --max-calls 19
```

Per-make raw responses save to
`outputs/seed/marketcheck/terms_<slug>.json` (gitignored).
Note: the preflight-era URL (`field=model`) capped at 20
results; the batch runner uses `field=model|0|1000` and
treats any cached response that returned exactly 20 names
as stale so it refetches on the next `--live` run.

Before the first batch, resolve each EPA make to
Marketcheck's canonical make string by running
`scripts/seed/marketcheck_make_probe.py --live` once. It
fetches `field=make|0|1000` on the Taxonomy Facets endpoint
and saves the whole list (66 makes) to
`outputs/seed/marketcheck/makes.json` (gitignored). The
batch runner uses that list to pick the exact value for
`make=<...>` (e.g. `Alfa Romeo`, `Mercedes-Benz`, `INEOS`)
and marks any EPA make with no match as "not in
Marketcheck" without firing a call. Common EPA suffixes
`Automotive`, `Automobile`, `LLC`, etc. are stripped before
matching so `McLaren Automotive` resolves to MC `McLaren`
and `INEOS Automotive` resolves to MC `INEOS`.

The runner classifies each family against its make's
Marketcheck vocabulary, using the aliases Max recorded in
`outputs/seed/review/vpic_family_aliases.csv`:

- **exact**     family's `base_model` matches a Marketcheck
                model exactly (normalized)
- **aliased**   a `vpic_alias` on the family matches instead
- **unmatched** neither

Writes:

- `outputs/seed/review/family_marketcheck.csv` - one row per
  family under a processed make, with the Marketcheck model
  count for the make, the status, the matched name and the
  aliases tried.
- `outputs/seed/review/family_marketcheck_summary.md` - per
  make counts, truncated-cache list, not-yet-processed
  makes for the next batch.

## Stage 2: AI generations (dry-run only; D62)

```
.venv/Scripts/python.exe -m scripts.seed.stage2_generations
```

One call per family at the family grain (D62). Prompt built
from the `aiGen.ts` rules rewritten at the family level:
family name, EPA member model_raws, first / last EPA model
year; return every US generation with US model-year ranges,
the model's own chassis code, name, facelift phases, variant
chassis codes (D45: E92 coupe is `chassis_code` on a
variant, not a separate generation), confidence, citations,
notes.

Dry-run (default) prints the plan and the pilot prompt list.
No Anthropic calls fire. Pilot = families containing a Spike
4 truth car (D62's "pilot on the truth families before the
full run"), by base_model match or truth-model space-
delimited prefix on member names. Current counts: 840
families total, 39 pilot. Writes:

- `outputs/seed/review/stage2_plan.md` - counts, budget
  plan, normal-form rules, free-check list, pilot families
  with per-family engine-break counts.
- `outputs/seed/stage2/pilot_prompts.jsonl` - one record per
  pilot family: family key, year range, member model_raws,
  engine-set change years (free-check 4 input), system +
  prompt. (Gitignored.)
- `outputs/seed/stage2/all_prompts.jsonl` - same for every
  family. (Gitignored.)

Normal-form rules for generation codes
(`scripts/seed/normal_form.py`, tested at
`scripts/seed/tests/test_normal_form.py`):
- trim + collapse internal whitespace;
- Mk-forms ("Mark 7", "MK 7", "mk7", "MkVII") -> "Mk<N>";
- ordinal spellings ("First gen", "Gen 1", "Generation 1",
  "1st Generation") -> "<ordinal> gen" ("1st gen");
- chassis codes like `E46`, `S197`, `FL5`, `F30`, `G20`:
  letters uppercased, no space; pure digits ("987") kept.

Free checks (no calls, review-only) listed in the plan: EPA
model year coverage, undeclared overlaps, confidence /
`check_me`, EPA engine-set change disagreements. Supabase
reconciliation is explicitly deferred to the loader
migration commit.

### Stage 2 live wiring (committed; no run yet)

The runner's `--live` is wired to the seed-local Anthropic
budget counter in `scripts/seed/_budget.py`. Defaults:
60 calls/day, 1500 calls/month, overridable via
`SEED_ANTHROPIC_DAILY` / `SEED_ANTHROPIC_MONTHLY` in the
environment. Counter persists to
`outputs/budget/seed_anthropic.json`.

`--live` alone shows the plan (records available, how many
already completed, how many would be called) and exits.
`--live --go` is the explicit second switch to fire. Options:

- `--scope pilot` (default) reads `pilot_prompts.jsonl`;
  `--scope all` reads `all_prompts.jsonl`.
- `--max-calls N` stops after N calls this run.

Run shape (when Max approves a budget for it):
- reserves one seed-local slot before every call;
- model `claude-haiku-5-5`, same web_search tool as
  `aiGen.ts`, `max_tokens=4000` (family-level answers are
  longer than per-car);
- `pause_turn` responses continue up to 3 times;
- every raw response + `response.usage` writes to
  `outputs/seed/stage2/responses/<MAKE>__<family>.json`
  BEFORE the next call;
- `outputs/seed/stage2/completed.jsonl` is append-only and
  acts as the resume state - a stopped run skips keys
  already in it.

No live Anthropic call has fired yet.

## Next stages

- Stage 2 live pilot: the 39 pilot calls once Max approves
  a seed-local Anthropic budget.
- Stage 3: AI engines (D63).
- Stage 4: special trims.
- Stage 5: migration (DDL only) + TypeScript loader.

Stage 2 is gated on Stage 1b's outputs above. See
`outputs/seed/PLAN.md` for the full commit plan.
