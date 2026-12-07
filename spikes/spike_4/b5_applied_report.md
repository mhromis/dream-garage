# B5 applied: make crosswalk + fp_hp column

`join.py` now applies `make_crosswalk_exact.csv` as a rule:
a TCL make may match a backbone make when their pair has
exact-name evidence >= 3, with self-match always allowed.
Exact-name tier and PDF code tables stay applied.
MPG fingerprint is stored as `fp_hp` + `fp_confidence` on
every matched row but is NOT the matched rating.

## Match status overall

| status | B4 (before) | B5 (after) | delta |
|---|---|---|---|
| matched | 26,550 | 43,828 | +17,278 |
| no_name_match | 2,384 | 5,531 | +3,147 |
| no_tcl_year_make | 21,713 | 1,288 | -20,425 |

## Match status by era

### pre-1998 (fixed-width)

| status | before | after | delta |
|---|---|---|---|
| matched | 2,973 | 13,737 | +10,764 |
| no_name_match | 176 | 2,384 | +2,208 |
| no_tcl_year_make | 13,164 | 192 | -12,972 |
| **total** | **16,313** | **16,313** | **+0** |

matched %: **18.2% -> 84.2%**

### 1998-2009 (CSV, no brand col)

| status | before | after | delta |
|---|---|---|---|
| matched | 4,367 | 10,664 | +6,297 |
| no_name_match | 462 | 1,467 | +1,005 |
| no_tcl_year_make | 7,491 | 189 | -7,302 |
| **total** | **12,320** | **12,320** | **+0** |

matched %: **35.4% -> 86.6%**

### 2010+ (CSV/XLSX, brand col)

| status | before | after | delta |
|---|---|---|---|
| matched | 19,210 | 19,427 | +217 |
| no_name_match | 1,746 | 1,680 | -66 |
| no_tcl_year_make | 1,058 | 907 | -151 |
| **total** | **22,014** | **22,014** | **+0** |

matched %: **87.3% -> 88.2%**

## HP spread buckets overall (matched rows)

| bucket | B4 | B5 | delta |
|---|---|---|---|
| 0 | 20,246 | 33,716 | +13,470 |
| 1-5 | 594 | 1,121 | +527 |
| 6-20 | 1,072 | 1,912 | +840 |
| 21+ | 4,638 | 7,079 | +2,441 |

## HP spread buckets by era

### pre-1998 (fixed-width)

| bucket | before | after | delta |
|---|---|---|---|
| 0 | 1,692 | 9,883 | +8,191 |
| 1-5 | 154 | 533 | +379 |
| 6-20 | 255 | 851 | +596 |
| 21+ | 872 | 2,470 | +1,598 |

### 1998-2009 (CSV, no brand col)

| bucket | before | after | delta |
|---|---|---|---|
| 0 | 3,492 | 8,615 | +5,123 |
| 1-5 | 110 | 259 | +149 |
| 6-20 | 227 | 463 | +236 |
| 21+ | 538 | 1,327 | +789 |

### 2010+ (CSV/XLSX, brand col)

| bucket | before | after | delta |
|---|---|---|---|
| 0 | 15,062 | 15,218 | +156 |
| 1-5 | 330 | 329 | -1 |
| 6-20 | 590 | 598 | +8 |
| 21+ | 3,228 | 3,282 | +54 |

## fp_hp coverage (matched rows)

| fp_confidence | count |
|---|---|
| low | 42,642 |
| none | 1,186 |

### fp_hp coverage by era

| era | low | none |
|---|---|---|
| pre-1998 (fixed-width) | 13,733 | 4 |
| 1998-2009 (CSV, no brand col) | 10,664 | 0 |
| 2010+ (CSV/XLSX, brand col) | 18,245 | 1,182 |