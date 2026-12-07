# Spike 3b: Generations + variants + VIN patterns

Builds a generation-first catalog on top of Spike 3's HP/weight work. VIN patterns become a lookup layer that points at variants, which in turn belong to generations. Commonness is measured at the generation level by default, with trim-level counts when a defining trim exists and Marketcheck can be queried for it. Every commonness row records the exact query sent, so a zero filed under the wrong car is traceable.

- 15 Anthropic calls (`claude-haiku-5-5` + `web_search_20250305`): 1 preflight + 14 generation identifications.
- 25 Marketcheck calls on 2026-11-12 (daily cap): 1 preflight (Camry all-years = 83,605) + 14 generation counts + 2 controls + 5 trim probes (M340i, Challenge Stradale, Raptor, Cayman S, LS 1995-2000) + 2 unfiltered facet follow-ups (Ferrari 360, BMW 3 Series). See the "Marketcheck call ledger" note below.
- 2 Marketcheck calls on 2026-11-13: unfiltered facet follow-ups for Ford F-150 2017-2020 and Porsche Cayman 2006-2012.

## Generation IDs (14 cars)

| # | VIN (masked) | Car | gen_code | phase | years | confidence | check_me | shared-platform? | citations |
|---|---|---|---|---|---|---|---|---|---|
| 01 | ***B56997 | 2021 BMW M340i | G20 | pre-LCI | 2019-present | high | no | no | 10 |
| 02 | ***106021 | 2023 GENESIS G70 | IK | facelift MY2022+ | 2019-present | high | **yes** | no | 10 |
| 03 | ***200630 | 2014 TOYOTA FJ Cruiser | XJ10 | - | 2007-2014 | high | no | no | 10 |
| 04 | ***675590 | 2016 BMW i8 | I12 | - | 2014-2020 | high | no | no | 9 |
| 05 | ***253049 | 2009 NISSAN GT-R | R35 | CBA (pre-MY2011) | 2009-present | high | no | no | 10 |
| 06 | ***A11253 | 2019 FORD F-150 | P552 | facelift MY2018+ | 2015-2020 | high | no | no | 10 |
| 07 | ***682585 | 2013 VOLKSWAGEN Beetle | 5C | - | 2012-2019 | high | no | no | 10 |
| 08 | ***023205 | 2025 VOLKSWAGEN ID. Buzz | 1st gen | - | 2025-present | medium | **yes** | no | 10 |
| 09 | ***008484 | 2024 AUDI A4 allroad | B9 | B9.5 | 2016-2024 | high | no | no | 10 |
| 10 | ***134609 | 2004 FERRARI Challenge Stradale | F131 | - | 1999-2005 | high | no | no | 10 |
| 11 | ***201060 | 2008 DODGE Viper | ZB II | - | 2008-2010 | high | no | no | 10 |
| 12 | ***057776 | 2023 TOYOTA Supra | A90 | - | 2020-present | high | no | no | 10 |
| 13 | ***781836 | 2006 PORSCHE Cayman | 987 | 987.1 | 2006-2012 | high | no | no | 10 |
| 14 | ***073510 | 1997 LEXUS LS400 | XF20 | pre-facelift (MY1995-1997) | 1995-2000 | high | no | no | 9 |

No shared-platform codes (no MEB, MQB, MLB, TNGA, CLAR, GA-K, GA-C, EMP2). All codes are model-specific.

### check_me rows (manual verification)

| Car | gen_code | phase | years | AI note |
|---|---|---|---|---|
| 2023 GENESIS G70 | IK | facelift MY2022+ | 2019-- | IK is the G70 chassis code. 2020 facelift (IK PE) is the 2022 US MY. 2023 is post-facelift; PE2 is Korean May 2023 update, a minor US carryover. Verify phase. |
| 2025 VOLKSWAGEN ID. Buzz | 1st gen | - | 2025-- | No enthusiast chassis code found; MEB is shared platform so ordinal used. 1st Edition is a launch trim, not a generation. Mid-cycle update exists, so verify. |

## Commonness results (Marketcheck)

**Preflight:** Toyota Camry all-years = 83,605 (cleared the ≥10,000 sanity bar).

Each row records the exact query sent to Marketcheck (`query_make`, `query_model`, `query_trim`, `year_min`-`year_max`) so a zero can be traced. `suspect_zero` means the catalog has a car for this query yet MC returned 0; the query (or MC's own taxonomy) is wrong, not the fact.

### Generation-level counts

| Car | query_make | query_model | year_min-year_max | active_count | status |
|---|---|---|---|---|---|
| 2021 BMW M340i | BMW | 3 Series | 2019-2026 | 18,242 | ok |
| 2023 GENESIS G70 | GENESIS | G70 | 2019-2026 | 4,090 | ok |
| 2014 TOYOTA FJ Cruiser | TOYOTA | FJ Cruiser | 2007-2014 | 1,024 | ok |
| 2016 BMW i8 | BMW | i8 | 2014-2020 | 148 | ok |
| 2009 NISSAN GT-R | NISSAN | GT-R | 2009-2026 | 241 | ok |
| 2019 FORD F-150 | FORD | F-150 | 2015-2020 | 32,119 | ok |
| 2013 VOLKSWAGEN Beetle | VOLKSWAGEN | Beetle | 2012-2019 | 1,600 | ok |
| 2025 VOLKSWAGEN ID. Buzz | VOLKSWAGEN | ID. Buzz | 2024-2026 | 199 | ok |
| 2024 AUDI A4 allroad | AUDI | A4 allroad | 2016-2024 | 87 | ok |
| 2004 FERRARI Challenge Stradale | FERRARI | 360 | 1999-2005 | 131 | ok |
| 2008 DODGE Viper | DODGE | Viper | 2008-2010 | 31 | ok |
| 2023 TOYOTA Supra | TOYOTA | Supra | 2020-2026 | 439 | ok |
| 2006 PORSCHE Cayman | PORSCHE | Cayman | 2006-2012 | 171 | ok |
| 1997 LEXUS LS400 | LEXUS | LS400 | 1995-2000 | 0 | **suspect_zero** |

### Controls

| Car | query_model | year_min-year_max | active_count | status |
|---|---|---|---|---|
| HONDA Civic | Civic | all | 56,342 | ok |
| TOYOTA Camry | Camry | 2020-2024 | 12,933 | ok |

### Trim probes

Each trim probe sends `facets=trim|0|100|0` so one call returns both `num_found` and the trim-string distribution MC has for the filter that was applied. A filtered facet only ever echoes the trim we asked for, so it is **not** evidence of MC's full vocabulary; the two unfiltered follow-ups below settle that.

| Car | query_make | query_model | query_trim | years | active_count | status | notes |
|---|---|---|---|---|---|---|---|
| 2021 BMW M340i | BMW | 3 Series | M340i | 2020-2026 | 1,762 | ok | full M340i count, drivetrain not separated by MC |
| 2004 FERRARI Challenge Stradale | FERRARI | 360 | Challenge Stradale | 1999-2005 | 0 | **suspect_zero** | MC does not carry "Challenge Stradale" as a trim (see follow-up A) |
| 2019 FORD F-150 Raptor | FORD | F-150 | Raptor | 2017-2020 | 1,838 | ok | 2nd-gen Raptor inside P552; unfiltered facet queued |
| 2006 PORSCHE Cayman S | PORSCHE | Cayman | S | 2006-2012 | 130 | ok | unfiltered facet queued |
| 1997 LEXUS LS 1995-2000 | LEXUS | LS | *(none)* | 1995-2000 | 28 | ok | XF20 generation count; MC stores the LS 400 trim as `400` (24 of 28 rows), 4 with blank trim. Supersedes the `LS400` suspect_zero. |

The Ferrari Challenge Stradale `suspect_zero` row from the filtered probe stays as recorded. It is a real negative result about MC's taxonomy, not a traceable mis-spelling we can recover from (see follow-up A and the findings section below). Likewise the earlier `LEXUS/LS400` generation-level `suspect_zero` stays; the recovery is the new `LEXUS/LS/1995-2000` row with count 28.

### Unfiltered facet follow-ups

| Car | query_make | query_model | years | num_found | facets.trim (all) | status |
|---|---|---|---|---|---|---|
| Ferrari 360 | FERRARI | 360 | 1999-2005 | 131 | `Base`: 124; 7 rows with no trim bucket emitted | ok |
| BMW 3 Series | BMW | 3 Series | 2020-2026 | 17,807 | `330i`: 15,674; `M340i`: 1,762; `330e`: 371 (sum = 17,807 exact) | ok |
| Ford F-150 | FORD | F-150 | 2017-2020 | 25,178 | `XLT`: 11,104; `XL`: 5,230; `Lariat`: 4,328; `Raptor`: 1,838; `Platinum`: 1,375; `King Ranch`: 784; `Limited`: 447; `Police Responder`: 21 (sum = 25,127, 51 unbucketed) | ok |
| Porsche Cayman | PORSCHE | Cayman | 2006-2012 | 171 | `S`: 130; `Base`: 36; `R`: 5 (sum = 171 exact) | ok |

Follow-up A confirms **Marketcheck does not label any 360 as "Challenge Stradale"**. Every Ferrari 360 live listing it has sits under `Base` or has no trim string at all. Follow-up B confirms **MC drops drivetrain from the trim field**: `M340i` is the single string for both RWD and xDrive M340is, so the filtered 1,762 count is the full one.

Follow-up C confirms the filtered `FORD / F-150 / Raptor / 2017-2020 = 1,838` count against MC's full P552 trim set. MC splits F-150 trims cleanly (XLT, XL, Lariat, Raptor, Platinum, King Ranch, Limited, Police Responder) and does not fold Raptor into any other bucket; 51 rows sit outside those 8 named buckets (likely blanks). Follow-up D confirms `PORSCHE / Cayman / S / 2006-2012 = 130`, which is the entire S bucket. MC's 987 taxonomy has 3 trim strings (`S`, `Base`, `R`); the facet has no year split, so we cannot tell from this call alone whether any of the 36 `Base` listings are mis-labeled 2006s (2006 US Caymans are Cayman-S-only, see the identity check below). The base Cayman was sold MY2007-2012, so all 36 `Base` listings could be legitimate.

### 2006 Porsche Cayman identity check

The 2006 Cayman sample (VIN masked `***781836`, catalog row stored as `S` trim) was flagged because the base Cayman only reached the US in MY2007, so every 2006 US Cayman is a Cayman S. All three sources we already have on disk converge:

- **vPIC decode** (`outputs/cache/nhtsa-decode/*781836.json`): `Model=Cayman`, `Trim=S`, `DisplacementL=3.4`, `EngineCylinders=6`, `BodyClass=Coupe`, `Doors=2`, `PlantCountry=FINLAND` (Valmet / Uusikaupunki, correct for 987 Caymans). `EngineHP=258` is NHTSA's generic figure and is wrong for the 987.1 Cayman S, which is 295 hp SAE.
- **Marketcheck cached listing** (`outputs/cache/marketcheck/*781836.json`): only price and dealer are cached, no build fields. Committed docs carry no listing-level values (CLAUDE.md rule 6).
- **Spike 3 AI estimate** (`outputs/spike-3/ai_estimate/*781836.json`): 295 hp / 2,954 lb curb (manual), confidence medium, 10 citations all naming "Cayman S" (cars.com, Edmunds, Excellence, automobile-catalog, ultimatespecs).

No catalog change needed. The variant row is already `(generation=987, year=2006, trim=S, displacement=3.4)`, which is correct. Noting this here so the next person looking at a 2006 Cayman doesn't re-open the question.

### Marketcheck call ledger

- `outputs/spike-3b/marketcheck/mc_batch.json`: 17 rows (1 preflight + 14 generation + 2 controls).
- `outputs/spike-3b/marketcheck/trim_probes.json`: 5 rows (4 filtered trim probes + the Lexus LS gen-level recovery).
- `outputs/spike-3b/marketcheck/trim_probes_followup.json`: 2 rows (Nov 12 unfiltered facets).
- `outputs/spike-3b/marketcheck/trim_probes_followup2.json`: 2 rows (Nov 13 unfiltered facets, Ford F-150 and Porsche Cayman).
- `outputs/budget/marketcheck.json`: 27 calls across the two days (25 on Nov 12 + 2 on Nov 13), 80 this month.

Accounting: 17 + 5 + 2 + 2 = **26 calls landed as rows**. The budget counter shows **27**. One Nov 12 call was reserved by the budget guard but did not produce a batch row, most likely a Spike 3b development call made outside `run_mc.py` (a one-off `marketcheck.count(...)` from the REPL or a halted run that reserved before writing). No row was lost from mc_batch.json between runs: the four JSON files above contain every recorded probe, and their row counts match the four runs' print logs. The discrepancy is one unaccounted reservation, not missing data.

## What loads into Supabase

Live Supabase row counts (queried at the end of this spike):

| table | rows | notes |
|---|---|---|
| `brand_countries` | 61 | seeded from `data/reference/brand-countries.json` |
| `generations` | 14 | one per sample car, unique on `(make, model_family, generation_code)` |
| `variants` | 14 | one per sample car, unique on `(generation_id, year, trim, body, drivetrain, displacement_l)` |
| `vin_patterns` | 14 | one per sample car, keyed on VIN positions 1-8 + 10 |
| `commonness_snapshots` | 26 | 1 preflight + 14 gen + 2 controls + 5 trim probes + 4 unfiltered facet rows (2 on Nov 12, 2 on Nov 13) |

`commonness_snapshots.status` breakdown: 24 `ok`, 2 `suspect_zero` (the LS400 generation-level row and the Ferrari CS trim-level row). All loads were run `--live`. Idempotency note: the unique key includes `as_of`, so re-running the loader on a new UTC day will re-stamp old rows with today's date. Load each probe JSON once per UTC day; this spike's Nov 13 load inserted only the two new follow-up2 rows (manual cleanup removed the 7 Nov 12 rows the loader re-stamped as Nov 13).

## Findings

- **MC's trim vocabulary can be coarser than the enthusiast trim.** The Ferrari 360 unfiltered facet shows every live 360 under `Base` (or no trim at all). Modena, Spider and Challenge Stradale are all one bucket in MC's taxonomy. Some defining trims are simply not countable by trim in MC. Measuring Challenge Stradale rarity will need a different mechanism than a trim-filtered count.
- **MC's trim field drops drivetrain.** The 3 Series 2020-2026 facet has three strings (`330i`, `M340i`, `330e`) summing exactly to the unfiltered 17,807. No `M340i xDrive`. So the filtered 1,762 is the full M340i count across RWD and xDrive.
- **A filtered facet only ever echoes the filter.** The probes 1, 3 and 4 facets (M340i, Raptor, S) each echoed one string for the trim we asked for. Those facets prove MC accepted that spelling for a query; they are not evidence of MC's full vocabulary. Only unfiltered facets do that.
- **LS400 recovery.** The generation-level `LEXUS/LS400/1995-2000` returned 0 because MC stores the model as `LS` with trim `400`. Querying `LEXUS/LS/1995-2000` with no trim filter returns 28 listings, 24 of which have trim `400`. The original `suspect_zero` row stays in the table as the recorded failure; the recovery is the new gen-level row with count 28.

## Rules for future cars

- **`generation_code` is the model family's generation code**, never a shared platform (no MEB, MQB, MLB, TNGA, CLAR, GA-K, GA-C, EMP2), and never a body- or drivetrain-specific code. Body/drivetrain codes (GSJ15 vs GSJ10, I12 vs I15, G21 touring vs G20 sedan, UCF20 vs UCF21) go on the **variant** as `chassis_code`.
- **Year convention: US model years.** `year_start` and `year_end` on a generation are the US first and last model years of that generation. `year_end = null` means the generation is still in production.
- **Phase label**: use the enthusiast name where one exists (987.1, 987.2, B9.5, LCI, pre-LCI, CBA / DBA for the R35); otherwise `pre-facelift` or `facelift MY20XX`. Put the explanation of the phase boundary in `provenance.notes`, not in the phase label itself.
- **Never trust a trim-filtered Marketcheck count until an unfiltered trim facet for the same `(make, model, year_range)` has confirmed MC uses that spelling.** Facets on filtered calls only echo the filter; they do not prove MC's vocabulary. Fire the unfiltered facet first (or at least alongside), then the filtered probe.

## Rule: when does a trim define the car?

For future sample additions, a trim *defines the car* (and deserves its own trim-level commonness count) when enthusiasts would name it as a distinct car with its own market value. Examples that qualify: M cars (M340i, M3, M5), Type R, Raptor, Porsche S / GTS / GT3, NISMO, Hellcat, Challenge Stradale. Examples that do **not** qualify (they are engine options or equipment packages): G70 3.3T, Supra 2.0, Beetle TDI, Viper SRT-10 (only Viper of that gen). A4 allroad is its own model in Marketcheck's taxonomy, not a trim.

Spike 3b trim probes (now fired): BMW M340i, Ferrari 360 Challenge Stradale, Ford F-150 Raptor, Porsche Cayman S.

## Open questions

- **How do we measure commonness for defining trims Marketcheck can't count?** Challenge Stradale is the clear example: MC labels every 360 `Base`. A trim-filtered count returns 0 forever. The likely answer is some combination of the generation count plus a curated rarity figure (production totals from the manufacturer or enthusiast references). To be settled with scoring, not here.
- **Commonness FK cardinality.** The four trim-probe rows currently point at a specific-year `variant_id` (e.g. the 2021 M340i variant), while the count spans 2020-2026. The right identity for a trim-level row is `(generation_id, query_trim)`, not a specific variant. Options range from a 1-line loader change (stop setting `variant_id` on trim rows; resolve the match at read time) to a new `trim_specs` table keyed on `(generation_id, trim)`. Flagged for decision before any web code reads these rows.
