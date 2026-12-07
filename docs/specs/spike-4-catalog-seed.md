# Spike 4: Catalog Seed Feasibility

**Status:** approved by Max, Nov 17, 2026. Not started. Reopens D43's horsepower ruling (TCL tested again by bulk join). Step D (AI per engine rating, cap 80 calls) approved.

**Goal.** Find out whether the car catalog can be built ahead of time from bulk public data, instead of being assembled one paste at a time from vPIC, per-VIN EPA matching and AI estimates. Measure it on a hard test set built around trim families, where one model name covers very different engines and tunes across years. Recommend go or no-go, the sources, and a build plan.

This is research. Nothing is loaded into Supabase, no schema changes, no change to intake.

**Builds on:** Spike 3 (`docs/research/spike-3-catalog.md`), D43, D45, D52, D57.

---

## Why now

Ad hoc paste-time lookups keep producing wrong cars: the G8 GT stored as a 4.6L Base with V6 horsepower (D57), the Cayman S matched to Boxster S and Cayenne S rows (commit 12), the Raptor matched to a 2WD F-150 (commit 4b). Each fix took a day. The number of distinct mechanical configurations sold in the US since 1984 is finite (tens of thousands of year-level rows, low thousands of distinct engine ratings), so a prebuilt catalog with a source on every field may be cheaper and more reliable than correcting cars one at a time. The live path stays as a fallback for anything the seed misses.

## What this reopens, and why

D43 says EPA Test Car List (TCL) is not used for horsepower: Spike 3 measured 40% accuracy on matched cars. The cause recorded in Spike 3 was the per-VIN matcher picking a related test configuration with a different engine, not the TCL values themselves. Spike 4 tests a different method (bulk join by engine signature, with ambiguity measured explicitly). If the join is no better, D43 stands.

Spike 3 also measured the AI web estimate at 14/14 horsepower within 5% when it was asked about the right car. D57 now gives the AI the EPA-matched engine. Spike 4 tests "EPA backbone + AI per engine rating" as a second candidate for horsepower.

---

## Questions this spike must answer

1. **Backbone.** EPA's full vehicle file (fueleconomy.gov download, 1984 to current): row count, fields actually present (confirm from EPA's documentation, do not assume), how consistent make and model names are, how model names relate to vPIC's model and our `model_family` (BMW "328i" vs "3 Series", Mercedes "C300" vs "C-Class", "GR Supra" vs "Supra"). How many distinct rows at three grains: year-level (year, make, model, displacement, cylinders, transmission, drive), generation-merged (same without year), and distinct engines (make, displacement, cylinders, aspiration/engine descriptor).
2. **Horsepower from TCL, joined in bulk.** By model year: does TCL carry rated horsepower, in what format (pre-1998 report files, 1998+ CSV, recent XLSX)? Join TCL to backbone rows on year, make, model/carline, displacement, cylinders and transmission. For every backbone row report: matched or not, and how many distinct rated-hp values the candidate TCL rows carry (1 = clean, 2+ = ambiguous). Then score matched values against the truth set.
3. **Same engine, different tune.** For each trim family, can any source separate trims that share an engine size but have different ratings (examples: Mustang GT vs Bullitt vs Mach 1; GTI vs GTI with the performance package)? Can it catch rating changes year to year inside one generation?
4. **Curb weight.** TCL equivalent test weight is curb weight plus 300 lb, banded. Spike 3 saw errors from about 50 lb to about 290 lb (2013 Beetle). Measure the error distribution on the full truth set. Recommend: ETW minus 300 per row, a per-generation figure, or another source.
5. **AI per engine rating.** Using the D57 prompt with the engine hint, how accurate is the AI on the truth set, especially same-engine tunes? This is the only step with paid calls.
6. **Gap sources.** Where EPA misses (likely pre-2000, exotics, gray-market), check coverage and license of: Wikidata (structured, CC0), OpenSpec (open, pre-1.0), the open GitHub US car models dataset (about 15,000 entries, 1992 to 2023), and any Kaggle spec dataset with a clear license. Paid databases (Teoalida, CarAPI and similar) are a benchmark only: read their published samples or coverage pages, do not buy anything. No scraping of sites that forbid it.
7. **Generations.** EPA has no generation concept. Measure how well simple signals predict known generation boundaries for the test families (year where the model's set of engines or transmissions changes). The lead chat writes a separate short options memo (curated table vs derived breaks vs Wikidata) using these numbers.
8. **Trim names.** For each truth row, can we tie a backbone or TCL row to the trim name a player would paste ("Mach 1", "Golf R", "M340i")? Count how many truth trims map to exactly one row, several rows, or none. This sizes the curated special-trims list.

---

## Test set (about 75 cars)

The lead chat compiles `data/spike4/truth.csv`: one row per car with year, make, model, trim, body, engine (displacement, cylinders, aspiration), transmission(s), drivetrain, SAE net horsepower, curb weight, generation code and generation years, and **a source URL for every value** (manufacturer press kit or brochure first, then reputable spec sites). Max spot-checks the enthusiast rows. Claude Code does not edit truth values; if a value looks wrong, report it.

### Trim families (about 45 rows)

Spanning at least two generations each, chosen for different engines and different tunes under one name:

- **BMW 3 Series:** 328i, 335i, M3 (E90/E92); 328i, 335i, M3 (F30/F80); 330i, M340i, M3 (G20/G80).
- **VW Golf:** Golf, GTI, Golf R (Mk6); Golf, GTI, GTI with performance package, Golf R (Mk7); GTI, Golf R (Mk8).
- **Ford Mustang:** V6 and GT (S197); Boss 302; Shelby GT500 (S197); EcoBoost and GT (S550 early); GT after a mid-generation rating change; Bullitt; Mach 1; Shelby GT350; Shelby GT500 (S550).
- **Honda Civic:** base and Si (8th gen); Si and Type R (10th gen); Type R (11th gen).
- **Subaru WRX:** WRX and STI (two generations); current WRX.
- **Chevrolet Camaro:** SS and ZL1 (5th gen); SS, 1LE and ZL1 (6th gen).

### Breadth cases (about 30 rows)

Cars that have already burned us or stress the sources: 2008 Pontiac G8 GT and 2009 G8 GXP; 2006 Cayman S and a base 987 Cayman; 1997 Lexus LS 400; 2010 Taurus SHO; 2004 Volvo V70 R; Taurus Police Interceptor; 2013 Fiat 500 Abarth; Charger R/T; Camry XSE V6; Lexus GS 350; Mazda RX-8 and RX-7 (rotary); first-generation Miata; a Prius (hybrid); Tesla Model 3 Performance (EV); 2019 F-150 Raptor; 2009 GT-R; 2008 Viper; 2004 Ferrari 360 Challenge Stradale; a Lotus Elise; 2010 Mercedes C300; an Audi S4 with quattro; C6 Corvette Z06; 2023 Genesis G70 3.3T; 2023 GR Supra 2.0; Lexus IS F; a Mercedes AMG wagon or sedan; a Crown Victoria Police Interceptor; a Jeep Grand Cherokee SRT8; a 1990s BMW 5 Series.

Final list is set in the truth file; the lead chat may swap individual cars if sources for a car can't be confirmed.

---

## Work for Claude Code

### Step A: Download and inventory (free)

- Download the EPA vehicle file and every available TCL year file. Read EPA's documentation pages for field definitions and file formats first.
- Store raw files under `data/raw/epa/` (gitignored). Commit a manifest (`data/raw/epa/MANIFEST.md`): file, URL, download date, size, SHA-256.
- Report: row counts per file, fields present, formats by era, anything malformed.

### Step B: Normalize and join (offline)

- Parse into `outputs/spike-4/backbone.csv` and `outputs/spike-4/tcl.csv` with consistent columns. Keep EPA's original strings next to normalized values.
- Join TCL to backbone as in question 2. Write `outputs/spike-4/hp_join.csv` with match status and ambiguity count per backbone row.
- Compute the grain counts in question 1 and the generation-break signal in question 7.

### Step C: Score against truth (offline)

- For each truth row, find its backbone row(s) and TCL row(s) using the same rules as Step B (no hand matching; if the rules fail, that is a finding).
- Score: found or not, horsepower within 2% / 5% / off, weight error in lb, trim mapped to one / several / no rows.
- Break results down by family, by era (pre-2000, 2000 to 2014, 2015+) and by case type (same-engine tune, rating change within generation, exotic, EV/hybrid, rotary).

### Step D: AI per engine rating (approved by Max, Nov 17)

- One call per truth row using the D57 prompt with the engine hint built from the backbone row. Hard cap 80 calls. Dry run first: print the prompts, make no calls. Then one call, show the response and stop for review. Then batch with at least 1 s spacing.
- Score like Step C. Report cost.

### Step E: Gap sources (free, read-only)

- Wikidata: query the truth set (models, engines, power ratings where present). Report coverage and how power is recorded.
- OpenSpec, the GitHub dataset, any Kaggle candidate: read the license, check coverage on the truth set using their downloadable files. Report license terms in short form with links.
- Paid benchmarks: published samples or coverage pages only.

### Step F: Report

`docs/research/spike-4-catalog-seed.md` (committed): headline findings, the grain counts, coverage and accuracy tables (overall, by family, by era, by case type), the same-engine-tune findings, weight error distribution, gap-source table with licenses, generation-break results, trim-mapping counts, estimated size of the curated special-trims list, and a recommendation. No raw EPA dumps in the report, summary tables only.

---

## Go / no-go criteria (approved)

Go to a seed build if, on 2000+ truth rows:
- the backbone has a row for at least 95%;
- some combination of sources gives horsepower within 2% on at least 95% of covered rows, with every miss explained;
- same-engine tunes are either separated by a source or fall into a curated list small enough to maintain by hand (estimate the count);
- weight error has a median under 3% with a known worst case.

Pre-2000 and exotics can fall back to the live path; report their coverage but don't gate on it.

---

## Budget and safety

- Steps A, B, C, E: free public data, no API keys. No Marketcheck calls. No Supabase reads or writes.
- Step D: paid AI calls, capped at 80, dry run first, stop after the first live call for review.
- Truth values come only from `truth.csv`. No horsepower, weight or engine value typed from memory anywhere in code, fixtures or the report. If a needed value is missing, report it.
- Don't fix EPA data that looks wrong. Report it.
- Raw downloads and outputs stay gitignored; only the manifest, scripts and report are committed.

## Files

```
spikes/spike_4/
  README.md       how to run, what each step answers
  download.py     Step A, writes raw files + manifest
  normalize.py    Step B parsing
  join.py         Step B join + grain counts + generation signal
  score.py        Step C (and Step D scoring)
  ai_engine.py    Step D, --dry-run default
  gap_sources.py  Step E
data/spike4/truth.csv            (lead chat)
data/raw/epa/MANIFEST.md
docs/research/spike-4-catalog-seed.md
```

## Commit plan

1. Download + manifest + inventory numbers (Step A). Max reviews counts.
2. Normalize + join + grain counts (Step B).
3. Scoring against truth (Step C), once `truth.csv` is in.
4. Gap sources (Step E).
5. Step D as its own commit.
6. Report (Step F).

Plan before building. Diff summary before each push.

## Not in scope

- Loading anything into Supabase, schema changes, intake changes.
- Building the seed table itself (that's the build spec after a go).
- Marketcheck or commonness.
- Buying any data.
- Generation design decisions (the lead chat's options memo covers that).

## Things that might tempt you to overreach (don't)

- Don't hand-match truth rows to EPA rows when the rules fail. A failure is a finding.
- Don't widen the test set. The lead chat owns it.
- Don't build a reusable ETL framework. Plain scripts.
- Don't write any spec number from memory, including in comments and test fixtures.

## Questions to resolve in the plan

1. TCL file formats by era and how much parsing each needs.
2. Exact join keys, and how carline names in TCL relate to model names in the vehicle file.
3. How to represent ambiguity so the report can say "this row had 3 candidate ratings".
4. Wikidata query approach (SPARQL endpoint, properties used).
