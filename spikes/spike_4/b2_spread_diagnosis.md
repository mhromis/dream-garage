# 21+ hp bucket: spread diagnosis

Bucket total: 9015 backbone rows with HP spread of 21+.

## Identical vs different matched carline strings

- identical carline across all matches: **1087** (12.1%)
- different carline strings: **7928** (87.9%)

## After narrowing by transmission (auto/manual) and drive

Spread recomputed on the subset of candidates whose TCL
transmission code and drive code match the backbone row's.
If narrowing would eliminate all candidates, the original set is kept.

| new spread bucket | rows | % of bucket |
|---|---|---|
| 0 | 1412 | 15.7% |
| 1-5 | 112 | 1.2% |
| 6-20 | 98 | 1.1% |
| 21+ | 7393 | 82.0% |

Rows where narrowing collapsed the candidates to a single HP value: **1412** (15.7% of the bucket).

## 15 examples

| year | make | backbone model | displ | drive/trany | matched carlines | HP values | spread | after trans+drive narrowing |
|---|---|---|---|---|---|---|---|---|
| 1985 | Ford | Mustang | 2.3 | Rear-Wheel Drive / Automatic 3-spd | MUSTANG | 88;130 | 42 | 88;130 (spread 42, n=11/11) |
| 1985 | Ford | Mustang | 2.3 | Rear-Wheel Drive / Manual 4-spd | MUSTANG | 88;130 | 42 | 88;130 (spread 42, n=11/11) |
| 1985 | Ford | Mustang | 2.3 | Rear-Wheel Drive / Manual 5-spd | MUSTANG | 88;130 | 42 | 88;130 (spread 42, n=11/11) |
| 1996 | Ford | Mustang | 4.6 | Rear-Wheel Drive / Automatic 4-spd | MUSTANG | 210;300 | 90 | 210;300 (spread 90, n=10/10) |
| 1996 | Ford | Mustang | 4.6 | Rear-Wheel Drive / Manual 5-spd | MUSTANG | 210;300 | 90 | 210;300 (spread 90, n=10/10) |
| 1996 | Ford | Mustang | 4.6 | Rear-Wheel Drive / Manual 5-spd | MUSTANG | 210;300 | 90 | 210;300 (spread 90, n=10/10) |
| 1985 | Ford | Mustang | 2.3 | Rear-Wheel Drive / Automatic 3-spd | MUSTANG | 88;130 | 42 | 88;130 (spread 42, n=11/11) |
| 1985 | Ford | Mustang | 2.3 | Rear-Wheel Drive / Manual 4-spd | MUSTANG | 88;130 | 42 | 88;130 (spread 42, n=11/11) |
| 1993 | Ford | Taurus | 3.0 | Front-Wheel Drive / Automatic 4-spd | TAURUS | 140;220 | 80 | 140;220 (spread 80, n=3/3) |
| 1993 | Ford | Taurus SHO | 3.0 | Front-Wheel Drive / Manual 5-spd | TAURUS | 140;220 | 80 | 140;220 (spread 80, n=3/3) |
| 1993 | Ford | Thunderbird | 3.8 | Rear-Wheel Drive / Automatic 4-spd | THUNDERBIRD | 140;210 | 70 | 140;210 (spread 70, n=3/3) |
| 1993 | Ford | Thunderbird | 3.8 | Rear-Wheel Drive / Manual 5-spd | THUNDERBIRD | 140;210 | 70 | 140;210 (spread 70, n=3/3) |
| 1985 | Ford | E150 Club Wagon | 4.9 | Rear-Wheel Drive / Automatic 3-spd | E150 CLUB WAGON, E150 ECONOLINE 2WD | 120;132;142 | 22 | 120;132;142 (spread 22, n=19/19) |
| 1985 | Ford | E150 Club Wagon | 4.9 | Rear-Wheel Drive / Automatic 4-spd | E150 CLUB WAGON, E150 ECONOLINE 2WD | 120;132;142 | 22 | 120;132;142 (spread 22, n=19/19) |
| 1985 | Ford | E150 Club Wagon | 4.9 | Rear-Wheel Drive / Manual 4-spd | E150 CLUB WAGON, E150 ECONOLINE 2WD | 120;132;142 | 22 | 120;132;142 (spread 22, n=19/19) |