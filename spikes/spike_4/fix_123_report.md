# Fix 1-3 applied: normalizer, no-fallback engine filter, token tier

Report-only summary of the three changes applied to `join.py` and
`normalize.py` (committed previously). Numbers come from reruns of
`join.py` and `step_c_score.py` after the change set.

## Fixes applied

1. **`norm_name` strips hyphens entirely** (no space replacement).
   `F-150` and `F150` now collapse to the same canonical form. A
   separator-stripped equality in `exact_model_match` handles the
   symmetric case where backbone uses hyphens and TCL uses a space,
   e.g. `Golf-R` <-> `Golf R`.
2. **`find_candidates` has no fallback.** When every candidate's
   cylinders disagree with the backbone's, or no candidate is within
   the displacement tolerance, the row returns with the new
   `no_engine_match` status. Displacement tolerance is 0.25 L for
   pre-2010 (cubic-inch rounding) and 0.2 L for 2010+.
3. **Token tier requires a strong shared token** (digit-bearing OR
   3+ letters, not in STOPLIST). Weak 2-letter prefixes like `GR`,
   `GT`, `SS`, `RS` no longer carry a match on their own.

## Match status deltas (join overall)

| status | B5 (before) | after fixes | delta |
|---|---|---|---|
| matched | 43,828 | **40,630** | -3,198 |
| no_name_match | 5,531 | 5,226 | -305 |
| no_engine_match (new) | - | **3,486** | +3,486 |
| no_tcl_year_make | 1,288 | 1,305 | +17 |
| **total** | 50,647 | 50,647 | 0 |

The 3,486 `no_engine_match` rows are backbone entries whose correct
engine isn't present in TCL. Reported as a finding rather than
force-matched through the fallback.

## HP spread buckets (matched rows)

| bucket | B5 | after | delta |
|---|---|---|---|
| 0 | 33,716 | 31,364 | -2,352 |
| 1-5 | 1,121 | 1,046 | -75 |
| 6-20 | 1,912 | 1,762 | -150 |
| 21+ | 7,079 | 6,458 | -621 |

## Step C deltas (vs truth.csv)

| metric | B5 Step C | after | delta |
|---|---|---|---|
| found (77 rows) | 75 (97.4%) | 75 (97.4%) | 0 |
| HP within 2% clean | 33 | 34 | +1 |
| HP within 5% clean | 6 | 6 | 0 |
| HP off (clean) | 9 | 6 | -3 |
| HP in_set within 2% | 19 | 18 | -1 |
| HP no_hp_data (no_engine_match rolled in) | 3 | 7 | +4 |

## Go criteria (2000+ rows)

| # | criterion | B5 | after |
|---|---|---|---|
| 1 | backbone row >= 95% | 97.2% PASS | **97.2% PASS** |
| 2 | HP within 2% >= 95% | 73.1% | **77.8%** (still fail) |
| 3 | same-engine tunes separated | 6/8 | 6/8 |
| 4 | weight median error < 3% | 2.6% | **2.5%** |

## Six bug rows

| row | before | after | verdict |
|---|---|---|---|
| **10** 2012 Golf 2.5 | matched 140 (off 17.65%) | **no_engine_match** | Fix 2: Golf 2.5 absent from 2012 TCL; refused instead of mispicked |
| **71** 2023 GR Supra 2.0 | matched 300 (off 17.65%) | **no_name_match** | Fix 3: weak `GR` token overlap blocked |
| **62** 2019 F-150 Raptor | matched 653 (off 45.11%) | **matched, fp_hp = 450** | Fix 1: `F-150` carline now visible; fp_hp equals truth 450, 0% err |
| **64** 2008 Viper | matched 560 (off 6.67%) | matched 560 (off 6.67%) | unchanged; EPA rated_hp data finding |
| **22** 2013 Shelby GT500 | no backbone | no backbone | unchanged; backbone naming gap (GT500 lives under plain `Mustang`) |
| **52** 2013 Police Interceptor Sedan | no backbone | no backbone | unchanged; fueleconomy.gov omits fleet-only models |

Side effect caught and repaired mid-fix: Fix 1 initially broke
2022 `Golf-R` because the backbone's hyphen collapsed to `GOLFR`
while TCL kept the space as `GOLF R`. The separator-stripped
canonical equality in `exact_model_match` closed this.

## Remaining HP misses after fixes

The 14 HP misses on 2000+ truth rows (go #2 miss list) are:
15, 19, 21, 24, 26, 27, 35, 40, 41, 46, 54, 60, 64, 73. Categorized:

### A. EPA rated_hp differs from the advertised figure (7 rows)

Rows **15, 19, 24, 26, 27, 54, 64**. The join picks the correct TCL
record; EPA's `RATED-HP` field itself is below (or in row 73's case
above) the manufacturer's SAE-certified figure. Raw record for each
is in `step_c_report.md`. Six are within 5% of truth; row 64 (Viper
560 vs 600) is 6.67%. Step D's AI pass is the only remaining lever
for these.

### B. EPA rated_hp higher than advertised (1 row)

Row **73** — 2006 Mercedes E55 AMG. Truth 469. Raw TCL (verified):

    2006.csv r1239: carline='E55 AMG' displ=5.4L cyl=8
                    hp=493 eng=M113-55SC efid=6MBXV05.5LBI

Backbone `E55 AMG` has `s_charger=S` (correct — M113K supercharged).
The join picks the right record; EPA's 493 is an over-declaration
relative to Mercedes' SAE-net 469 for the W211 E55 AMG. Same class
of finding as A, opposite direction. Not an outlier.

### C. Same-displacement multi-trim ambiguity (3 rows)

Rows **40, 41, 21**.

- **40** 2012 Camaro SS 1SS and **41** 2012 Camaro ZL1: EPA's
  TCL carline pool holds `[400; 420; 550]` (Camaro V6 + SS + ZL1
  variants, same 6.2L carline grouping). Truth 420 is in-set for
  40; 580 for 41 is not (ZL1 2012 was 580, EPA's 550 is the
  2010-11 figure carried forward).
- **21** 2012 Ford Mustang Boss 302 (truth 444). Raw TCL (verified):

      2012.csv r1148: carline='MUSTANG' displ=5.0L cyl=8
                      hp=400 eng=BZF1A80503 efid=BFMXV05.0VD5

  Only one Mustang 5.0L V8 record in 2012 TCL: the 400 hp GT. The
  Boss 302 (444 hp) is not filed as a separate carline. **Same
  class as 40/41, not an outlier.**

Nothing in the current rules can separate these without an
aftermarket signal or a curated trim list.

### D. Displacement tolerance collision (1 row) - see displ_cid_analysis.md

Row **46** 2009 Pontiac G8 GXP (truth 415). Raw TCL (verified):

    2009.csv r513: carline='G8' displ_L=6.0 displ_cid=364 cyl=8
                   hp=360 eng=1A efid=9GMXV06.0082

TCL has only the 6.0L L76 (360 hp). Backbone has G8 6.2L (LS3, GXP).
The current pre-2010 tolerance of 0.25 L accepts 6.0 vs 6.2
(|diff| = 0.2 L). The two are different engines (L76 vs LS3; 364
cid vs 376 cid, diff 12 cid). Cubic-inch tolerance ±3 cid would
reject this. Scope: see `displ_cid_analysis.md`.

### E. Backbone-TCL carline mismatch (1 row) - see row_35_investigation.md

Row **35** 2012 Subaru Impreza WRX base (truth 265). The 2012 WRX
and WRX STI do not merge in TCL; they are two distinct carlines
(`IMPREZA WAGON AWD` 265 hp and `IMPREZA AWD` 305 hp). Backbone's
`Impreza AWD` 2.5L row matches TCL `IMPREZA AWD` exactly and picks
up only the STI record. Details and raw rows in
`row_35_investigation.md`.

### F. Hybrid system vs engine (1 row)

Row **60** 2010 Prius. Truth 134 (system). EPA rated_hp 98 (engine
only). hp_note confirms this explicitly: the join lands on the ICE
rating; a hybrid-aware layer is needed to combine the two.

Total: 7 + 1 + 3 + 1 + 1 + 1 = **14** (matches the go-#2 miss list).
