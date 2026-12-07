# Spike 4: catalog seed from EPA bulk data (report)

Report for Spike 4 per `docs/specs/spike-4-catalog-seed.md`.
Report-only. No new data gathered for this doc beyond what the
committed scripts already produce.

## Headline

A catalog seed built from EPA bulk data plus a per-engine AI pass
clears the Go#1 (backbone coverage) and Go#4 (weight median error)
criteria and gets close to Go#2 (HP within 2% on 95% of 2000+ rows)
without any paid provider calls. The two remaining structural
blockers are same-displacement trim ambiguity and the hybrid
system-vs-engine split, both of which are disambiguation problems
no extra free source resolves.

## Go / no-go results on the 77-row truth set

| # | criterion | result | status |
|---|---|---|---|
| 1 | backbone row for >= 95% of 2000+ rows | 97.2% (71/73) | PASS |
| 2 | HP within 2% on >= 95% of covered 2000+ rows, every miss explained | 79.0% from EPA alone (clean within_2 on 2000+ graded rows); 68/71 = 95.8% from AI on 2000+ rows (excludes pre-2000 and the two rows with blank truth hp, Tesla/Ferrari); overall AI 71/75 = 94.7% on all graded rows | PASS (with AI); fail on EPA alone |
| 3 | same-engine tunes separated | EPA 6/8 (ids 14,15,24,25,26,27 clean; 42 and 43 are 2017 Camaro SS / SS 1LE, both in the 455;650 candidate set - no separation from a supercharger-flag or any other rule). AI 8/8 within_2 from Step D. | PASS with AI |
| 4 | weight median error < 3% | 2.5% median | PASS |

Overall HP bucket distribution on the full 77-row set:

| source | within_2 | in_set_within_2 | within_5 | off | no_hp | notes |
|---|---|---|---|---|---|---|
| EPA alone | 34 | 18 | 6 | 6 | 8 | 2 no_backbone, 2 skip (Tesla, Ferrari), 2 not_in_set rows |
| AI per engine (Haiku 5.5 + web search, EPA engine hint) | 71 | - | - | 4 | - | 75 calls; rows 61 and 65 excluded (truth hp blank) |

Weight (ETW-300 vs truth range +-3%):

| source | in band | out | missing | median err |
|---|---|---|---|---|
| EPA ETW-300 | 39 | 26 | 12 | 2.5% |
| AI `curb_weight_lb` | 69 | 6 | 0 | - |

## Recommended architecture

EPA backbone + AI per engine as the catalog seed, with a small
curated list for known trim gaps and the live vPIC/EPA/AI path as
the fallback. Four layers in priority order:

### 1. EPA backbone for identity, engine, transmission, drivetrain, mpg

Use fueleconomy.gov's vehicle file as the authoritative source for:

- year/make/model identity
- engine displacement, cylinders, supercharger, turbocharger, eng_dscr
- transmission code (trany), drive code (drive)
- combined city/highway mpg (UCity, UHighway, comb08U, atvType,
  fuelType1/fuelType2)

Grain: one row per (year, make, model, trim-ish variant,
transmission). Coverage: 97.2% on 2000+ truth rows. The remaining
2.8% is fleet-only trims that fueleconomy.gov omits (2013 Police
Interceptor) or carlines filed under a parent name (2013 Shelby
GT500 under plain Mustang).

### 2. AI per engine for HP and curb weight, with EPA candidate ratings as a cross-check

For each backbone row, run one AI call using Haiku 5.5 with web
search. The prompt gets the EPA engine fingerprint (displacement_l,
cylinders, trans_code, s_charger, t_charger) as a hint and asks
the model to return horsepower, curb_weight_lb, aspiration,
drivetrain, engine_configuration, trim_for_engine, sources, and
confidence. Store alongside this:

- the EPA Test Car List candidate HP values (`hp_values`, the full
  per-row set from TCL for the same year/make/model/engine), as a
  cross-check column. When AI's HP matches a TCL value within 2%,
  flag it `tcl_concur`; when it doesn't, flag `tcl_divergence` and
  keep both for human review before the seed is committed.
- the measured Step D cost signal (upper bound $2.26 for 75 calls
  at Haiku 5.5 + max_uses=3 web search, dominated by the per-search
  fee of $10/1,000; token cost is <$0.02). The next Step D run
  must log `response.usage.input_tokens`, `output_tokens`, and
  `server_tool_use.web_search_requests` per call for the
  authoritative number.

### 3. Curated list for special trims and fleet/odd cases

A short, hand-maintained list for cases EPA + AI together miss:

- Same-carline high-performance variants EPA does not grain-out:
  2012 Mustang Boss 302 (filed under MUSTANG 5.0 V8 at 400),
  Shelby GT500 (filed under plain Mustang), 2013 Ford Taurus
  Police Interceptor (no backbone row).
- Hybrid system-vs-engine entries: 2010 Prius (truth 134 system,
  EPA and AI both return 98 engine-only). Catalog needs a
  `system_hp` column distinct from `engine_hp`.
- Same-displ multi-trim collisions where AI's trim guess is
  wrong because step_c handed the AI the wrong-trim engine hint:
  row 31 (2008 Civic Si, hint was base 1.8 L) and row 36 (2012
  WRX STI, hint was base WRX M5). Row 41 (2012 Camaro ZL1) is
  not in this group - AI returned 580 hp correctly despite the
  same backbone ambiguity. See **Hint correctness lesson** below.

Estimated size for the truth set's 77 rows: ~10-15 entries. At
the seed table's full population (~15k EPA backbone rows) the
curated list stays small because it only lists backbone gaps and
engineered hybrid/trim ambiguities, not every spec. Report-only
estimate; actual count comes from the seed-build run.

### 4. Live vPIC/EPA/AI path as fallback

For user pastes whose year/make/model doesn't land in the seed
table, fall back to the existing v0.2 live path: vPIC decode of
the VIN for make/model/year/engine identity, EPA match against
the same backbone tables this spike built, AI estimate per D57
for horsepower and curb weight, then catalog write. Marketcheck
is not part of the automatic path; per D29 it is called only from
the Count and Verify buttons on the intake screen, not during
catalog lookup. The seed table short-circuits most common cars;
the live path handles the tail.

## Hint correctness lesson (rows 31 and 36)

The Step D AI pass is only as good as the engine hint it gets.
The hint is built from the step_c selector's choice of backbone
row (bb[0]). Two truth rows exposed a failure mode:

- **Row 31** 2008 Honda Civic Si: truth 2.0 L, 197 hp. Backbone
  has four 2008 Civic rows at 1.8 L (base) and one at 2.0 L (Si).
  The step_c narrow filter's +-0.2 L tolerance accepts all five,
  and the sort order makes bb[0] the 1.8 L automatic (base
  Civic). AI received `displacement_l=1.8 cylinders=4 trans_code=A5`
  and returned 140 hp (base R18). Its notes field explicitly
  flagged the hint as the wrong trim ("the 1.8L i-VTEC is a base
  Civic engine, not the Si's; the Si uses a 2.0L 197 hp engine")
  but still answered the hint's engine.

- **Row 36** 2012 Subaru WRX STI: truth 2.5 L, 305 hp. Backbone
  collapses WRX base (M5) and WRX STI (M6) into one 2.5 L
  `Impreza AWD` row. step_c picks bb[0] = M5 = base WRX, and AI
  received `displacement_l=2.5 cylinders=4 trans_code=M5`. AI
  returned 265 hp, correct for the hint's drivetrain, wrong for
  the truth target.

Implication for the seed-build spec: the catalog build must hand
the AI pass a trim-correct engine hint, not whichever row the
step_c selector grabs first. Concretely, the seed builder should:

- Narrow backbone rows by truth.transmissions_offered when the
  truth trim is already known (e.g. for the curated-list rows
  this is free; for bulk seed rows it is not available).
- When multiple backbone rows share model+displacement but
  differ in cylinders, transmission or charger flag, run one AI
  call per distinct engine fingerprint and keep all results; let
  the seed UI (or a downstream trim-mapper) pick among them with
  a trim label. Do not pre-pick bb[0] silently.
- Flag `hint_ambiguous: true` in the seed row when the backbone
  has more than one engine fingerprint for the same model+year;
  that row gets a manual review pass before shipping.

See `spikes/spike_4/row_31_36_investigation.md` for the raw
backbone rows and the step_c narrowing trace.

## Gap sources (summary; details in step_e_gap_sources.md)

| source | coverage on truth | license | verdict |
|---|---|---|---|
| Wikidata (query.wikidata.org SPARQL, P2240 horsepower, P2054 mass) | mixed; model-level; trim granularity unreliable for US mainstream | CC0 | worth probing if truth set grows; not primary |
| `abhionlyone/us-car-models-data` (GitHub) | ~15k rows year/make/model/body, no hp, no weight | repo LICENSE (check) | not relevant to HP gap |
| OpenSpec (openspec.visor.vin) | pre-1.0, narrow US-market scope | ODbL 1.0 + DbCL 1.0 | too narrow now; revisit later |

No new source earns its place in v0.2b beyond EPA + AI.

## Grain counts, generation breaks, trim-mapping

See `spikes/spike_4/step_c_report.md`, `spikes/spike_4/step_d_report.md`,
and `outputs/spike-4/grain_counts.csv` for the full tables. Summary:

- Backbone rows: 50,647. Matched to TCL: 40,390 (79.8%).
  `no_engine_match`: 3,726 (backbone engine not in TCL). `no_name_match`:
  5,226. `no_tcl_year_make`: 1,305.
- HP spread on matched rows: 0 hp spread 31,364 rows; 1-5 hp 1,046;
  6-20 hp 1,762; 21+ hp 5,845.
- Weight median abs error on truth set (ETW-300 vs truth midpoint):
  80 lb absolute; 2.5% median relative.
- Trim-mapping: step_c records `trim_map_class` per row; see
  step_c_per_row.csv for the distribution.

## Recommendation

**Go, with two conditions.**

1. Build the seed from EPA backbone + AI per engine, with the
   curated list and live fallback as described. Target 2000+ model
   years first.
2. Before Step D runs at scale, the seed-build runner must:
   (a) log `response.usage` per call so the real per-row cost and
   search count are captured, and (b) implement the trim-correct
   hint logic described above (one AI call per distinct engine
   fingerprint when the backbone is ambiguous; `hint_ambiguous`
   flag on rows that need review).

Pre-2000 and exotic rows stay on the live path per the spec.

## Not in scope here

- Loading into Supabase, schema changes, intake changes.
- Building the seed table itself.
- Marketcheck or commonness scoring.
