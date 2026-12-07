# Applied join change: exact-name tier + PDF code tables

`join.py` now runs the exact-name tier (`backbone.model_norm ==
tcl.model_norm` or `backbone.base_model == tcl.model_norm`) before
the token-overlap fallback, and narrows the surviving pool by
transmission and drive using the per-era PDF code tables.
`match_notes` records which name tier fired and whether the
narrowing dropped out.

## Match status overall

| match_status | count |
|---|---|
| matched | 26,550 |
| matched_no_hp | 0 |
| no_name_match | 2,384 |
| no_tcl_year_make | 21,713 |

## Match status by era

| era | matched | no_name_match | no_tcl_year_make | total | matched % |
|---|---|---|---|---|---|
| pre-1998 | 2,973 | 176 | 13,164 | 16,313 | 18.2% |
| 1998-2009 | 4,367 | 462 | 7,491 | 12,320 | 35.4% |
| 2010+ | 19,210 | 1,746 | 1,058 | 22,014 | 87.3% |

## Name tier distribution (matched rows)

- `name_tier_exact`: 18,975
- `name_tier_token`: 7,575

## HP spread buckets (matched rows)

| bucket | before (B2) | after (applied) | delta |
|---|---|---|---|
| 0 | 14,867 | 20,246 | +5,379 |
| 1-5 | 993 | 594 | -399 |
| 6-20 | 1,675 | 1,072 | -603 |
| 21+ | 9,015 | 4,638 | -4,377 |

## HP spread buckets by era (after)

| era | 0 | 1-5 | 6-20 | 21+ |
|---|---|---|---|---|
| pre-1998 | 1,692 | 154 | 255 | 872 |
| 1998-2009 | 3,492 | 110 | 227 | 538 |
| 2010+ | 15,062 | 330 | 590 | 3,228 |