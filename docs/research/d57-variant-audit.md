# D57 variant audit

Read-only audit of catalog variants whose horsepower provenance is `ai_web_estimate` or whose `check_me` is true. For each row, EPA fueleconomy.gov is queried using the same model-name resolution as intake (direct match first, then `/menu/model` + `pickModelVariants` with trim and drivetrain filters). The candidates' displacement and cylinders are compared to what the catalog stores. Verdicts:

- `match` — both cyl and displ stored; at least one EPA candidate matches within 0.2 L.
- `partial` — only one of (cyl, displ) stored and it matches an EPA candidate. The missing field is a backfill candidate from EPA via `variant_corrections` (later item, not this commit).
- `no_stored_engine` — neither cyl nor displ stored; nothing to compare. Backfill candidate from EPA via `variant_corrections` (later item, not this commit).
- `conflict` — both cyl and displ stored but no EPA candidate matches.
- `unchecked` — EPA returned no candidates even after trying every matching model name.

- Variants scanned: 8
- `match`: 4
- `partial`: 1
- `no_stored_engine`: 3
- `conflict`: 0
- `unchecked`: 0

Written by `scripts/d57_audit_variants.py`. No row was changed; no live AI call was made.

## Flagged variants

| id | gen | year | make | family | stored trim | stored engine | cyl | displ L | hp | hp src | verdict | EPA model used |
|----|-----|------|------|--------|-------------|---------------|-----|---------|----|--------|---------|----------------|
| 58 | 58 | 2009 | PONTIAC | G8 | GXP | LS3 V-Shaped | 8 | 6.2 | 415 | ai_web_estimate | match | G8 |
| 5 | 5 | 2009 | NISSAN | GT-R | Premium | - | - | 3.8 | 480 | ai_web_estimate | partial | GT-R |
| 10 | 10 | 2004 | FERRARI | 360 | Challenge Stradale | - | 8 | 3.6 | 425 | ai_web_estimate | match | 360 Modena/Spider/Challenge |
| 11 | 11 | 2008 | DODGE | Viper | SRT-10 | - | 10 | 8.4 | 600 | ai_web_estimate | match | Viper Convertible, Viper Coupe |
| 12 | 12 | 2023 | TOYOTA | Supra | 2.0 | - | - | - | 255 | ai_web_estimate | no_stored_engine | GR Supra |
| 13 | 13 | 2006 | PORSCHE | Cayman | S | - | - | - | 295 | ai_web_estimate | no_stored_engine | Boxster S, Carrera 2 S Cabriolet, Carrera 2 S Coupe, Carrera 4 S Cabriolet, Carrera 4 S Coupe, Cayenne S, Cayman S |
| 14 | 14 | 1997 | LEXUS | LS | LS400 | - | - | - | 260 | ai_web_estimate | no_stored_engine | LS 400 |
| 59 | 58 | 2008 | PONTIAC | G8 | Base | 6.0L V8 | 8 | 6.0 | 361 | ai_web_estimate | match | G8 |

## EPA candidates per variant

### variant 58 — PONTIAC G8 2009 (stored: cyl 8, displ 6.2L, hp 415)

- EPA model names tried: `G8`
- EPA model names that returned options: `G8`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 25530 | Auto (S5), 6 cyl, 3.6 L | 6 | 3.6 | Automatic (S5) |
| 25531 | Auto (S6), 8 cyl, 6.0 L | 8 | 6.0 | Automatic (S6) |
| 34582 | Auto (S6), 8 cyl, 6.2 L | 8 | 6.2 | Automatic (S6) |
| 34583 | Man 6-spd, 8 cyl, 6.2 L | 8 | 6.2 | Manual 6-spd |

### variant 5 — NISSAN GT-R 2009 (stored: cyl None, displ 3.8L, hp 480)

- EPA model names tried: `GT-R`
- EPA model names that returned options: `GT-R`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 25418 | Auto (S6), 6 cyl, 3.8 L, Turbo | 6 | 3.8 | Automatic (S6) |

### variant 10 — FERRARI 360 2004 (stored: cyl 8, displ 3.6L, hp 425)

- EPA model names tried: `360`, `360 Modena/Spider/Challenge`
- EPA model names that returned options: `360 Modena/Spider/Challenge`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 19350 | Auto (S6), 8 cyl, 3.6 L, 2MODE | 8 | 3.6 | Automatic (S6) |
| 19351 | Auto (S6), 8 cyl, 3.6 L, 3MODE | 8 | 3.6 | Automatic (S6) |
| 19349 | Man 6-spd, 8 cyl, 3.6 L | 8 | 3.6 | Manual 6-spd |

### variant 11 — DODGE Viper 2008 (stored: cyl 10, displ 8.4L, hp 600)

- EPA model names tried: `Viper`, `Viper Convertible`, `Viper Coupe`
- EPA model names that returned options: `Viper Convertible`, `Viper Coupe`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 24752 | Man 6-spd, 10 cyl, 8.4 L | 10 | 8.4 | Manual 6-spd |
| 24753 | Man 6-spd, 10 cyl, 8.4 L | 10 | 8.4 | Manual 6-spd |

### variant 12 — TOYOTA Supra 2023 (stored: cyl None, displ NoneL, hp 255)

- EPA model names tried: `Supra`, `GR Supra`
- EPA model names that returned options: `GR Supra`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 45600 | Auto (S8), 6 cyl, 3.0 L, Turbo | 6 | 3.0 | Automatic (S8) |
| 46088 | Auto (S8), 4 cyl, 2.0 L, Turbo | 4 | 2.0 | Automatic (S8) |
| 46089 | Man 6-spd, 6 cyl, 3.0 L, Turbo | 6 | 3.0 | Manual 6-spd |

### variant 13 — PORSCHE Cayman 2006 (stored: cyl None, displ NoneL, hp 295)

- EPA model names tried: `Cayman`, `Boxster S`, `Carrera 2 S Cabriolet`, `Carrera 2 S Coupe`, `Carrera 4 S Cabriolet`, `Carrera 4 S Coupe`, `Cayenne S`, `Cayman S`
- EPA model names that returned options: `Boxster S`, `Carrera 2 S Cabriolet`, `Carrera 2 S Coupe`, `Carrera 4 S Cabriolet`, `Carrera 4 S Coupe`, `Cayenne S`, `Cayman S`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 21661 | Auto 5-spd, 6 cyl, 3.2 L | 6 | 3.2 | Automatic 5-spd |
| 21662 | Man 6-spd, 6 cyl, 3.2 L | 6 | 3.2 | Manual 6-spd |
| 21692 | Auto 5-spd, 6 cyl, 3.8 L | 6 | 3.8 | Automatic 5-spd |
| 21693 | Man 6-spd, 6 cyl, 3.8 L | 6 | 3.8 | Manual 6-spd |
| 21694 | Auto 5-spd, 6 cyl, 3.8 L | 6 | 3.8 | Automatic 5-spd |
| 21695 | Man 6-spd, 6 cyl, 3.8 L | 6 | 3.8 | Manual 6-spd |
| 21700 | Auto 5-spd, 6 cyl, 3.8 L | 6 | 3.8 | Automatic 5-spd |
| 21701 | Man 6-spd, 6 cyl, 3.8 L | 6 | 3.8 | Manual 6-spd |
| 21702 | Auto 5-spd, 6 cyl, 3.8 L | 6 | 3.8 | Automatic 5-spd |
| 21703 | Man 6-spd, 6 cyl, 3.8 L | 6 | 3.8 | Manual 6-spd |
| 22574 | Auto 5-spd, 8 cyl, 4.5 L | 8 | 4.5 | Automatic 5-spd |
| 22673 | Auto 5-spd, 6 cyl, 3.4 L | 6 | 3.4 | Automatic 5-spd |
| 22674 | Man 6-spd, 6 cyl, 3.4 L | 6 | 3.4 | Manual 6-spd |

### variant 14 — LEXUS LS 1997 (stored: cyl None, displ NoneL, hp 260)

- EPA model names tried: `LS`, `LS 400`
- EPA model names that returned options: `LS 400`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 13572 | Auto 4-spd, 8 cyl, 4.0 L | 8 | 4.0 | Automatic 4-spd |

### variant 59 — PONTIAC G8 2008 (stored: cyl 8, displ 6.0L, hp 361)

- EPA model names tried: `G8`
- EPA model names that returned options: `G8`

| epa id | option text | cyl | displ L | trany |
|--------|-------------|-----|---------|-------|
| 25170 | Auto (S5), 6 cyl, 3.6 L | 6 | 3.6 | Automatic (S5) |
| 25112 | Auto (S6), 8 cyl, 6.0 L | 8 | 6.0 | Automatic (S6) |

## Backfill candidates — REFERENCE ONLY

Reference only: we're pivoting to a seeded catalog, so this backfill is not going to run. Kept in the report so the EPA-sourced answers we already looked up stay visible. Each row below lists EPA candidates whose source EPA model name is in the same family as the catalog row (a `Cayman` row is not listed against `Boxster S` candidates even though `pickModelVariants` pulled them into the probe pool).

| id | year | make | family | missing field(s) | EPA source | notes |
|----|------|------|--------|------------------|-----------|-------|
| 5 | 2009 | NISSAN | GT-R | cylinders | EPA ids 25418 |  |
| 12 | 2023 | TOYOTA | Supra | cylinders, displacement_l | EPA ids 45600, 46088, 46089 |  |
| 13 | 2006 | PORSCHE | Cayman | cylinders, displacement_l | EPA ids 22673, 22674 |  |
| 14 | 1997 | LEXUS | LS | cylinders, displacement_l | EPA ids 13572 |  |
| 59 | 2008 | PONTIAC | G8 | transmissions_available | EPA ids 25170, 25112 | transmissions only (engine already corrected in migration 0007) |

## Appendix: `pickModelVariants` trim-match behaviour (2006 Cayman S)

Report only, no fix.

### What intake would do for a 2006 Porsche Cayman S paste

Call site: `web/src/lib/pipeline/intake.ts` -> `collectTransmissions` / `pickBestVehicle` -> `gatherOptions` in `web/src/lib/epa/fueleconomy.ts:290`.

For (year=2006, make=`PORSCHE`, model=`Cayman`, trim=`S`, drivetrainHint=`rwd`):

1. Direct probe: `listOptions(2006, "PORSCHE", "Cayman")` returns `[]` (EPA files 2006 Caymans under `Cayman S`, not `Cayman`).
2. Fallback: `listModels(2006, "PORSCHE")` returns EPA's full 2006 Porsche catalog. The 2006 Cayman audit showed these candidates survive the drivetrain filter: `Boxster S`, `Carrera 2 S Cabriolet`, `Carrera 2 S Coupe`, `Carrera 4 S Cabriolet`, `Carrera 4 S Coupe`, `Cayenne S`, `Cayman S`.
3. `pickModelVariants("Cayman", candidates, "S", "rwd")` runs (fueleconomy.ts:260).

### The exact code path

Inside `pickModelVariants`, the loop at `fueleconomy.ts:271-286`:

```ts
const trimMatch = trimWords.length > 0 && trimWords.every((w) => words.includes(w));
if (trimMatch) { trimMatches.push(c); continue; }

const familyMatch = familyWords.length > 0 && (
  familyWords.every((w) => words.includes(w)) ||
  (familyGlued.length > 0 && words.includes(familyGlued))
);
if (familyMatch) familyMatches.push(c);
```

Then at `fueleconomy.ts:287`:

```ts
return trimMatches.length > 0 ? trimMatches : familyMatches;
```

With `trim="S"`, `trimWords=["s"]`. Every candidate above tokenises to a list that contains `"s"` (`Boxster S` -> `["boxster","s"]`, `Cayenne S` -> `["cayenne","s"]`, etc.). Every single one is pushed into `trimMatches` **before** the family check runs. Because `trimMatches` is non-empty, the family-match branch is discarded entirely.

**Model family is NOT required when a trim match is found.** For a single-letter / common-letter trim like `S`, `R`, or `GT`, every `Boxster S` / `Carrera S` / `Cayenne S` beats the family filter and goes into the merged option pool.

### Can a non-Cayman win the final pick?

`pickBestVehicle` scores each candidate by displacement (within 0.05 L: +4, 0.15 L: +3, 0.3 L: +1), cylinders exact (+3), transmission kind (+2), drive kind (+2). The Cayman pick needs to clear two bars: `MIN_CONFIDENT_SCORE = 4` and `top.score > second.score`; otherwise `uncertain=true`.

With real stored engine hints for a 2006 Cayman S (`cyl=6, displ=3.4L`, EPA ids `22673/22674`):
- `Cayman S` 3.4L 6cyl -> +4 (displ-exact) +3 (cyl-match) = **7**
- `Boxster S` 3.2L 6cyl -> +1 (displ-near 0.2L) +3 (cyl-match) = **4**
- `Carrera 2 S Coupe` 3.8L 6cyl -> +3 (cyl-match) = **3**
- `Cayenne S` 4.5L V8 -> **0**

Cayman S wins, `tie=false`, `uncertain=false`. Good outcome when engine hints are present.

**With engine hints missing** (vPIC decoded blank cyl/displ, which is the common failure mode for older European cars): every candidate scores 0 on the engine, and any transmission/drive points produce the same score across sibling S-trims in the same drivetrain class. `top.score < MIN_CONFIDENT_SCORE` and probably `top.score === second.score`, so `uncertain=true`. The first option in iteration order becomes `best`, which may well be `Boxster S` 3.2L 6cyl rather than `Cayman S` 3.4L 6cyl. The card renders with an uncertain badge, but the stored displacement / cylinders are still EPA-sourced from a Boxster, not a Cayman.

### Summary

- `pickModelVariants` lets a non-Cayman win the model-name filter stage whenever the trim tokens appear in the non-Cayman name (`"S"` is the worst case).
- The engine scorer in `pickBestVehicle` recovers the correct Cayman S when vPIC supplied cyl + displ.
- The engine scorer CANNOT recover it when vPIC did not supply cyl + displ. A `Boxster S` option can then become `best` with `uncertain=true`.

A fix is out of scope for this commit; options to consider later:
- require a family-token match AND a trim-token match (intersection, not union),
- or give the family match a +2 scoring bonus in `scoreOption`.

