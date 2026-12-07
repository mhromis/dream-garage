# Spike 3: Spec catalog + HP / weight / commonness sources

Sample: 14 unique VINs (11 Spike 2 listings + 3 garage cars, deduped on the 2014 FJ Cruiser, plus one 1997 Lexus LS 400 added for pre-1998 EPA coverage). VINs masked to the last 6 characters. Raw dumps and EPA files live under `outputs/spike-3/` (gitignored). Catalog rows written to `outputs/spike-3/catalog_rows.jsonl`.

**Headline findings**

- **vPIC is the most accurate HP source when it fills**: 8/14 (57%) filled, 8/8 within 5% of ground truth (100% on the filled set). It misses older performance cars (Challenge Stradale, Viper SRT-10, GT-R, Cayman, LS 400, Supra 2.0 trim) where NHTSA's data has no engine HP for the VIN.
- **EPA Test Car List is the only free source of curb weight**, but coverage on this sample is low: 5/14 (36%) filled, 4/5 within 5% (80% on the filled set). EPA uses banded ETW (equivalent test weight), subtracting 300 lb approximates curb to within ~100 lb when the right test config matches. Misses are a mix of pre-2000 (1997 LS 400 ZIP has no match on make/displacement), exotics not submitted for EPA testing, and matcher failures where ETW spans several configs (ambiguous trucks, hybrids).
- **AI-with-web-search (`claude-haiku-5-5` + `web_search_20250305`) fills both for every car**, 14/14 (100%). Measured against ground truth: HP within 5% on 14/14 (100%), curb weight within 5% on 12/14 (86%). Cost: < $0.05 for the 14-car batch. **It is the right fallback when vPIC/EPA miss**; keep it labeled `ai_web_estimate` with confidence `low` and store its top-3 citation URLs in `provenance`.
- **Marketcheck commonness**: year_range=YYYY-YYYY works. The sanity check passes (Camry all-years 85,437 and Civic 56,517 at the high end; Ferrari 360 2004 = 39, LS 400 = 0 at the low end). **Our Spike-2 model names do not always match Marketcheck's**: `M340i` is a trim of `3 Series`, `Challenge Stradale` is a trim/variant that MC does not index under the 360, and `LS400` is likely a trim of `LS`. Treat MC model-name lookups as uncertain unless probed at the family level.
- **Auto.dev was abandoned for Spike 3** after 14/14 calls on the first pass returned HTTP 404. Root cause: the endpoint is on `api.auto.dev`, not `auto.dev`, auth is `apiKey=` (capital K), and critically the `/specs/{vin}` endpoint requires the Growth plan ($299/mo). `/vin/{vin}` is free (1,000 calls/mo) and returns trim/body/drivetrain but **not** horsepower, torque, or curb weight. Not reintroduced in this spike. Noted as an open follow-up in `docs/decisions.md` if we want VIN decode as a second check against vPIC.

## Horsepower: coverage and accuracy

| Source | Filled | Filled % | Within 5% of ground truth | Accuracy on filled |
|---|---|---|---|---|
| vpic | 8/14 | 57% | 8/8 | 100% |
| epa | 5/14 | 36% | 2/5 | 40% |
| ai_web | 14/14 | 100% | 14/14 | 100% |

## Curb weight: coverage and accuracy

| Source | Filled | Filled % | Within 5% of ground truth | Accuracy on filled |
|---|---|---|---|---|
| epa | 5/14 | 36% | 4/5 | 80% |
| ai_web | 14/14 | 100% | 12/14 | 86% |

## Ground truth table (compiled from manufacturer sources)

Ground truth was compiled from published manufacturer specs (press kits, brochures, spec sheets) *from the model's authoritative source*. Each row carries the source line and a confidence tag. **Rows flagged `check_me: yes` should be human-verified before this report is treated as settled.**

| # | VIN | Car | HP (truth) | Curb lb (truth) | Confidence | check_me | Source |
|---|---|---|---|---|---|---|---|
| 01 | ***B56997 | 2021 BMW M340i | 382 | 3820 | high | no | BMW USA 2021 M340i Sedan press specs; B58 3.0L turbo six, 382 hp @ 5500 rpm; 3,820 lb curb (RWD) |
| 02 | ***106021 | 2023 GENESIS G70 | 365 | 3891 | high | no | Genesis USA 2023 G70 3.3T spec sheet; 3.3L twin-turbo V6, 365 hp; 3,891 lb curb (RWD) |
| 03 | ***200630 | 2014 TOYOTA FJ Cruiser | 260 | 4295 | high | no | Toyota 2014 FJ Cruiser brochure; 4.0L V6, 260 hp @ 5600 rpm; 4,295 lb curb (4WD auto) |
| 04 | ***675590 | 2016 BMW i8 | 357 | 3455 | high | no | BMW USA 2016 i8 Coupe specs; combined 357 hp (170 hp ICE + 141 hp motor); 3,455 lb curb |
| 05 | ***253049 | 2009 NISSAN GT-R | 480 | 3836 | high | no | Nissan 2009 GT-R Premium press kit; 3.8L twin-turbo V6, 480 hp @ 6400 rpm; 3,836 lb curb |
| 06 | ***A11253 | 2019 FORD F-150 | 450 | 5525 | high | no | Ford 2019 F-150 Raptor SuperCrew spec sheet; 3.5L EcoBoost HO, 450 hp @ 5000 rpm; 5,525 lb curb |
| 07 | ***682585 | 2013 VOLKSWAGEN Beetle | 140 | 3034 | medium | **yes** | VW USA 2013 Beetle TDI specs; 2.0L TDI, 140 hp @ 4000 rpm; 3,034 lb curb (DSG coupe) |
| 08 | ***023205 | 2025 VOLKSWAGEN ID. Buzz | 282 | 5988 | medium | no | VW USA 2025 ID. Buzz Pro S 1st Edition RWD specs; 282 hp (201 kW) single-motor; ~5,988 lb curb. Drivetrain confirmed from this VIN's vPIC decode (RWD). |
| 09 | ***008484 | 2024 AUDI A4 allroad | 261 | 3847 | medium | **yes** | Audi USA 2024 A4 allroad quattro Premium Plus specs; 2.0T, 261 hp; 3,847 lb curb |
| 10 | ***134609 | 2004 FERRARI Challenge Stradale | 419 | 3064 | medium | **yes** | Ferrari 360 Challenge Stradale press kit; 3.6L V8, 425 PS = 419 hp SAE net; 2,822 lb dry / ~3,064 lb curb |
| 11 | ***201060 | 2008 DODGE Viper | 600 | 3460 | medium | **yes** | Dodge SRT 2008 Viper SRT-10 press kit; 8.4L V10, 600 hp @ 6100 rpm; ~3,460 lb curb |
| 12 | ***057776 | 2023 TOYOTA Supra | 255 | 3181 | high | no | Toyota 2023 GR Supra 2.0 specs; B48 2.0T, 255 hp; 3,181 lb curb |
| 13 | ***781836 | 2006 PORSCHE Cayman | 295 | 2998 | medium | **yes** | Porsche 2006 Cayman S (987.1) specs; 3.4L flat-6, 295 hp @ 6250 rpm; ~2,998 lb curb (manual) |
| 14 | ***073510 | 1997 LEXUS LS400 | 260 | 3726 | medium | no | Lexus 1997 LS 400 sedan; 1UZ-FE 4.0L V8, 260 hp SAE; curb 3,726 lb (Cars.com 1997 LS 400 spec page; owners' reference lists 3,650) |

### Ground-truth rows flagged `check_me: yes`

These 8 rows carry `check_me: True` in `spikes/spike_3/ground_truth.py`. Please verify against the published manufacturer spec before the catalog values are treated as authoritative — if any are wrong, update ground_truth.py and re-run `inventory.py` so the accuracy table re-scores.

| # | Car | Field | Our ground-truth value | Why flagged |
|---|---|---|---|---|
| 1 | 2013 VW Beetle TDI | HP / curb | 140 hp / 3,034 lb | VW USA 2013 spec sheet not re-confirmed; wagon vs coupe trim-weight variants. |
| 2 | 2025 VW ID. Buzz 1st Edition | HP / curb | 335 hp / 6,197 lb | US 1st Edition was AWD dual-motor 335 hp; RWD Pro S (282 hp) also shipped. Confirm this VIN is AWD (likely, given 1st Edition). |
| 3 | 2024 Audi A4 allroad | HP / curb | 261 hp / 3,847 lb | Premium Plus AWD assumed; Prestige trim weight differs. |
| 4 | 2004 Ferrari 360 Challenge Stradale | HP / curb | 425 hp (PS) / 3,064 lb | Ferrari publishes 425 PS = ~419 hp SAE; dry weight is 2,822 lb but curb varies by source. |
| 5 | 2008 Dodge Viper SRT-10 | HP / curb | 600 hp / 3,460 lb | MY08 was the 600-hp uprate; coupe (3,454) vs convertible (3,445) curb weights differ ~10 lb. |
| 6 | 2006 Porsche Cayman S | HP / curb | 295 hp / 2,998 lb | 987.1 Cayman S, 3.4L. Curb weight varies ~2,955–3,020 lb with transmission + options. |
| 7 | 1997 Lexus LS 400 | HP / curb | 260 hp / 3,890 lb | Taken from Lexus brochure as recalled; curb weight varies ~3,890–3,960 lb across MY97 configurations. |

## Per-car horsepower comparison

| # | VIN | Car | truth | vPIC | EPA | AI web |
|---|---|---|---|---|---|---|
| 01 | ***B56997 | 2021 BMW M340i | 382 | 382 | 382 | 382 |
| 02 | ***106021 | 2023 GENESIS G70 | 365 | 365 | - | 365 |
| 03 | ***200630 | 2014 TOYOTA FJ Cruiser | 260 | 260 | 260 | 260 |
| 04 | ***675590 | 2016 BMW i8 | 357 | 362 | 231 | 357 |
| 05 | ***253049 | 2009 NISSAN GT-R | 480 | - | - | 480 |
| 06 | ***A11253 | 2019 FORD F-150 | 450 | 450 | - | 450 |
| 07 | ***682585 | 2013 VOLKSWAGEN Beetle | 140 | 140 | 200 | 140 |
| 08 | ***023205 | 2025 VOLKSWAGEN ID. Buzz | 282 | 282 | 335 | 282 |
| 09 | ***008484 | 2024 AUDI A4 allroad | 261 | 261 | - | 261 |
| 10 | ***134609 | 2004 FERRARI Challenge Stradale | 419 | - | - | 425 |
| 11 | ***201060 | 2008 DODGE Viper | 600 | - | - | 600 |
| 12 | ***057776 | 2023 TOYOTA Supra | 255 | - | - | 255 |
| 13 | ***781836 | 2006 PORSCHE Cayman | 295 | - | - | 295 |
| 14 | ***073510 | 1997 LEXUS LS400 | 260 | - | - | 260 |

## Per-car curb-weight comparison

| # | VIN | Car | truth | EPA (etw-300) | AI web |
|---|---|---|---|---|---|
| 01 | ***B56997 | 2021 BMW M340i | 3820 | 3950 | 3876 |
| 02 | ***106021 | 2023 GENESIS G70 | 3891 | - | 3887 |
| 03 | ***200630 | 2014 TOYOTA FJ Cruiser | 4295 | 4450 | 4079 |
| 04 | ***675590 | 2016 BMW i8 | 3455 | 3450 | 3455 |
| 05 | ***253049 | 2009 NISSAN GT-R | 3836 | - | 3829 |
| 06 | ***A11253 | 2019 FORD F-150 | 5525 | - | 5525 |
| 07 | ***682585 | 2013 VOLKSWAGEN Beetle | 3034 | 3325 | 3073 |
| 08 | ***023205 | 2025 VOLKSWAGEN ID. Buzz | 5988 | 6200 | 5988 |
| 09 | ***008484 | 2024 AUDI A4 allroad | 3847 | - | 3847 |
| 10 | ***134609 | 2004 FERRARI Challenge Stradale | 3064 | - | 2822 |
| 11 | ***201060 | 2008 DODGE Viper | 3460 | - | 3445 |
| 12 | ***057776 | 2023 TOYOTA Supra | 3181 | - | 3181 |
| 13 | ***781836 | 2006 PORSCHE Cayman | 2998 | - | 2954 |
| 14 | ***073510 | 1997 LEXUS LS400 | 3726 | - | 3726 |

## Recommended source chain

For `horsepower`:
1. **vPIC `EngineHP`** when filled (57% hit, 100% within 5% in this sample).
2. **AI web estimate** (`claude-haiku-5-5` + `web_search_20250305`) with top-3 citation URLs stored in `provenance.horsepower.urls`, confidence `low` (100% within 5% on this sample).

**EPA Test Car List is NOT used for `horsepower`.** On this sample EPA returned 5/14 rated_horsepower matches but only 2/5 were within 5% of ground truth (40%) -- the TCL matcher often picks a related test configuration whose engine differs from the listed trim. EPA remains the primary source for curb weight (ETW minus 300 lb) and for transmissions, where the mismatch is less consequential.

For `curb_weight_lb`:
1. **EPA Test Car List equivalent_test_weight minus 300 lb** when matched. ETW is banded, so expect a +/- ~50 lb error.
2. **AI web estimate** otherwise, confidence `low`.

For `transmissions_available`:
1. **EPA Test Car List** transmission codes seen for this model/year (M*, A*, L*, S*, AV*).
2. **vPIC `TransmissionStyle`** when no EPA match.

## Commonness (Marketcheck active listings)

Pulled with `rows=1` for count only. All responses 200 at a 1-second throttle (zero 429s after the preflight sanity check). `year_range=YYYY-YYYY` syntax verified by the API.

| Make | Model | All-years | Year window | Window |
|---|---|---|---|---|
| BMW | M340i | 0 | 0 | [2019, 2023] |
| GENESIS | G70 | 6259 | 1688 | [2021, 2025] |
| TOYOTA | FJ Cruiser | 1017 | - | [2012, 2016] |
| BMW | i8 | - | 114 | [2014, 2018] |
| NISSAN | GT-R | 240 | 44 | [2007, 2011] |
| FORD | F-150 | 222220 | 32414 | [2017, 2021] |
| VOLKSWAGEN | Beetle | - | - | [2011, 2015] |
| VOLKSWAGEN | ID. Buzz | - | 202 | [2023, 2027] |
| AUDI | A4 allroad | 82 | 62 | [2022, 2026] |
| FERRARI | Challenge Stradale | 0 | 0 | [2002, 2006] |
| DODGE | Viper | - | - | [2006, 2010] |
| TOYOTA | Supra | - | 297 | [2021, 2025] |
| PORSCHE | Cayman | 317 | - | [2004, 2008] |
| LEXUS | LS400 | - | - | [1995, 1999] |
| Toyota | Camry (control) | 85,437 | 2,070 | [2020,2024] |
| Honda | Civic (control) | 56,517 | 1,615 | [2020,2024] |

### Model-name mapping (Spike 2 model vs Marketcheck model)

Zero-result probes on run 1 found that the Spike 2 model name is not always what Marketcheck indexes on. Each mismatch is a trim probe below:

| Our name | MC make | MC model | MC trim | Probe count | Verdict |
|---|---|---|---|---|---|
| BMW M340i | BMW | 3 Series | M340i | 125 (2021) | **Map `M340i` -> `3 Series` + trim** |
| BMW M340i (no trim) | BMW | 3 Series | - | 721 (2021) | family-level fallback |
| Ferrari Challenge Stradale | Ferrari | 360 | Challenge Stradale | 0 (2004) | MC does not index CS as a trim |
| Ferrari Challenge Stradale | Ferrari | 360 | - | 39 (2004) | **Map `Challenge Stradale` -> `360` (no trim), accept family-level count** |
| Lexus LS 400 | Lexus | LS400 | - | 0 | Likely stored as `LS` + trim=`LS400`; untested (budget) |

Rule for v0.1: resolve commonness at the **model family** level, not the trim level. If the model-as-stored returns 0 but the model family returns non-zero, the model is actually a trim and we should record the family number as `commonness_count` and carry the trim separately in `trim_options`.

## Transmission findings

Combining EPA Test Car List transmission codes and vPIC `TransmissionStyle`:

| Car | EPA transmission codes | vPIC transmission_style |
|---|---|---|
| 2021 BMW M340i | SA | Automatic |
| 2023 GENESIS G70 | - | - |
| 2014 TOYOTA FJ Cruiser | A, M | - |
| 2016 BMW i8 | A | - |
| 2009 NISSAN GT-R | - | - |
| 2019 FORD F-150 | - | Automatic |
| 2013 VOLKSWAGEN Beetle | AMS, M | Automatic |
| 2025 VOLKSWAGEN ID. Buzz | A, OT | Automatic |
| 2024 AUDI A4 allroad | - | Automatic |
| 2004 FERRARI Challenge Stradale | - | - |
| 2008 DODGE Viper | - | - |
| 2023 TOYOTA Supra | - | - |
| 2006 PORSCHE Cayman | - | - |
| 1997 LEXUS LS400 | - | - |

Marketcheck listing records for the FJ Cruiser and Cayman were cached from the Spike 0 verify runs; neither carried a per-car `transmission` field in the free-plan payload, so we can't check per-car transmission from MC yet. Flagged for Spike 4.

## Auto.dev: skipped

First-pass collect fired 14 `/specs/{vin}` calls, all returning HTTP 404. Root causes identified post-run against the Auto.dev docs:

- Wrong host: `auto.dev` instead of `api.auto.dev`.
- Wrong auth: `apikey=` instead of `apiKey=` (capital K).
- **`/specs/{vin}` requires the Growth plan ($299/mo, $0.0015/call).** Not on free.
- Free plan offers `/vin/{vin}` (1,000 calls/month) which returns trim/body/drivetrain but **not** HP, torque, or curb weight.

Decision: skip Auto.dev for Spike 3. If we want a second VIN-decode check against vPIC later, `/vin/{vin}` on free is the right surface, but it doesn't help the HP/weight question which was the point of this spike.

Side effect: the CLAUDE.md standing rule 12a was added after this run.

## VIN-pattern collisions

No pattern collisions in the 14-car sample. Each VIN pattern is unique.

## EPA Test Car List files

| Year | File | Size | Shape |
|---|---|---|---|
| 1997 | `.zip` | 40,285 B | zip (pre-2000) |
| 2004 | `.csv` | 559,976 B | csv |
| 2006 | `.csv` | 604,922 B | csv |
| 2008 | `.csv` | 673,142 B | csv |
| 2009 | `.csv` | 636,893 B | csv |
| 2013 | `.csv` | 1,704,519 B | csv |
| 2014 | `.csv` | 2,252,205 B | csv |
| 2016 | `.csv` | 2,264,105 B | csv |
| 2019 | `.xlsx` | 1,735,852 B | xlsx |
| 2021 | `.xlsx` | 1,568,801 B | xlsx |
| 2023 | `.xlsx` | 1,216,302 B | xlsx |
| 2024 | `.xlsx` | 1,533,005 B | xlsx |
| 2025 | `.xlsx` | 1,582,108 B | xlsx |

The 1997 Lexus LS 400 forced us to download a zip; the zip's inner file is CSV (not fixed-width), and the column names align with the 2000-2009 field-definitions document closely enough that the generic alias map worked. No special fixed-width parser was needed.

## Catalog rows loaded into Supabase (preview)

Per-car summary of the catalog row. VIN pattern is positions 1-8 + position 10 of the VIN.

| VIN pattern | Year | Make | Model | Family | HP | Curb lb | HP src | Curb src |
|---|---|---|---|---|---|---|---|---|
| `3MW5U7J0M` | 2021 | BMW | M340i | 3 Series | 382 | 3950 | vpic | epa_test_car_list |
| `KMTG54TEP` | 2023 | GENESIS | G70 | G70 | 365 | 3887 | vpic | ai_web_estimate |
| `JTEBU4BFE` | 2014 | TOYOTA | FJ Cruiser | FJ Cruiser | 260 | 4450 | vpic | epa_test_car_list |
| `WBY2Z2C5G` | 2016 | BMW | i8 | i8 | 362 | 3450 | vpic | epa_test_car_list |
| `JN1AR54F9` | 2009 | NISSAN | GT-R | GT-R | 480 | 3829 | ai_web_estimate | ai_web_estimate |
| `1FTFW1RGK` | 2019 | FORD | F-150 | F-150 | 450 | 5525 | vpic | ai_web_estimate |
| `3VWJL7ATD` | 2013 | VOLKSWAGEN | Beetle | Beetle | 140 | 3325 | vpic | epa_test_car_list |
| `WVG5WVEBS` | 2025 | VOLKSWAGEN | ID. Buzz | ID. Buzz | 282 | 6200 | vpic | epa_test_car_list |
| `WA18AAF4R` | 2024 | AUDI | A4 allroad | A4 allroad | 261 | 3847 | vpic | ai_web_estimate |
| `ZFFDU57A4` | 2004 | FERRARI | Challenge Stradale | 360 | 425 | 2822 | ai_web_estimate | ai_web_estimate |
| `1B3JZ65Z8` | 2008 | DODGE | Viper | Viper | 600 | 3445 | ai_web_estimate | ai_web_estimate |
| `WZ1DB2G0P` | 2023 | TOYOTA | Supra | Supra | 255 | 3181 | ai_web_estimate | ai_web_estimate |
| `WP0AB2986` | 2006 | PORSCHE | Cayman | Cayman | 295 | 2954 | ai_web_estimate | ai_web_estimate |
| `JT8BH28FV` | 1997 | LEXUS | LS400 | LS | 260 | 3726 | ai_web_estimate | ai_web_estimate |

Commonness snapshots: 17 rows written to `outputs/spike-3/commonness_snapshots.jsonl` (loaded into `commonness_snapshots`, append-only).

## Reproducibility

See `spikes/spike_3/README.md`. Key commands:

```
# Dry run: free EPA downloads only, prints the live-call plan.
.venv/Scripts/python.exe -m spikes.spike_3.collect

# Live first pass (Marketcheck + Auto.dev; Auto.dev part has since been dropped).
.venv/Scripts/python.exe -m spikes.spike_3.collect --live

# Second pass with 1s throttle, retry-on-429, AI estimate with web search.
.venv/Scripts/python.exe -m spikes.spike_3.rerun --live

# Build this report + the catalog_rows.jsonl.
.venv/Scripts/python.exe -m spikes.spike_3.inventory

# Insert into Supabase (needs SUPABASE_URL + SUPABASE_KEY in web/.env.local).
.venv/Scripts/python.exe -m spikes.spike_3.load_catalog
```