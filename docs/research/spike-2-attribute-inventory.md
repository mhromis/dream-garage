# Spike 2: Attribute inventory

Sample: 11 Autotrader listings, fetched via the project's intake fetch (Node undici) on 2026-11-08. VINs masked to the last 6 characters. Raw dumps live under `outputs/spike-2/<idx>/` (gitignored).

**Headline findings**

- **Autotrader has no JSON-LD.** 0/11 listings carry an `application/ld+json` block. All structured data lives in `__NEXT_DATA__`, whose field inventory is enumerated below.
- **Independent evidence in this report** is `next_data`, `vpic` and `epa` only. The project's own `intake` pipeline is itself built from vPIC + EPA plus a trim guesser, so treating it as independent would be circular. Intake values are inspected only in the "pipeline audit" and "horsepower disagreements" sections.
- **Placeholder rule applied here:** `None`, empty string, boolean `False`, the literal strings `false`/`none`/`null`/`n/a`/`not available`/`-`/`--`, and numeric `0` all count as **not filled**. Previous spike runs did not filter these and over-counted several attributes.
- **Trim parsing:** Autotrader stores trim as `atTrim` (the human name) and sometimes `query.trimCode` in the form `CODE|Name` (e.g. `GENG70|3.3T`, `F150PICKUP|Raptor`). This report parses both and keeps the human name.
- **Autotrader uses internal make/model CODES in `__NEXT_DATA__`, not display names.** The only make/model paths that resolve to a non-placeholder value carry strings like `GENG70`, `BMWI8`, `F150PICKUP`, `FJCRUIS`, `FER`, `VOLKS`, `VOLKSIDBZZ` (see Agreement section for the full list). vPIC is the trusted source for display make and model; `__NEXT_DATA__` codes are useful only as URL/filter keys.

## Fill rate per independent source

`json_ld` and `og_meta` are shown for completeness: both are empty across the sample (Autotrader doesn't publish schema.org for listings, and OG tags here only carry boilerplate).

| Attribute | json_ld | next_data | og_meta | vpic | epa |
|---|---|---|---|---|---|
| **year** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) |
| **make** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) |
| **model** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) |
| **trim** | 0/11 (0%) | 7/11 (64%) | 0/11 (0%) | 9/11 (82%) | 0/11 (0%) |
| **price** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) |
| **miles** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) |
| **transmission** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 5/11 (45%) | 5/11 (45%) |
| **drivetrain** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 6/11 (55%) | 5/11 (45%) |
| **fuel_type** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 11/11 (100%) | 5/11 (45%) |
| **body** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 11/11 (100%) | 5/11 (45%) |
| **doors** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 10/11 (91%) | 0/11 (0%) |
| **seats** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 3/11 (27%) | 0/11 (0%) |
| **cylinders** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 9/11 (82%) | 4/11 (36%) |
| **displacement_l** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 10/11 (91%) | 4/11 (36%) |
| **horsepower** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 8/11 (73%) | 0/11 (0%) |
| **exterior_color** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) |
| **interior_color** | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) |
| **condition** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) |
| **owner_count** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) |
| **plant_country** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) |
| **manufacturer** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 11/11 (100%) | 0/11 (0%) |
| **turbo** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 3/11 (27%) | 0/11 (0%) |
| **electrification** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 2/11 (18%) | 0/11 (0%) |
| **annual_fuel_cost** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 5/11 (45%) |
| **ev_range** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 5/11 (45%) |
| **safety_overall** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 1/11 (9%) | 0/11 (0%) |
| **complaint_count** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 9/11 (82%) | 0/11 (0%) |
| **recall_count** | 0/11 (0%) | 0/11 (0%) | 0/11 (0%) | 7/11 (64%) | 0/11 (0%) |

## Agreement across independent sources

Disagreement counts are pairwise and normalized (e.g. `RWD` vs `Rear-Wheel Drive` counts as agreement).

### make
- next_data ↔ vpic: **3**
  - listing 07 (***682585): next_data=`VOLKS` (volks) vs vpic=`VOLKSWAGEN` (volkswagen)
  - listing 08 (***023205): next_data=`VOLKS` (volks) vs vpic=`VOLKSWAGEN` (volkswagen)
  - listing 10 (***134609): next_data=`FER` (fer) vs vpic=`FERRARI` (ferrari)

### model
- next_data ↔ vpic: **8**
  - listing 01 (***B56997): next_data=`BMWM340I` (bmwm340i) vs vpic=`M340i` (m340i)
  - listing 02 (***106021): next_data=`GENG70` (geng70) vs vpic=`G70` (g70)
  - listing 03 (***200630): next_data=`FJCRUIS` (fjcruis) vs vpic=`FJ Cruiser` (fj cruiser)
  - listing 04 (***675590): next_data=`BMWI8` (bmwi8) vs vpic=`i8` (i8)
  - listing 06 (***A11253): next_data=`F150PICKUP` (f150pickup) vs vpic=`F-150` (f-150)
  - listing 08 (***023205): next_data=`VOLKSIDBZZ` (volksidbzz) vs vpic=`ID. Buzz` (id. buzz)
  - listing 09 (***008484): next_data=`A4` (a4) vs vpic=`A4 allroad` (a4 allroad)
  - listing 10 (***134609): next_data=`360` (360) vs vpic=`Challenge Stradale` (challenge stradale)

### trim
- next_data ↔ vpic: **3**
  - listing 02 (***106021): next_data=`3.3T` (3.3t) vs vpic=`3.3T, 3.3T Sport Advanced, 3.3T Sport Prestige` (3.3t, 3.3t sport advanced, 3.3t sport prestige)
  - listing 06 (***A11253): next_data=`Raptor` (raptor) vs vpic=`Super Crew - Raptor` (super crew - raptor)
  - listing 07 (***682585): next_data=`TDI` (tdi) vs vpic=`Comfortline, Highline, TDI` (comfortline, highline, tdi)

### body
- next_data ↔ vpic: **1**
  - listing 09 (***008484): next_data=`WAGON` (wagon) vs vpic=`Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]` (suv)

### fuel_type
- next_data ↔ vpic: **1**
  - listing 04 (***675590): next_data=`Plug-in Hybrid: Gas/Electric` (phev) vs vpic=`Electric` (electric)
- next_data ↔ epa: **1**
  - listing 04 (***675590): next_data=`Plug-in Hybrid: Gas/Electric` (phev) vs epa=`Premium and Electricity` (electric)

### displacement_l
- vpic ↔ epa: **2**
  - listing 01 (***B56997): vpic=`2.9971940056` (2.9971940056) vs epa=`3.0` (3.0)
  - listing 07 (***682585): vpic=`1.984000` (1.984000) vs epa=`2.0` (2.0)

## Per-listing value audit

For each of the attributes called out in the spec, the actual raw values returned by each independent source. `-` means not filled (after the placeholder rule).

### seats

| # | VIN | next_data | vpic | epa |
|---|---|---|---|---|
| 01 | ***B56997 | - | 5 | - |
| 02 | ***106021 | - | - | - |
| 03 | ***200630 | - | - | - |
| 04 | ***675590 | - | - | - |
| 05 | ***253049 | - | - | - |
| 06 | ***A11253 | - | 6 | - |
| 07 | ***682585 | - | - | - |
| 08 | ***023205 | - | 7 | - |
| 09 | ***008484 | - | - | - |
| 10 | ***134609 | - | - | - |
| 11 | ***201060 | - | - | - |

### owner_count

| # | VIN | next_data | vpic | epa |
|---|---|---|---|---|
| 01 | ***B56997 | - | - | - |
| 02 | ***106021 | - | - | - |
| 03 | ***200630 | - | - | - |
| 04 | ***675590 | - | - | - |
| 05 | ***253049 | - | - | - |
| 06 | ***A11253 | - | - | - |
| 07 | ***682585 | - | - | - |
| 08 | ***023205 | - | - | - |
| 09 | ***008484 | - | - | - |
| 10 | ***134609 | - | - | - |
| 11 | ***201060 | - | - | - |

### condition

| # | VIN | next_data | vpic | epa |
|---|---|---|---|---|
| 01 | ***B56997 | - | - | - |
| 02 | ***106021 | - | - | - |
| 03 | ***200630 | - | - | - |
| 04 | ***675590 | - | - | - |
| 05 | ***253049 | - | - | - |
| 06 | ***A11253 | - | - | - |
| 07 | ***682585 | - | - | - |
| 08 | ***023205 | - | - | - |
| 09 | ***008484 | - | - | - |
| 10 | ***134609 | - | - | - |
| 11 | ***201060 | - | - | - |

### fuel_type

| # | VIN | next_data | vpic | epa |
|---|---|---|---|---|
| 01 | ***B56997 | GSL | Gasoline | Premium |
| 02 | ***106021 | GSL | Gasoline | - |
| 03 | ***200630 | GSL | Gasoline | - |
| 04 | ***675590 | Plug-in Hybrid: Gas/Electric | Electric | Premium and Electricity |
| 05 | ***253049 | GSL | Gasoline | Premium |
| 06 | ***A11253 | GSL | Gasoline | - |
| 07 | ***682585 | DSL | Diesel | Diesel |
| 08 | ***023205 | ELE | Electric | Electricity |
| 09 | ***008484 | GSL | Gasoline | - |
| 10 | ***134609 | GSL | Gasoline | - |
| 11 | ***201060 | GSL | Gasoline | - |

### body

| # | VIN | next_data | vpic | epa |
|---|---|---|---|---|
| 01 | ***B56997 | SEDAN | Sedan/Saloon | Compact Cars |
| 02 | ***106021 | SEDAN | Sedan/Saloon | - |
| 03 | ***200630 | SUV | Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV] | - |
| 04 | ***675590 | COUPE | Coupe | Subcompact Cars |
| 05 | ***253049 | COUPE | Coupe | Subcompact Cars |
| 06 | ***A11253 | TRUCKS | Pickup | - |
| 07 | ***682585 | HATCH | Hatchback/Liftback/Notchback | Compact Cars |
| 08 | ***023205 | VANS | Minivan | Minivan - 2WD |
| 09 | ***008484 | WAGON | Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV] | - |
| 10 | ***134609 | COUPE | Coupe | - |
| 11 | ***201060 | CONVERT | Convertible/Cabriolet | - |

### exterior_color

| # | VIN | next_data | vpic | epa |
|---|---|---|---|---|
| 01 | ***B56997 | Mineral White Metallic | - | - |
| 02 | ***106021 | Capri Blue | - | - |
| 03 | ***200630 | Heritage Blue | - | - |
| 04 | ***675590 | White | - | - |
| 05 | ***253049 | Titanium Metallic | - | - |
| 06 | ***A11253 | Ford Performance Blue Metallic | - | - |
| 07 | ***682585 | Candy White | - | - |
| 08 | ***023205 | Blue | - | - |
| 09 | ***008484 | Mythos Black Metallic | - | - |
| 10 | ***134609 | Rosso Scuderia | - | - |
| 11 | ***201060 | Venom Red Metallic C | - | - |

## Horsepower disagreements (intake vs vPIC)

None. After fixing the normalizer to parse floats (vPIC returns `"260.00"`, intake returns `260`), every filled listing has intake horsepower exactly equal to the vPIC `EngineHP` value, which makes sense because intake sources horsepower from vPIC. The two disagreements reported in the earlier run were artifacts of the integer normalizer: it stripped the decimal point out of `"260.00"` and compared it as `26000` against intake's `260`. Specifically:

- Listing 03, 2014 Toyota FJ Cruiser (`***200630`): intake `260`, vPIC `260.00` → both 260 HP. Toyota's published rating: 260 HP.
- Listing 07, 2013 Volkswagen Beetle TDI (`***682585`): intake `140`, vPIC `140.00` → both 140 HP. VW's published rating for the 2.0 TDI: 140 HP.

Verdict: the two values do not actually disagree in the sample. Horsepower from vPIC can be trusted when filled; the fill gap (3/11 empty — GT-R, Challenge Stradale, Viper) is vPIC not knowing the engine for those VINs, not conflicting data.

## `__NEXT_DATA__` field inventory

All vehicle-related leaf paths (path shapes with listing ids collapsed to `<id>` and array indices to `[i]`) that appear in at least one listing's `__NEXT_DATA__`, grouped by the categories called out in the spec. **Fill** is the number of the 11 listings whose path had a non-placeholder value.

### transmission / gearbox

_No non-placeholder leaf paths matched._

### horsepower

_No non-placeholder leaf paths matched._

### engine

_No non-placeholder leaf paths matched._

### MPG / fuel economy

| Fill | Path | Sample |
|---|---|---|
| 8/11 | `props.pageProps.dataIsland.page.vehicle.fuelEconomy[i]` | 23 mpg city |
| 8/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.fuelEconomy[i]` | 23 mpg city |

### KBB / price range

_No non-placeholder leaf paths matched._

### deal badges

| Fill | Path | Sample |
|---|---|---|
| 11/11 | `props.pageProps.__eggsState.configs.priceAdvisorApiUrl` | https://upa.syndication.kbb.com/v2 |
| 11/11 | `props.pageProps.__eggsState.configs.priceAdvisorApiKey` | <redacted> |
| 11/11 | `props.pageProps.__eggsState.inventory.<id>.priceAdvisorEnabled` | True |
| 1/11 | `props.pageProps.__eggsState.inventory.<id>.priceAdvisorRuleEnabled` | True |

### days on site / listed date

_No non-placeholder leaf paths matched._

### seller type (dealer/private)

| Fill | Path | Sample |
|---|---|---|
| 11/11 | `props.pageProps.__eggsState.inventory.<id>.listingType` | Used |
| 9/11 | `props.pageProps.query.allListingType` | all-cars |
| 9/11 | `props.pageProps.__eggsState.query.allListingType` | all-cars |
| 9/11 | `query.allListingType` | all-cars |

### location (city/state/zip)

| Fill | Path | Sample |
|---|---|---|
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.body_code[i]` | SEDAN |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.car_year` | 2021 |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.make[i]` | BMW |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.model[i]` | BMWM340I |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.price` | 30488 |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.vin` | ***B56997 |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.listingPriorityType` | 30 |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.vehicle.odometer` | 63,870 mi |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.BIRF.make[i]` | BMW |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.BIRF.model[i]` | BMWM340I |
| 11/11 | `props.pageProps.__eggsState.birf.pageData.page.BIRF.year` | 2021 |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_CERT.makeCode` | ACURA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_CERT.makeLabel` | Acura |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/acura.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_EV_CERT.makeCode` | ACURA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_EV_CERT.makeLabel` | Acura |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_EV_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/acura.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_PRECUSED_CERT.makeCode` | ACURA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_PRECUSED_CERT.makeLabel` | Acura |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_PRECUSED_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/acura.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BENTL_CERT.makeCode` | BENTL |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BENTL_CERT.makeLabel` | Bentley |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BENTL_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/bentl.jpg |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BMW_CERT.makeCode` | BMW |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BMW_CERT.makeLabel` | BMW |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BMW_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/bmw.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ALFAROMEO_CERT.makeCode` | ALFA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ALFAROMEO_CERT.makeLabel` | Alfa Romeo |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ALFAROMEO_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/alfa.jpg |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CARBRAVO_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/carbravo.p… |
| … | _230 more paths omitted_ | |

### certified / CPO

| Fill | Path | Sample |
|---|---|---|
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_CERT.makeCode` | ACURA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_CERT.makeLabel` | Acura |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/acura.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_EV_CERT.makeCode` | ACURA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_EV_CERT.makeLabel` | Acura |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_EV_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/acura.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_PRECUSED_CERT.makeCode` | ACURA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_PRECUSED_CERT.makeLabel` | Acura |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ACURA_PRECUSED_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/acura.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BENTL_CERT.makeCode` | BENTL |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BENTL_CERT.makeLabel` | Bentley |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BENTL_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/bentl.jpg |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BMW_CERT.makeCode` | BMW |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BMW_CERT.makeLabel` | BMW |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.BMW_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/bmw.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ALFAROMEO_CERT.makeCode` | ALFA |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ALFAROMEO_CERT.makeLabel` | Alfa Romeo |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.ALFAROMEO_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/alfa.jpg |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CARBRAVO_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/carbravo.p… |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CARBRAVO_BUDGET_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/carbravo.p… |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CARBRAVO_OFF_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/carbravo.p… |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CARBRAVO_OFF_BUDGET_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/carbravo.p… |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_CERT.makeCode` | CHRY |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_CERT.makeLabel` | Chrysler |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/chry.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_GO_CERT.makeCode` | CHRY |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_GO_CERT.makeLabel` | Chrysler |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_GO_CERT.cpoTile` | /cm-api/content/static/img/sponsoredCert/cpotiles/cpo_go.png |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_GOLD_CERT.makeCode` | CHRY |
| 11/11 | `props.pageProps.__eggsState.cpoContent.certifiedContentSimple.CHRYSLER_GOLD_CERT.makeLabel` | Chrysler |
| … | _125 more paths omitted_ | |

### options / features

| Fill | Path | Sample |
|---|---|---|
| 11/11 | `props.pageProps.__eggsState.inventory.<id>.features.interior[i]` | A/C |
| 11/11 | `props.featuresConfig.features.accelerate.variables.enable_listing_badge` | True |
| 11/11 | `props.featuresConfig.features.accelerate.variables.test_drive` | True |
| 11/11 | `props.featuresConfig.features.alpha_showcase.variables.owner_inventory_handler` | True |
| 11/11 | `props.featuresConfig.features.battery_health.variables.battery_range_title` | Est. Range |
| 11/11 | `props.featuresConfig.features.cpo_programs.variables.branded_makes[i]` | ACURA |
| 11/11 | `props.featuresConfig.features.crawlPath.variables.showFullTitleCityCrawlPath` | True |
| 11/11 | `props.featuresConfig.features.est_payments.variables.makes_excluded_from_dealer_offers[i]` | MAS |
| 11/11 | `props.featuresConfig.features.est_payments.variables.makes_excluded_from_show_savings[i]` | MAS |
| 11/11 | `props.featuresConfig.features.filters.variables.show_price_rating` | True |
| 11/11 | `props.featuresConfig.features.personalization.variables.listings_saved` | True |
| 11/11 | `props.featuresConfig.features.schema.variables.listing_type[i]` | Product |
| 11/11 | `props.featuresConfig.features.schema.variables.vehicle_price_description` |  is listed for $%price |
| 11/11 | `props.featuresConfig.features.specifications.variables.low_mileage` | True |
| 11/11 | `props.featuresConfig.features.sfp_filter_links.variables.make_filter_header` | Browse by Popular Makes |
| 11/11 | `props.featuresConfig.features.sfp_filter_links.variables.popular_make_filtering` | True |
| 11/11 | `props.featuresConfig.features.vdp_excluded_drivetrain_display.variables.excludedMakes[i]` | HONDA |
| 11/11 | `props.featuresConfig.features.shopping_assistant.variables.listings_agent` | True |
| 11/11 | `props.featuresConfig.features.shopping_assistant.variables.vdp_listings_agent` | True |
| 11/11 | `props.featuresConfig.features.brand.variables.error_page_links.searchListings` | /cars-for-sale/ |
| 11/11 | `props.featuresConfig.features.brand.variables.filters.location.title` | Location & Delivery |
| 11/11 | `props.featuresConfig.features.brand.variables.filters.marketExtension.title` | Include all deliverable cars |
| 11/11 | `props.featuresConfig.features.oem_cpo_srp.variables.condition_filter` | True |
| 10/11 | `props.pageProps.__eggsState.inventory.<id>.features.exterior[i]` | Aluminum Wheels |
| 9/11 | `props.pageProps.__eggsState.inventory.<id>.rankedFeatures.exterior[i]` | Keyless Entry |
| 9/11 | `props.pageProps.__eggsState.inventory.<id>.rankedFeatures.interior[i]` | Heated Seats |

### exterior color family

| Fill | Path | Sample |
|---|---|---|
| 10/11 | `props.pageProps.__eggsState.inventory.<id>.color.exteriorColorSimple` | WHITE |
| 10/11 | `props.pageProps.__eggsState.inventory.<id>.exteriorColorSimple` | WHITE |

## Where transmission appears outside structured data

Autotrader's `__NEXT_DATA__` does **not** carry a transmission field (see the field inventory above — the only hit under the transmission/gearbox pattern is `showTransmission`, a layout flag). To see how often the value is still visible on the page, each listing's HTML `<title>`, `<meta name=description>` and visible body text were searched for the words `manual`, `automatic`, `CVT` and `DCT`.

| # | VIN | Title | Title → tx | Description → tx | Body → tx |
|---|---|---|---|---|---|
| 01 | ***B56997 | Used 2021 BMW M340i w/ Premium Package for sale in Plano, TX 75093: Se… | - | - | automatic |
| 02 | ***106021 | Used 2023 Genesis G70 3.3T w/ Sport Prestige Package for sale in Sunla… | - | - | automatic |
| 03 | ***200630 | Used 2014 Toyota FJ Cruiser 4WD w/ Trail Teams Ultimate Edition for sa… | - | - | manual |
| 04 | ***675590 | Used 2016 BMW i8 for sale in Torrance, CA 90503: Coupe Details - 73116… | - | - | automatic |
| 05 | ***253049 | Used 2009 Nissan GT-R Premium for sale in Los Angeles, CA 90001: Coupe… | - | - | automatic |
| 06 | ***A11253 | Used 2019 Ford F150 Raptor w/ Equipment Group 802A Luxury for sale in … | - | - | automatic |
| 07 | ***682585 | Used 2013 Volkswagen Beetle TDI for sale in Norwalk, CA 90650: Hatchba… | - | - | automatic |
| 08 | ***023205 | Certified 2025 Volkswagen ID. Buzz 1st Edition for sale in Pasadena, C… | - | - | automatic |
| 09 | ***008484 | Used 2024 Audi A4 2.0T allroad Premium Plus w/ Premium Plus Package fo… | - | - | manual |
| 10 | ***134609 | Used 2004 Ferrari 360 Challenge Stradale for sale in Wilsonville, OR 9… | - | - | automatic |
| 11 | ***201060 | Used 2008 Dodge Viper SRT-10 for sale in Los Angeles, CA 90045: Conver… | - | - | manual |

- **Title:** 0/11 say the transmission kind; breakdown: none.
- **Description meta:** 0/11; breakdown: none.
- **Body text:** 11/11; breakdown: {'automatic': 8, 'manual': 3} (crude text search, catches any occurrence including boilerplate like filter links).

Autotrader's body text almost always contains the words `automatic` and `manual` somewhere (filter widgets, sibling-listing cards), so body-text match is low-signal. The listing page title does carry the transmission for a minority of listings; the structured path to trust is still vPIC's `TransmissionStyle`.

## Pipeline audit: where intake disagrees with the actual listing

Comparing the project's `intake.car.*` output to the listing's own `__NEXT_DATA__` (normalized).

| # | VIN | Attribute | intake raw | listing raw | intake norm | listing norm |
|---|---|---|---|---|---|---|
| 01 | ***B56997 | model | `M340i` | `BMWM340I` | m340i | bmwm340i |
| 02 | ***106021 | model | `G70` | `GENG70` | g70 | geng70 |
| 02 | ***106021 | trim | `3.3T, 3.3T Sport Advanced, 3.3T Sport Prestige` | `3.3T` | 3.3t, 3.3t sport advanced, 3.3t sport prestige | 3.3t |
| 03 | ***200630 | model | `FJ Cruiser` | `FJCRUIS` | fj cruiser | fjcruis |
| 04 | ***675590 | model | `i8` | `BMWI8` | i8 | bmwi8 |
| 06 | ***A11253 | model | `F-150` | `F150PICKUP` | f-150 | f150pickup |
| 06 | ***A11253 | trim | `Super Crew - Raptor` | `Raptor` | super crew - raptor | raptor |
| 07 | ***682585 | make | `VOLKSWAGEN` | `VOLKS` | volkswagen | volks |
| 07 | ***682585 | trim | `Comfortline, Highline, TDI` | `TDI` | comfortline, highline, tdi | tdi |
| 08 | ***023205 | make | `VOLKSWAGEN` | `VOLKS` | volkswagen | volks |
| 08 | ***023205 | model | `ID. Buzz` | `VOLKSIDBZZ` | id. buzz | volksidbzz |
| 09 | ***008484 | model | `A4 allroad` | `A4` | a4 allroad | a4 |
| 09 | ***008484 | body | `Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]` | `WAGON` | suv | wagon |
| 10 | ***134609 | make | `FERRARI` | `FER` | ferrari | fer |
| 10 | ***134609 | model | `Challenge Stradale` | `360` | challenge stradale | 360 |

## EPA parser: JSON-vs-XML single-result shape

During this spike the EPA `/menu/options` endpoint was observed to return **JSON** rather than XML when there is exactly one matching menu item, e.g. `{"menuItem":{"text":"Auto (S8), 6 cyl, 3.0 L, Turbo","value":"42925"}}`. The spike collector and inventory scripts under `spikes/spike_2/` were fixed to accept both shapes.

**The app has the same bug** in `web/src/lib/epa/fueleconomy.ts`:

- `listOptions()` requests `Accept: application/xml` but EPA ignores that header in the single-match case and returns JSON anyway. `parseOptionsXml` is a regex-only XML parser, so JSON bodies produce an empty option list.
- `getVehicle()` has the same shape — if EPA ever returns JSON for a single-vehicle lookup, `parseVehicleXml` would return an all-null record.
- The downstream effect is `gatherOptions` thinking a match exists but has no options, then falling through to the model-variants branch, which is wasted traffic and ends up with a null match for cars that actually have an EPA entry.

Per spec, this is **not fixed in this commit**. Proposed follow-up commit:

1. Add a `parseOptionsBody(text)` helper that sniffs the first non-whitespace char: `<` → existing XML parser, `{`/`[` → `JSON.parse` + accept either `{menuItem: ...}` (single) or `{menuItems: {menuItem: [...]}}` (multi).
2. Mirror the same sniff for `getVehicle`.
3. Extend the unit tests under `web/src/lib/epa/__tests__/` with one JSON single-match fixture and one JSON multi-match fixture.

## Per-attribute recommendation

Rule used below (independent sources only):
- **trusted** — one independent source fills ≥ 90% of the sample with 0 disagreements against other filled independent sources.
- **usable with fallback** — best independent source fills ≥ 60% and disagreements are < 20% of co-filled pairs.
- **don't use (yet)** — otherwise.

| Attribute | Best indep. source | Fill | Verdict | Notes |
|---|---|---|---|---|
| year | next_data | 100% | trusted | 11/11 from next_data; disagreements 0/11 |
| make | next_data | 100% | don't use yet | 11/11 from next_data; disagreements 3/11 |
| model | next_data | 100% | don't use yet | 11/11 from next_data; disagreements 8/11 |
| trim | vpic | 82% | don't use yet | 9/11 from vpic; disagreements 3/6 |
| price | next_data | 100% | trusted | 11/11 from next_data; disagreements 0/0 |
| miles | next_data | 100% | trusted | 11/11 from next_data; disagreements 0/0 |
| transmission | vpic | 45% | don't use yet | 5/11 from vpic; disagreements 0/3 |
| drivetrain | vpic | 55% | don't use yet | 6/11 from vpic; disagreements 0/2 |
| fuel_type | next_data | 100% | usable with fallback | 11/11 from next_data; disagreements 2/21 |
| body | next_data | 100% | usable with fallback | 11/11 from next_data; disagreements 1/13 |
| doors | vpic | 91% | trusted | 10/11 from vpic; disagreements 0/0 |
| seats | vpic | 27% | don't use yet | 3/11 from vpic; disagreements 0/0 |
| cylinders | vpic | 82% | usable with fallback | 9/11 from vpic; disagreements 0/3 |
| displacement_l | vpic | 91% | don't use yet | 10/11 from vpic; disagreements 2/4 |
| horsepower | vpic | 73% | usable with fallback | 8/11 from vpic; disagreements 0/0 |
| exterior_color | next_data | 100% | trusted | 11/11 from next_data; disagreements 0/0 |
| interior_color | next_data | 100% | trusted | 11/11 from next_data; disagreements 0/0 |
| condition | next_data | 0% | don't use yet | 0/11 from next_data; disagreements 0/0 |
| owner_count | next_data | 0% | don't use yet | 0/11 from next_data; disagreements 0/0 |
| plant_country | vpic | 100% | trusted | 11/11 from vpic; disagreements 0/0 |
| manufacturer | vpic | 100% | trusted | 11/11 from vpic; disagreements 0/0 |
| turbo | vpic | 27% | don't use yet | 3/11 from vpic; disagreements 0/0 |
| electrification | vpic | 18% | don't use yet | 2/11 from vpic; disagreements 0/0 |
| annual_fuel_cost | epa | 45% | don't use yet | 5/11 from epa; disagreements 0/0 |
| ev_range | epa | 45% | don't use yet | 5/11 from epa; disagreements 0/0 |
| safety_overall | vpic | 9% | don't use yet | 1/11 from vpic; disagreements 0/0 |
| complaint_count | vpic | 82% | usable with fallback | 9/11 from vpic; disagreements 0/0 |
| recall_count | vpic | 64% | usable with fallback | 7/11 from vpic; disagreements 0/0 |

## How to reproduce

See `spikes/spike_2/README.md`.