# Spike 4 truth file: notes

## Method
- Every value comes from a page fetched in this session (WebSearch to find the URL, then WebFetch). Nothing was filled from memory. The sources were Wikipedia generation articles, manufacturer pages (BMW, Honda, Subaru, VW, Ford, Toyota, Ferrari, Stellantis), and spec aggregators (cars.com, Edmunds, carspecs.us, TrueDelta, autotk, LMR, CarEdge, auto123).
- Horsepower: two agreeing US-rating sources are required. Some pages list only a metric figure (kW or PS) for a non-US market, mostly Wikipedia tables. Where that figure is the only dissent, hp is filled from the US sources, the metric figure goes in hp_note, and check_me=yes. Where a source states a different US rating, hp is left blank.
- Weight: the range covers trim-specific curb weights. TrueDelta lists one curb weight per body style, which repeats across trims, so those figures are recorded in notes but not used in ranges. Caveat: cars.com, Edmunds, carspecs and autotk probably license the same data vendor, so their agreement is weaker than it looks.

## Lead decisions (applied in follow-up)
- 3+ sources agree and the dissent is a single aggregator: majority value accepted, dissent noted. Applied to row 26 (Bullitt: 480 hp; CarBuzz 475 noted; check_me stays yes).
- Only manufacturer figure is metric: convert and use it. Row 65 NOT changed: no Ferrari or press-kit source giving 425 PS/CV was found. Ferrari.com states "425 hp", and only Wikipedia gives 425 PS. hp stays blank; it would be 419 if the rule is applied to Wikipedia's figure.
- Hybrids: hp = system output. Row 60 keeps 134 hp. The engine-only figure (98 hp, Toyota brochure and Wikipedia XW30) is now in hp_note.
- Row 61 (Tesla): hp stays blank and the row is excluded from hp scoring.

## Follow-up resolutions
- Row 16 (2016 Golf R): set to 292 hp from the Volkswagen of America release text (Herndon, VA dateline, reproduced on conceptcarz) and the Volkswagen Canada release (2016 Golf R, 292 hp). Wikipedia's 280 PS (276 hp) is its "hot climate" market calibration and contradicts VW's North American figure. check_me changed to no.
- Row 57 (2004 RX-8 6MT): set to 238 hp. Mazda first advertised 247 hp (207 for the automatic) as a pre-certification estimate. Mazda revised it to 238 hp (197 for the automatic) after EPA certification in August 2003 (auto123, just-auto, and Reuters via The Auto Channel, all quoting Mazda). No Mazda press release was found, and no 2004-dated source supports Wikipedia's 232/237. check_me stays yes.
- Row 75 (2008 Grand Cherokee SRT8): set to 420 hp. No 2008-MY Chrysler release with an hp figure was found. The 2008 launch release names the 6.1 HEMI without a number. Chrysler releases for the 2007, 2009 and 2010 model years all say 420 hp, and cars.com agrees. Edmunds and the Wikipedia spec table say 425, possibly confused with the 2008 300C SRT8, which Chrysler rated 425 hp. check_me stays yes.
- Row 40 now covers the manual SS only (LS3, 426 hp, M6). Added row 77: 2012 Camaro SS with the 6-speed automatic (L99, 400 hp; Wikipedia and velocityjournal). Its weight of 3902 lb comes from velocityjournal only (check_me yes); Wikipedia's 2010 automatic figure is 3913 lb.

## Disagreements found
| id | field | values | sources |
|---|---|---|---|
| 2 | hp | 300 vs 306 | cars.com, TrueDelta, carspecs, Edmunds vs Wikipedia E90 (228 kW) |
| 4 / 5 | hp | 240 vs 241; 300 vs 302 | cars.com, TrueDelta vs Wikipedia F30 (kW-derived) |
| 6 | hp | 425 vs "414 to 425" | cars.com, carspecs, duPont vs Wikipedia M3 (ambiguous) |
| 11 / 14 / 15 | hp | 200/210/220 vs 207/217/227 | cars.com, TrueDelta, Edmunds vs Wikipedia Mk6/Mk7 (European PS ratings) |
| 13 | hp | 170 vs 150 | cars.com, TrueDelta, Wikipedia vs carspecs.us 4dr TSI S page (page also says 2.0 L, so treated as an error) |
| 13 | weight | 2963-3023 vs 3080 | cars.com, Edmunds vs carspecs (same faulty page) |
| 15 | transmission | 6-spd DSG vs 7-spd DSG with PP | TrueDelta vs Wikipedia Mk7 table |
| 16 | hp | 292 vs 276 | cars.com, TrueDelta, Edmunds vs Wikipedia ("hot climate" markets including US). hp blank |
| 17 / 18 | hp | 241 vs 242; 315 vs 316 | VW newsroom, cars.com vs Wikipedia Mk8 table (text agrees with VW) |
| 21 | hp | 444 vs 440 (est.) | Wikipedia, cars.com, LMR vs preliminary Ford spec sheet |
| 26 | hp | 480 vs 475 | Wikipedia, cars.com, Edmunds, LMR vs CarBuzz. hp blank |
| 26 | weight | 3705 vs 3850 | cars.com, CarEdge, CarBuzz (3705 = GT base, likely reused) vs Edmunds, LMR |
| 27 | weight | 3868 vs 3913 | cars.com vs LMR |
| 29 | weight | 4171 / 4183 / 4225 | LMR / cars.com / unconfirmed dealer guide (Motor1) |
| 34 | hp | 315 vs 316 vs 325 | Honda, cars.com vs Wikipedia Type R (320 PS) vs Wikipedia 11th gen (330 PS) |
| 40 | hp | 426 (manual) vs 400 (auto) | Wikipedia, cars.com (difference depends on transmission, so this is not an error) |
| 47 / 48 | hp | 295 vs 291; 265 vs 261/266 | cars.com, Edmunds, carspecs vs Wikipedia 987 |
| 50 | weight | 4224 vs 4368 | autotk vs cars.com, carspecs |
| 51 | hp / weight | 300 vs 296; 3746 vs 3836 | Edmunds, carspecs vs Wikipedia; Edmunds vs carspecs (both 6MT) |
| 55 | hp | 301 vs 300 | cars.com, autotk, Toyota 2020 release vs Wikipedia XV70 table (its text says 301) |
| 57 | hp | 238 vs 232 / 237 | cars.com, TrueDelta vs Wikipedia (launch claim / revised NA rating). hp blank |
| 58 / 59 | hp | 255 vs 252; 116 vs 115 | Edmunds, carspecs, Moss vs Wikipedia (metric) |
| 61 | hp | 455 vs 450 | cars.com vs TrueDelta (Tesla publishes no rating). hp blank |
| 63 | hp | 480 vs 473 / 478 | cars.com, Edmunds vs Wikipedia (two internal values) |
| 65 | hp | 425 vs 419 | Ferrari.com, supercars.net, conceptcarz vs Wikipedia (425 PS). hp blank |
| 65 | weight | 2822 vs 3153 (curb), 2601 dry | supercars.net vs Wikipedia. weight blank |
| 68 / 70 | hp | 333 vs 329; 365 vs 368 | cars.com, TTAC, Edmunds vs Wikipedia (metric) |
| 72 | hp / weight | 416 vs 417; 3780 vs 3825 | autotk, carspecs vs Wikipedia |
| 73 | weight | 4409-4410 vs 4087 | carspecs, auto123 vs autotk (likely a sedan figure) |
| 74 | transmission | 4R75E vs 4R70W | Wikipedia vs MSP evaluation reports |
| 75 | hp | 420 vs 425 | cars.com, Wikipedia text vs Edmunds, Wikipedia table. hp blank |
| 75 | weight | 4712 vs 4819 | cars.com vs Edmunds |
| 62 | weight | 5525 vs 5697 | SuperCab (cars.com, CarEdge) vs SuperCrew (Edmunds) |

## Rows with blanks
- hp blank: 61 (Tesla, excluded from scoring) and 65 (360 Challenge Stradale, see Lead decisions). Rows 16, 26, 57 and 75 were resolved in the follow-up.
- Weight blank (2 rows):
  - 65: the curb weights in the sources disagree by more than 300 lb.
  - 74: no MY2009 source was found. Adjacent-year figures are in weight_note.
- Weight single-sourced and not a curb weight:
  - 43 (SS 1LE): Car and Driver as-tested weight.
  - 52 (Police Interceptor): Michigan State Police test weight.
- Other blanks:
  - 57 and 58 (rotary engines): cylinders left blank.
  - 61 (EV): displacement, cylinders, gen_years and gen_source left blank.

## Ambiguous rows and choices made
- 10, 11, 13, 14 (Golf/GTI): the body wasn't specified, so I chose the 4-door hatch. The 2012 4dr Golf 2.5 was automatic-only, but transmissions_offered lists both transmissions for the model year.
- 17 (2022 GTI) and 39 (2022 WRX): the trim wasn't specified, so I chose the base trim with the manual (GTI S manual; WRX base 6MT).
- 37 (2016 WRX): I chose the base manual.
- 40 / 77 (2012 Camaro SS): split by transmission. Row 40 is the manual (LS3, 426 hp); row 77 is the automatic (L99, 400 hp).
- 49 (1997 LS 400): rated 260 hp. The 290 hp figure applies only from the 1998 model year (VVT-i).
- 57 (RX-8 "manual"): TrueDelta also lists a 197 hp 5-speed manual, but Wikipedia says the 5-speed was not sold in North America. I chose the 6-speed manual.
- 60 (Prius): the hp is the 134 hp net system output. The engine alone makes 98 hp. Decide which one the EPA-derived pipeline should match.
- 62 (Raptor): the cab wasn't specified, so the weight range covers both SuperCab and SuperCrew.
- 65 (360 Challenge Stradale): US sale for the 2004 model year was not verified.
- 74 (Crown Vic): the second hp source and all weight figures are from adjacent model years.
- 8 (M340i): cars.com and CarEdge describe 48V mild-hybrid assist. Aspiration is recorded as turbo.
- 33 (2017 Type R): the cars.com page is labeled "Touring Manual" but shows the Type R's specs.
