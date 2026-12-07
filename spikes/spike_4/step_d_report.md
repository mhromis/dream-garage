# Step D scoring (AI vs truth vs EPA rated_hp)

## Overall (75 rows)

| bucket | AI | EPA |
|---|---|---|
| within_2 | 71 | 53 |
| within_5 | 0 | 6 |
| off | 4 | 7 |
| no_epa | 0 | 9 |

- domain_overlap (>=2 source classes cited for HP): 56

## same_engine_tune (8 rows)

| bucket | AI | EPA |
|---|---|---|
| within_2 | 8 | 4 |
| within_5 | 0 | 4 |

- domain_overlap (>=2 source classes cited for HP): 7

## same_name_diff_engine (6 rows)

| bucket | AI | EPA |
|---|---|---|
| within_2 | 6 | 5 |
| no_epa | 0 | 1 |

- domain_overlap (>=2 source classes cited for HP): 6

## Per-row (AI vs truth vs EPA)

| id | year | make | model/trim | truth hp | AI hp | AI err | AI bucket | EPA hps | EPA err | EPA bucket | sources | overlap |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2008 | BMW | 328i / 328i | 230 | 230 | 0.0% | within_2 | 230 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 2 | 2008 | BMW | 335i / 335i | 300 | 300 | 0.0% | within_2 | 300 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 3 | 2008 | BMW | M3 / M3 | 414 | 414 | 0.0% | within_2 | 414 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 4 | 2013 | BMW | 328i / 328i | 240 | 240 | 0.0% | within_2 | 240;241 | 0.0% | within_2 | aggregator;other | no |
| 5 | 2013 | BMW | 335i / 335i | 300 | 300 | 0.0% | within_2 | 300 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 6 | 2016 | BMW | M3 / M3 | 425 | 425 | 0.0% | within_2 | 425 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 7 | 2020 | BMW | 330i / 330i | 255 | 255 | 0.0% | within_2 | 255 | 0.0% | within_2 | aggregator;other | no |
| 8 | 2021 | BMW | M340i / M340i | 382 | 382 | 0.0% | within_2 | 382 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 9 | 2021 | BMW | M3 / base (manual) | 473 | 473 | 0.0% | within_2 |  | None% | no_epa | aggregator;other | no |
| 10 | 2012 | Volkswagen | Golf / 2.5L | 170 | 170 | 0.0% | within_2 |  | None% | no_epa | aggregator;other;wikipedia | yes |
| 11 | 2012 | Volkswagen | GTI / base | 200 | 200 | 0.0% | within_2 | 200 | 0.0% | within_2 | aggregator;other | no |
| 12 | 2012 | Volkswagen | Golf R / base | 256 | 256 | 0.0% | within_2 | 256 | 0.0% | within_2 | aggregator;manufacturer;other | yes |
| 13 | 2015 | Volkswagen | Golf / 1.8T (TSI) | 170 | 170 | 0.0% | within_2 | 150;170 | 0.0% | within_2 | aggregator;other | no |
| 14 | 2015 | Volkswagen | GTI / S (no Performance Package) | 210 | 210 | 0.0% | within_2 | 211 | 0.48% | within_2 | aggregator;other;wikipedia | yes |
| 15 | 2016 | Volkswagen | GTI / w/ Performance Package | 220 | 220 | 0.0% | within_2 | 211 | 4.09% | within_5 | aggregator;other | no |
| 16 | 2016 | Volkswagen | Golf R / base | 292 | 292 | 0.0% | within_2 | 292 | 0.0% | within_2 | aggregator;other | no |
| 17 | 2022 | Volkswagen | GTI / S | 241 | 241 | 0.0% | within_2 |  | None% | no_epa | aggregator;other;wikipedia | yes |
| 18 | 2022 | Volkswagen | Golf R / base | 315 | 315 | 0.0% | within_2 | 315 | 0.0% | within_2 | aggregator;manufacturer;other | yes |
| 19 | 2010 | Ford | Mustang / V6 | 210 | 210 | 0.0% | within_2 | 202 | 3.81% | within_5 | aggregator;other | no |
| 20 | 2010 | Ford | Mustang / GT | 315 | 315 | 0.0% | within_2 | 315 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 21 | 2012 | Ford | Mustang / Boss 302 | 444 | 444 | 0.0% | within_2 | 400 | 9.91% | off | aggregator;other;wikipedia | yes |
| 22 | 2013 | Ford | Shelby GT500 / base | 662 | 662 | 0.0% | within_2 |  | None% | no_epa | aggregator;other;wikipedia | yes |
| 23 | 2015 | Ford | Mustang / EcoBoost | 310 | 310 | 0.0% | within_2 | 310 | 0.0% | within_2 | other;wikipedia | no |
| 24 | 2015 | Ford | Mustang / GT | 435 | 435 | 0.0% | within_2 | 420 | 3.45% | within_5 | aggregator;other;wikipedia | yes |
| 25 | 2018 | Ford | Mustang / GT | 460 | 460 | 0.0% | within_2 | 460 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 26 | 2019 | Ford | Mustang / Bullitt | 480 | 480 | 0.0% | within_2 | 460 | 4.17% | within_5 | aggregator;other;wikipedia | yes |
| 27 | 2021 | Ford | Mustang / Mach 1 | 480 | 480 | 0.0% | within_2 | 460 | 4.17% | within_5 | aggregator;other;wikipedia | yes |
| 28 | 2016 | Ford | Shelby GT350 / base | 526 | 526 | 0.0% | within_2 | 526 | 0.0% | within_2 | aggregator;other | no |
| 29 | 2020 | Ford | Shelby GT500 / base | 760 | 760 | 0.0% | within_2 | 526;760 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 30 | 2008 | Honda | Civic / EX | 140 | 140 | 0.0% | within_2 | 113;140;197 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 31 | 2008 | Honda | Civic / Si | 197 | 140 | 28.93% | off | 113;140;197 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 32 | 2017 | Honda | Civic / Si | 205 | 205 | 0.0% | within_2 | 174;180;205 | 0.0% | within_2 | aggregator;manufacturer;other;wikipedia | yes |
| 33 | 2017 | Honda | Civic Type R / Touring | 306 | 306 | 0.0% | within_2 | 153;158;306 | 0.0% | within_2 | aggregator;manufacturer;other;wikipedia | yes |
| 34 | 2023 | Honda | Civic Type R / base | 315 | 315 | 0.0% | within_2 | 158;315 | 0.0% | within_2 | aggregator;manufacturer;other;wikipedia | yes |
| 35 | 2012 | Subaru | Impreza WRX / base | 265 | 265 | 0.0% | within_2 | 305 | 15.09% | off | aggregator;other;wikipedia | yes |
| 36 | 2012 | Subaru | Impreza WRX STI / base | 305 | 265 | 13.11% | off | 305 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 37 | 2016 | Subaru | WRX / base | 268 | 268 | 0.0% | within_2 | 268 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 38 | 2016 | Subaru | WRX STI / base | 305 | 305 | 0.0% | within_2 |  | None% | no_epa | aggregator;manufacturer;other;wikipedia | yes |
| 39 | 2022 | Subaru | WRX / base | 271 | 271 | 0.0% | within_2 | 271 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 40 | 2012 | Chevrolet | Camaro / SS (1SS) 6-speed manual | 426 | 426 | 0.0% | within_2 | 400;420;550 | 1.41% | within_2 | aggregator;other;wikipedia | yes |
| 41 | 2012 | Chevrolet | Camaro / ZL1 | 580 | 580 | 0.0% | within_2 | 400;420;550 | 5.17% | off | aggregator;other;wikipedia | yes |
| 42 | 2017 | Chevrolet | Camaro / SS (1SS) | 455 | 455 | 0.0% | within_2 | 455;650 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 43 | 2017 | Chevrolet | Camaro / SS 1LE | 455 | 455 | 0.0% | within_2 | 455;650 | 0.0% | within_2 | aggregator;manufacturer;other;wikipedia | yes |
| 44 | 2017 | Chevrolet | Camaro / ZL1 | 650 | 650 | 0.0% | within_2 | 455;650 | 0.0% | within_2 | aggregator;manufacturer;other;wikipedia | yes |
| 45 | 2008 | Pontiac | G8 / GT | 361 | 361 | 0.0% | within_2 | 360 | 0.28% | within_2 | manufacturer;other | no |
| 46 | 2009 | Pontiac | G8 / GXP | 415 | 415 | 0.0% | within_2 | 360 | 13.25% | off | manufacturer;other | no |
| 47 | 2006 | Porsche | Cayman / S | 295 | 295 | 0.0% | within_2 | 295 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 48 | 2009 | Porsche | Cayman / base | 265 | 265 | 0.0% | within_2 |  | None% | no_epa | aggregator;other | no |
| 49 | 1997 | Lexus | LS 400 / base | 260 | 260 | 0.0% | within_2 |  | None% | no_epa | aggregator;other;wikipedia | yes |
| 50 | 2010 | Ford | Taurus / SHO | 365 | 365 | 0.0% | within_2 | 263;365 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 51 | 2004 | Volvo | V70 / R | 300 | 300 | 0.0% | within_2 | 165;168;208;247;300 | 0.0% | within_2 | aggregator;other | no |
| 52 | 2013 | Ford | Police Interceptor Sedan / 3.5L EcoBoost AWD | 365 | 365 | 0.0% | within_2 |  | None% | no_epa | aggregator;other;wikipedia | yes |
| 53 | 2013 | Fiat | 500 / Abarth | 160 | 160 | 0.0% | within_2 | 100;160 | 0.0% | within_2 | aggregator;manufacturer;other | yes |
| 54 | 2015 | Dodge | Charger / R/T | 370 | 370 | 0.0% | within_2 | 359 | 2.97% | within_5 | aggregator;other;wikipedia | yes |
| 55 | 2019 | Toyota | Camry / XSE V6 | 301 | 301 | 0.0% | within_2 | 301 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 56 | 2013 | Lexus | GS 350 / RWD | 306 | 306 | 0.0% | within_2 | 306 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 57 | 2004 | Mazda | RX-8 / 6MT | 238 | 238 | 0.0% | within_2 | 197;238 | 0.0% | within_2 | aggregator;other | no |
| 58 | 1993 | Mazda | RX-7 / base | 255 | 255 | 0.0% | within_2 | 255 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 59 | 1990 | Mazda | MX-5 Miata / base | 116 | 105 | 9.48% | off | 105;116 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 60 | 2010 | Toyota | Prius / (grade not specified) | 134 | 98 | 26.87% | off | 98 | 26.87% | off | aggregator;other | no |
| 62 | 2019 | Ford | F-150 / Raptor | 450 | 450 | 0.0% | within_2 | 375;450 | 0.0% | within_2 | aggregator;manufacturer;other;wikipedia | yes |
| 63 | 2009 | Nissan | GT-R / base | 480 | 480 | 0.0% | within_2 | 480 | 0.0% | within_2 | aggregator;other | no |
| 64 | 2008 | Dodge | Viper / SRT-10 | 600 | 600 | 0.0% | within_2 | 560 | 6.67% | off | aggregator;manufacturer;other;wikipedia | yes |
| 66 | 2005 | Lotus | Elise / base | 190 | 190 | 0.0% | within_2 | 190 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 67 | 2010 | Mercedes-Benz | C300 / Sport / Luxury (RWD) | 228 | 228 | 0.0% | within_2 | 228 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 68 | 2010 | Audi | S4 / Premium Plus | 333 | 333 | 0.0% | within_2 | 333 | 0.0% | within_2 | aggregator;other | no |
| 69 | 2006 | Chevrolet | Corvette / Z06 | 505 | 505 | 0.0% | within_2 | 505 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 70 | 2023 | Genesis | G70 / 3.3T RWD | 365 | 365 | 0.0% | within_2 | 368 | 0.82% | within_2 | aggregator;other;wikipedia | yes |
| 71 | 2023 | Toyota | GR Supra / 2.0 | 255 | 255 | 0.0% | within_2 |  | None% | no_epa | aggregator;manufacturer;other | yes |
| 72 | 2008 | Lexus | IS F / base | 416 | 416 | 0.0% | within_2 | 416 | 0.0% | within_2 | aggregator;other | no |
| 73 | 2006 | Mercedes-Benz | E55 AMG / base | 469 | 469 | 0.0% | within_2 | 493 | 5.12% | off | aggregator;other;wikipedia | yes |
| 74 | 2009 | Ford | Crown Victoria Police Interceptor / P71 | 250 | 250 | 0.0% | within_2 | 250 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 75 | 2008 | Jeep | Grand Cherokee / SRT8 | 420 | 420 | 0.0% | within_2 | 425 | 1.19% | within_2 | aggregator;other;wikipedia | yes |
| 76 | 1998 | BMW | 540i / 540i / 540iA | 282 | 282 | 0.0% | within_2 | 282 | 0.0% | within_2 | aggregator;other;wikipedia | yes |
| 77 | 2012 | Chevrolet | Camaro / SS 6-speed automatic (L99) | 400 | 400 | 0.0% | within_2 | 400;420;550 | 0.0% | within_2 | aggregator;other;wikipedia | yes |

---

## Appendix: Domain breakdown and curb weights

### AI hp accuracy by truth source class

Truth source classes come from hp_source_1 / hp_source_2 URLs.

| truth class | result |
|---|---|
| manufacturer or wikipedia cited | n=39  within_2=37 (94.9%)  within_5=0  off=2 |
| aggregator only | n=35  within_2=33 (94.3%)  within_5=0  off=2 |
| other | n=1  within_2=1 (100.0%)  within_5=0  off=0 |

### AI hp accuracy by AI/truth source overlap

Overlap by class (both cite at least one of manufacturer/wikipedia/aggregator):

| overlap | result |
|---|---|
| share a class | n=75  within_2=71 (94.7%)  within_5=0  off=4 |
| no shared class | 0 rows |

Overlap by exact domain (same hostname cited for hp):

| overlap | result |
|---|---|
| share a domain | n=57  within_2=56 (98.2%)  within_5=0  off=1 |
| no shared domain | n=18  within_2=15 (83.3%)  within_5=0  off=3 |

### AI curb weight vs truth range (widened +-3%)

| source | in band | out of band | missing | in-band rate |
|---|---|---|---|---|
| AI `curb_weight_lb` | 69 | 5 | 1 | 92.0% |
| EPA `etw_minus_300` | 39 | 26 | 10 | 52.0% |

Per-row (truth range shown as low-high, err vs midpoint):

| id | year make model trim | truth_lb | ai_lb | ai_in | ai_err | etw-300 | etw_in | etw_err |
|---|---|---|---|---|---|---|---|---|
| 1 | 2008 BMW 328i 328i | 3340-3340 | 3340 | yes | +0 | 3450 | no | +110 |
| 2 | 2008 BMW 335i 335i | 3593-3594 | 3571 | yes | -22 | 3575 | yes | -18 |
| 3 | 2008 BMW M3 M3 | 3704-3704 | 3704 | yes | +0 | 3700 | yes | -4 |
| 4 | 2013 BMW 328i 328i | 3360-3406 | 3360 | yes | -23 | 3450 | yes | +67 |
| 5 | 2013 BMW 335i 335i | 3545-3571 | 3545 | yes | -13 | 3575 | yes | +17 |
| 6 | 2016 BMW M3 M3 | 3540-3540 | 3540 | yes | +0 | 3575 | yes | +35 |
| 7 | 2020 BMW 330i 330i | 3582-3589 | 3582 | yes | -4 | 3575 | yes | -10 |
| 8 | 2021 BMW M340i M340i | 3849-3849 | 3968 | no | +119 | 3950 | yes | +101 |
| 9 | 2021 BMW M3 base (manual) | 3840-3840 | 3840 | yes | +0 | - | - | - |
| 10 | 2012 Volkswagen Golf 2.5L | 3023-3023 | 3023 | yes | +0 | - | - | - |
| 11 | 2012 Volkswagen GTI base | 3113-3213 | 3080 | yes | -83 | 3075 | yes | -88 |
| 12 | 2012 Volkswagen Golf R base | 3325-3325 | 3325 | yes | +0 | 3325 | yes | +0 |
| 13 | 2015 Volkswagen Golf 1.8T (TSI) | 2963-3023 | 2901 | yes | -92 | 3200 | no | +207 |
| 14 | 2015 Volkswagen GTI S (no Performance Package) | 3031-3031 | 2972 | yes | -59 | 3200 | no | +169 |
| 15 | 2016 Volkswagen GTI w/ Performance Package | 3031-3086 | 2972 | yes | -86 | 3200 | no | +142 |
| 16 | 2016 Volkswagen Golf R base | 3283-3305 | 3283 | yes | -11 | 3325 | yes | +31 |
| 17 | 2022 Volkswagen GTI S | 3113-3113 | 3113 | yes | +0 | - | - | - |
| 18 | 2022 Volkswagen Golf R base | 3417-3481 | 3481 | yes | +32 | 3450 | yes | +1 |
| 19 | 2010 Ford Mustang V6 | 3400-3401 | 3401 | yes | +0 | 3575 | no | +174 |
| 20 | 2010 Ford Mustang GT | 3534-3534 | 3533 | yes | -1 | 3700 | no | +166 |
| 21 | 2012 Ford Mustang Boss 302 | 3631-3631 | 3631 | yes | +0 | 3700 | yes | +69 |
| 22 | 2013 Ford Shelby GT500 base | 3850-3850 | 3850 | yes | +0 | - | - | - |
| 23 | 2015 Ford Mustang EcoBoost | 3532-3532 | 3532 | yes | +0 | 3700 | no | +168 |
| 24 | 2015 Ford Mustang GT | 3705-3705 | 3705 | yes | +0 | 3950 | no | +245 |
| 25 | 2018 Ford Mustang GT | 3705-3705 | 3705 | yes | +0 | 3950 | no | +245 |
| 26 | 2019 Ford Mustang Bullitt | 3705-3850 | 3850 | yes | +72 | 3950 | yes | +172 |
| 27 | 2021 Ford Mustang Mach 1 | 3868-3913 | 3868 | yes | -22 | 3950 | yes | +60 |
| 28 | 2016 Ford Shelby GT350 base | 3760-3760 | 3760 | yes | +0 | 3700 | yes | -60 |
| 29 | 2020 Ford Shelby GT500 base | 4171-4183 | 4182 | yes | +5 | 4200 | yes | +23 |
| 30 | 2008 Honda Civic EX | 2738-2806 | 2738 | yes | -34 | 2825 | yes | +53 |
| 31 | 2008 Honda Civic Si | 2886-2886 | 2586 | no | -300 | 2825 | yes | -61 |
| 32 | 2017 Honda Civic Si | 2889-2889 | 2906 | yes | +17 | 2950 | yes | +61 |
| 33 | 2017 Honda Civic Type R Touring | 3117-3117 | 3117 | yes | +0 | 2825 | no | -292 |
| 34 | 2023 Honda Civic Type R base | 3188-3188 | 3188 | yes | +0 | 2950 | no | -238 |
| 35 | 2012 Subaru Impreza WRX base | 3208-3208 | 3208 | yes | +0 | 3450 | no | +242 |
| 36 | 2012 Subaru Impreza WRX STI base | 3384-3384 | 3208 | no | -176 | 3450 | yes | +66 |
| 37 | 2016 Subaru WRX base | 3269-3269 | 3269 | yes | +0 | 3450 | no | +181 |
| 38 | 2016 Subaru WRX STI base | 3386-3386 | 3386 | yes | +0 | - | - | - |
| 39 | 2022 Subaru WRX base | 3297-3297 | 3297 | yes | +0 | 3450 | no | +153 |
| 40 | 2012 Chevrolet Camaro SS (1SS) 6-speed manual | 3860-3860 | 3860 | yes | +0 | 4200 | no | +340 |
| 41 | 2012 Chevrolet Camaro ZL1 | 4120-4120 | 4120 | yes | +0 | 4200 | yes | +80 |
| 42 | 2017 Chevrolet Camaro SS (1SS) | 3685-3760 | 3685 | yes | -38 | 3950 | no | +228 |
| 43 | 2017 Chevrolet Camaro SS 1LE | 3747-3747 | 3685 | yes | -62 | 3950 | no | +203 |
| 44 | 2017 Chevrolet Camaro ZL1 | 3880-3883 | 3883 | yes | +2 | 3950 | yes | +68 |
| 45 | 2008 Pontiac G8 GT | 3995-3995 | 3995 | yes | +0 | 3950 | yes | -45 |
| 46 | 2009 Pontiac G8 GXP | 4050-4050 | 4050 | yes | +0 | - | - | - |
| 47 | 2006 Porsche Cayman S | 2954-2976 | 3042 | yes | +77 | 3200 | no | +235 |
| 48 | 2009 Porsche Cayman base | 2943-2943 | 2998 | yes | +55 | - | - | - |
| 49 | 1997 Lexus LS 400 base | 3726-3726 | 3726 | yes | +0 | - | - | - |
| 50 | 2010 Ford Taurus SHO | 4224-4368 | 4368 | yes | +72 | 4200 | yes | -96 |
| 51 | 2004 Volvo V70 R | 3746-3836 | 3746 | yes | -45 | 3950 | yes | +159 |
| 52 | 2013 Ford Police Interceptor Sedan 3.5L EcoBoost AWD | 4444-4444 | 4325 | yes | -119 | - | - | - |
| 53 | 2013 Fiat 500 Abarth | 2512-2512 | 2512 | yes | +0 | 2450 | yes | -62 |
| 54 | 2015 Dodge Charger R/T | 4264-4264 | 4264 | yes | +0 | 4450 | no | +186 |
| 55 | 2019 Toyota Camry XSE V6 | 3572-3572 | 3572 | yes | +0 | 3575 | yes | +3 |
| 56 | 2013 Lexus GS 350 RWD | 3795-3795 | 3795 | yes | +0 | 3700 | yes | -95 |
| 57 | 2004 Mazda RX-8 6MT | 3029-3069 | 3029 | yes | -20 | 3075 | yes | +26 |
| 58 | 1993 Mazda RX-7 base | 2789-2789 | 2923 | no | +134 | 2825 | yes | +36 |
| 59 | 1990 Mazda MX-5 Miata base | 2100-2116 | 2160 | yes | +52 | 2325 | no | +217 |
| 60 | 2010 Toyota Prius (grade not specified) | 3042-3042 | 3042 | yes | +0 | 3075 | yes | +33 |
| 61 | 2021 Tesla Model 3 Performance | 4250-4251 | - | - | - | 3950 | no | -300 |
| 62 | 2019 Ford F-150 Raptor | 5525-5697 | 5697 | yes | +86 | 5200 | no | -411 |
| 63 | 2009 Nissan GT-R base | 3814-3836 | 3814 | yes | -11 | 3950 | yes | +125 |
| 64 | 2008 Dodge Viper SRT-10 | 3435-3445 | 3445 | yes | +5 | 3450 | yes | +10 |
| 66 | 2005 Lotus Elise base | 1975-1975 | 1975 | yes | +0 | 1950 | yes | -25 |
| 67 | 2010 Mercedes-Benz C300 Sport / Luxury (RWD) | 3527-3560 | 3527 | yes | -16 | 3575 | yes | +32 |
| 68 | 2010 Audi S4 Premium Plus | 3847-3924 | 3924 | yes | +38 | 4450 | no | +564 |
| 69 | 2006 Chevrolet Corvette Z06 | 3130-3130 | 3132 | yes | +2 | 3200 | yes | +70 |
| 70 | 2023 Genesis G70 3.3T RWD | 3847-3887 | 3887 | yes | +20 | 3950 | yes | +83 |
| 71 | 2023 Toyota GR Supra 2.0 | 3181-3181 | 3181 | yes | +0 | - | - | - |
| 72 | 2008 Lexus IS F base | 3780-3825 | 3780 | yes | -22 | 3950 | no | +148 |
| 73 | 2006 Mercedes-Benz E55 AMG base | 4409-4410 | 3990 | no | -420 | 4200 | no | -210 |
| 75 | 2008 Jeep Grand Cherokee SRT8 | 4712-4819 | 4819 | yes | +54 | 4950 | yes | +184 |
| 76 | 1998 BMW 540i 540i / 540iA | 3748-3803 | 3748 | yes | -28 | 3700 | yes | -76 |
| 77 | 2012 Chevrolet Camaro SS 6-speed automatic (L99) | 3902-3902 | 3908 | yes | +6 | 4200 | no | +298 |

### Step D cost (measured where possible)

75 live calls (model=claude-haiku-5-5). The cache did not save `response.usage` fields, so token and search counts are estimated from cached prompts/responses and the tool's `max_uses` setting; verify against the Console for the authoritative number.

| bucket | count | rate | cost |
|---|---|---|---|
| input tokens (prompts only) | ~37,567 | $0.10/1M | $0.0038 |
| output tokens | ~18,402 | $0.50/1M | $0.0092 |
| web_search (upper bound: max_uses=3 x 75) | 225 | $10/1K | $2.25 |
| **total upper bound** | | | **$2.26** |

Cited-URL count across 75 calls: 740 (avg 9.9 per call); each search returns multiple URLs, so this does not equal the search count.

Also note: web_search's fetched content is billed as input tokens on the next hop in the loop; those input tokens are included in `response.usage.input_tokens` by Anthropic. Not captured here. Future Step D runs should log `response.usage.input_tokens`, `output_tokens` and `server_tool_use.web_search_requests` per call.
