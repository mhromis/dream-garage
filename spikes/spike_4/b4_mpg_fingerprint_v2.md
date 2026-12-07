# MPG fingerprint v2: decoy + coverage

## (a) Decoy test

For each backbone row whose join is already unambiguous (spread 0),
inject one additional TCL record from the same (year, make) with a
different rated horsepower and valid MPG data. Rerun the fingerprint.
Correct answer = the original unique HP.

- spread-0 backbone rows with MPG data: **20,246**
- eligible (had at least one decoy candidate): **19,959**
- fingerprint picked the **original** HP despite decoy: **16,524** (82.8%)
- fingerprint was fooled by the decoy: **3,435** (17.2%)

### Example fails (fingerprint picked the decoy)

| year | make | model | correct HP | decoy HP | fingerprint picked | UCity | UHwy |
|---|---|---|---|---|---|---|---|
| 1993 | Volvo | 240 | 114 | 201 | 201 | 23.3333 | 36.0 |
| 1993 | Audi | 100 | 172 | 276 | 276 | 21.0 | 31.0 |
| 1993 | Audi | 100 | 172 | 276 | 276 | 21.0 | 33.3333 |
| 1993 | BMW | 740i | 280 | 295 | 295 | 17.7778 | 28.0 |
| 1993 | Ford | Taurus | 140 | 170 | 170 | 23.0 | 38.0 |
| 1993 | Ford | Thunderbird | 210 | 145 | 145 | 19.0 | 31.0 |
| 1993 | Volvo | 850 | 168 | 114 | 114 | 22.2222 | 36.0 |
| 1993 | Volvo | 850 | 168 | 162 | 162 | 23.0 | 38.0 |

## (b) Coverage test

For each backbone (year, make_norm, model_norm) group whose
union of candidate HP values has 2 or more distinct ratings,
does every rating end up as the fingerprint pick for at least
one backbone row in the group?

- groups with 2+ candidate ratings: **5,463**
- all ratings covered by at least one row: **2,022** (37.0%)
- partial coverage (some rating never picked): **3,441** (63.0%)

### 15 partial-coverage examples

| year | make | model | candidate HP union | HP values that were picked |
|---|---|---|---|---|
| 1993 | FORD | THUNDERBIRD | 140;205;210 | 205;210 |
| 1985 | FORD | E150 CLUB WAGON | 120;142;154;201 | 120;142;154 |
| 1993 | VOLVO | 940 | 114;162 | 162 |
| 1993 | SAAB | 9000 | 150;200 | 150 |
| 1993 | FORD | ESCORT WAGON | 88;125 | 125 |
| 1993 | HONDA | ACCORD WAGON | 125;140 | 140 |
| 1993 | VOLVO | 940 WAGON | 114;162 | 162 |
| 1993 | FORD | F150 PICKUP 2WD | 150;185;205 | 185;205 |
| 1993 | FORD | F150 PICKUP 4WD | 150;185;205 | 185;205 |
| 1993 | FORD | EXPLORER 2WD | 169;170 | 170 |
| 1993 | ISUZU | TROOPER | 175;190 | 190 |
| 1994 | FORD | PROBE | 114;118;160;164 | 118;160 |
| 1994 | HONDA | CIVIC | 70;102;125 | 125 |
| 1994 | HONDA | CIVIC HB VX | 70;91;92;102;125 | 125 |
| 1994 | HONDA | PRELUDE | 135;160;185 | 160;185 |

### 1996 Mustang and 1993 Thunderbird: every backbone row

| year | make | model | displ | cyl | trany | drive | eng_dscr | sCharger | tCharger | UCity | UHwy | comb08U | HP union | picked HP |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1993 | Ford | Thunderbird | 3.8 | 6 | Automatic 4-spd | Rear-Wheel Drive | (FFS) |  |  | 21.1111 | 34.0 | 0.0 | 140;205;210 | 210 |
| 1993 | Ford | Thunderbird | 3.8 | 6 | Automatic 4-spd | Rear-Wheel Drive | (FFS)      (S-CHARGE) | S |  | 19.0 | 29.0 | 0.0 | 140;205;210 | 210 |
| 1993 | Ford | Thunderbird | 3.8 | 6 | Manual 5-spd | Rear-Wheel Drive | (FFS)      (S-CHARGE) | S |  | 19.0 | 31.0 | 0.0 | 140;205;210 | 210 |
| 1993 | Ford | Thunderbird | 5.0 | 8 | Automatic 4-spd | Rear-Wheel Drive | (FFS) |  |  | 19.0 | 30.7692 | 0.0 | 140;205;210 | 205 |
| 1996 | Ford | Mustang | 3.8 | 6 | Automatic 4-spd | Rear-Wheel Drive | (FFS) |  |  | 22.0 | 38.0 | 0.0 | 140;145;210;300 | 145 |
| 1996 | Ford | Mustang | 3.8 | 6 | Manual 5-spd | Rear-Wheel Drive | (FFS) |  |  | 22.0 | 38.0 | 0.0 | 140;145;210;300 | 140 |
| 1996 | Ford | Mustang | 4.6 | 8 | Automatic 4-spd | Rear-Wheel Drive | (FFS) |  |  | 19.0 | 31.0 | 0.0 | 140;145;210;300 | 210 |
| 1996 | Ford | Mustang | 4.6 | 8 | Manual 5-spd | Rear-Wheel Drive | (FFS) |  |  | 20.0 | 35.0 | 0.0 | 140;145;210;300 | 210 |
| 1996 | Ford | Mustang | 4.6 | 8 | Manual 5-spd | Rear-Wheel Drive | (FFS) |  |  | 20.0 | 33.3333 | 0.0 | 140;145;210;300 | 210 |