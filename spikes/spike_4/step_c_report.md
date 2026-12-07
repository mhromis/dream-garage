# Spike 4 Step C: score against truth.csv (77 rows)

Report-only. Join rules unchanged. Rows 61 and 65 are excluded
from HP scoring per truth_notes.md (Tesla publishes no SAE rating;
360 CS stays blank). Row 60 is scored as system HP (134); the
engine-only (98) is also reported below.

## Found rate

- backbone row at (year, make, model, engine): **75 / 77** (97.4%)
- rows with no backbone row: 2
  - 22 / 2013 Ford Shelby GT500 (base) - ford_mustang
  - 52 / 2013 Ford Police Interceptor Sedan (3.5L EcoBoost AWD) - breadth

## Match tier (on found rows)

- `exact`: 63
- `none`: 5
- `exact/token`: 4
- `token`: 3

## HP buckets (overall)

| bucket | count |
|---|---|
| within_2 | 34 |
| within_5 | 6 |
| off | 5 |
| in_set_within_2 | 18 |
| not_in_set_closest_within_2 | 1 |
| not_in_set_closest_off | 1 |
| no_hp_data | 8 |
| no_backbone | 2 |
| skip | 2 |

## fp_hp buckets (overall)

| bucket | count |
|---|---|
| within_2 | 42 |
| within_5 | 7 |
| off | 16 |
| no_fp | 12 |

## Weight (ETW-300 vs truth range widened +/- 3%)

- inside range: 39
- outside range: 26
- no ETW data: 12
- error in lb: median 80, worst 526

## Trim mapping

- one: 6
- several: 9
- no_match: 62

## By family

| family | rows | found | hp_within_2 | fp_within_2 | weight_inside | trim_one |
|---|---|---|---|---|---|---|
| bmw_3series | 9 | 9 | 8 | 8 | 7 | 2 |
| breadth | 32 | 31 | 21 | 17 | 17 | 3 |
| chevy_camaro | 6 | 6 | 4 | 3 | 2 | 0 |
| ford_mustang | 11 | 10 | 5 | 4 | 5 | 1 |
| honda_civic | 5 | 5 | 5 | 1 | 3 | 0 |
| subaru_wrx | 5 | 5 | 3 | 3 | 1 | 0 |
| vw_golf | 9 | 9 | 6 | 6 | 4 | 0 |

## By era

| era | rows | found | hp_within_2 | fp_within_2 | weight_inside | weight_err_median_lb |
|---|---|---|---|---|---|---|
| pre-2000 | 4 | 4 | 3 | 2 | 2 | 48 |
| 2000-2014 | 41 | 39 | 27 | 24 | 24 | 69 |
| 2015+ | 32 | 32 | 22 | 16 | 13 | 153 |

## By case type

| case type | rows | found | hp_within_2 | fp_within_2 | weight_inside | notes |
|---|---|---|---|---|---|---|
| same_engine_tune | 8 | 8 | 4 | 4 | 2 | |
| same_name_diff_engine | 6 | 5 | 4 | 4 | 2 | |
| rating_change_in_gen | 2 | 2 | 1 | 1 | 0 | |
| exotic | 5 | 5 | 3 | 3 | 4 | |
| ev_hybrid | 2 | 2 | 0 | 0 | 1 | |
| rotary | 2 | 2 | 2 | 1 | 2 | |
| pre_2000 | 4 | 4 | 3 | 2 | 2 | |

## Row 60 (2010 Prius) engine-only comparison

- truth system HP: 134; truth engine-only HP (per hp_note): 98
- closest candidate to 98: **98** (err 0.0%); 98 in candidate set: True

## Go / no-go criteria (spec; 2000+ rows)

**1. Backbone has a row for at least 95%**: 69 / 71 = **97.2%**
  - PASS

**2. HP within 2% on at least 95% of covered rows (clean) OR in-set**: 49 / 62 = **79.0%**
  - misses:
    - 15 / 2016 Volkswagen GTI w/ Performance Package -> hp_bucket=within_5 values=[211] err=4.09%
    - 19 / 2010 Ford Mustang V6 -> hp_bucket=within_5 values=[202] err=3.81%
    - 21 / 2012 Ford Mustang Boss 302 -> hp_bucket=off values=[400] err=9.91%
    - 24 / 2015 Ford Mustang GT -> hp_bucket=within_5 values=[420] err=3.45%
    - 26 / 2019 Ford Mustang Bullitt -> hp_bucket=within_5 values=[460] err=4.17%
    - 27 / 2021 Ford Mustang Mach 1 -> hp_bucket=within_5 values=[460] err=4.17%
    - 35 / 2012 Subaru Impreza WRX base -> hp_bucket=off values=[305] err=15.09%
    - 40 / 2012 Chevrolet Camaro SS (1SS) 6-speed manual -> hp_bucket=not_in_set_closest_within_2 values=[400;420;550] err=1.41%
    - 41 / 2012 Chevrolet Camaro ZL1 -> hp_bucket=not_in_set_closest_off values=[400;420;550] err=5.17%
    - 54 / 2015 Dodge Charger R/T -> hp_bucket=within_5 values=[359] err=2.97%
    - 60 / 2010 Toyota Prius (grade not specified) -> hp_bucket=off values=[98] err=26.87%
    - 64 / 2008 Dodge Viper SRT-10 -> hp_bucket=off values=[560] err=6.67%
    - 73 / 2006 Mercedes-Benz E55 AMG base -> hp_bucket=off values=[493] err=5.12%

**3. Same-engine tunes separated (unique HP) and within 5%**: 6 / 8 = **75.0%**
    - 14 / 2015 Volkswagen GTI S (no Performance Package): distinct_hp=1 values=[211] bucket=within_2
    - 15 / 2016 Volkswagen GTI w/ Performance Package: distinct_hp=1 values=[211] bucket=within_5
    - 24 / 2015 Ford Mustang GT: distinct_hp=1 values=[420] bucket=within_5
    - 25 / 2018 Ford Mustang GT: distinct_hp=1 values=[460] bucket=within_2
    - 26 / 2019 Ford Mustang Bullitt: distinct_hp=1 values=[460] bucket=within_5
    - 27 / 2021 Ford Mustang Mach 1: distinct_hp=1 values=[460] bucket=within_5
    - 42 / 2017 Chevrolet Camaro SS (1SS): distinct_hp=2 values=[455;650] bucket=in_set_within_2
    - 43 / 2017 Chevrolet Camaro SS 1LE: distinct_hp=2 values=[455;650] bucket=in_set_within_2

**4. Weight error median under 3%, known worst**: median 2.5% worst 13.5%
