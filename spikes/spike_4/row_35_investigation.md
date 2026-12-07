# Row 35: why 2012 WRX base picked the STI's 305 hp

Report-only. Max asked: "Did WRX and WRX STI carlines merge?"

## Short answer

**No.** In the raw 2012 TCL the WRX and WRX STI are two distinct
carlines; they never merge. The backbone side merges them under one
model name and the exact-tier picks only the STI's record.

## Raw 2012 Subaru Impreza 2.5 L TCL records

Every 2012 TCL row with `make_norm=SUBARU`, model contains "IMPREZA",
displ=2.5 L:

| row | carline | hp | engine_code | efid |
|---|---|---|---|---|
| 3290-3291 | `IMPREZA AWD` | **305** | L2.5CMG | BFJXJ02.5PHL |
| 3292-3295 | `IMPREZA WAGON AWD` | **265** | L2.5CME | BFJXJ02.5PHL |
| 3324-3325 | `IMPREZA WGN/OUTBACK SPT AWD` | 305 | H2.5CME | 8FJXB02.5PYH |

Three distinct carlines, two engine codes, two HP ratings. Engine
code suffix separates them: `-CMG` on the STI (305 hp), `-CME` on
the base WRX hatch (265 hp). EF_ID prefix differs too
(`BFJXJ` / `8FJXB`).

## Backbone 2012 Subaru Impreza AWD 2.5 L rows

| model_raw | trany | s_charger | t_charger |
|---|---|---|---|
| Impreza AWD | Manual 5-spd | - | T |
| Impreza AWD | Manual 6-spd | - | T |
| Impreza Wagon/Outback Sport AWD | Manual 5-spd | - | T |
| Impreza Wagon/Outback Sport AWD | Manual 6-spd | - | T |

Backbone collapses BOTH the base WRX sedan and the WRX STI sedan
into one `Impreza AWD` row. Same for the wagon/hatch.

## What the current join does

For the backbone `Impreza AWD` row:

1. Exact-name tier finds `IMPREZA AWD` in TCL. That's the STI (305).
2. `IMPREZA WAGON AWD` and `IMPREZA WGN/OUTBACK SPT AWD` are **not**
   exact-tier matches to `Impreza AWD`, so the token-tier never
   runs.
3. Displacement and cylinders filter: both 2.5 L / 4 cyl -> keeps 305.
4. Trans/drive narrow drops (TCL only has Manual, backbone has both).

Result: the join reports `hp_values=[305]` for Subaru `Impreza AWD`
and misses the 265 hp WRX record that sits under `IMPREZA WAGON AWD`.

## Why this is not a merge bug

The data separates the two trims cleanly. The miss is a direct
consequence of two design choices:
- Backbone's `Impreza AWD` is used for every 2.5 L Impreza AWD trim.
  Fueleconomy.gov does not publish a WRX / WRX STI split for 2012.
- Exact-name tier wins over token-tier. `IMPREZA AWD` -> `IMPREZA
  AWD` fires first and the join never considers `IMPREZA WAGON AWD`.

No join rule will separate these without either (a) matching on
engine_code or EF_ID suffix inside the carline name, or (b) a
curated per-year WRX/STI trim mapping.

## Scope

Only Subaru exhibits this carline split in a form the backbone
hides. Other same-displ trim pairs (Mustang GT vs Boss 302, Camaro
SS vs ZL1) share a single TCL carline, so they fall into the
"same-displ multi-trim ambiguity" group in `fix_123_report.md`
(category C), not this one.
