# TCL transmission and drive code tables

Verbatim from the two EPA field-definition PDFs
(`spikes/spike_4/pdf_text/`), not typed from memory.

## Transmission code -> (group, gears)

### Pre-2000 (1986-1997 fixed-width and 1998-1999 CSV)

| code | group | gears |
|---|---|---|
| `A3` | automatic | 3 |
| `A4` | automatic | 4 |
| `A5` | automatic | 5 |
| `A6` | automatic | 6 |
| `AV` | cvt | 0 |
| `C4` | manual_creeper | 4 |
| `C5` | manual_creeper | 5 |
| `C6` | manual_creeper | 6 |
| `L3` | automatic_lockup | 3 |
| `L4` | automatic_lockup | 4 |
| `L5` | automatic_lockup | 5 |
| `M3` | manual | 3 |
| `M4` | manual | 4 |
| `M5` | manual | 5 |
| `M6` | manual | 6 |
| `S2` | semi_automatic | 2 |
| `S3` | semi_automatic | 3 |
| `S4` | semi_automatic | 4 |
| `S5` | semi_automatic | 5 |
| `S6` | semi_automatic | 6 |
| `SA` | semi_automatic | 0 |

### 2000-2009 (CSV)

Adds: `An` = automatic / no lockup + # gears, `AU` = automatic (no gears listed), `AV` = CVT, `B3` = Both C4 and M3, `B4` = Both C5 and M4.

### 2010+ (CSV/XLSX)

| code | group |
|---|---|
| `A` | automatic |
| `AM` | automated_manual |
| `AMS` | automated_manual_selectable |
| `CVT` | cvt |
| `M` | manual |
| `OT` | other |
| `SA` | semi_automatic |
| `SCV` | selectable_cvt |

## Drive code

### Pre-2010

| `4` | awd_or_4wd |
| `F` | fwd |
| `R` | rwd |

### 2010+

| `4` | 4wd |
| `A` | awd |
| `F` | fwd |
| `R` | rwd |
