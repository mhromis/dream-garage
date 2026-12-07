# Pre-2010 displacement tolerance: cubic inches vs liters

Report-only. Max asked: compare pre-2010 displacement in cubic inches
from the raw TCL field (tolerance ±3 cid) instead of ±0.25 L.

## Why it matters

The current pre-2010 tolerance of ±0.25 L lets the 6.0 L GM L76
collide with the 6.2 L LS3: |6.0 - 6.2| = 0.2 L, inside the window.
The two are different engines (L76 V8 364 cid vs LS3 V8 376 cid).

## Row 46 (2009 Pontiac G8 GXP) - current behavior

Truth hp = 415. Raw TCL at this (year, make, carline):

    2009.csv r513: carline='G8' displ_L=6.0 displ_cid=364 cyl=8
                   hp=360 eng=1A efid=9GMXV06.0082

Only one G8 record in 2009 TCL: the 6.0 L L76 at 360 hp (the GT).
Backbone G8 6.2 L (LS3, GXP) has |6.2 - 6.0| = 0.2 L, inside 0.25 L,
so the join accepts the 360 hp record for the GXP row. Error 13.3%.

Under **±3 cid**: backbone 6.2 L -> 378 cid. TCL 364 cid. |diff| =
14 cid. Rejected. Row 46 becomes `no_engine_match`. Correct refusal.

## Row 45 (2008 Pontiac G8 GT) - current behavior keeps

Truth hp = 361. Raw TCL at this (year, make, carline):

    2008.csv r810: carline='G8' displ_L=6.0 displ_cid=364 cyl=8
                   hp=360 eng=1 efid=8GMXV06.0082

Join picks 360 hp (GT, L76). Error 0.28%, within 2%.

Under **±3 cid**: backbone 6.0 L -> 366 cid. TCL 364 cid. |diff| =
2 cid. Accepted. Row 45 stays matched.

## Side effects: pre-2010 scan

Over the current 22,195 pre-2010 matched rows, **3,284 (14.8%)
would lose at least one candidate** if the filter switched to
±3 cid from ±0.25 L. Many of these are legitimate matches where
the backbone's `displacement_l` and the TCL's `displ_cid` disagree
on rounding for the SAME engine, not a different engine:

| year/model | backbone | TCL carline | notes |
|---|---|---|---|
| 1993 Ford Thunderbird 5.0 | 5.0 L (305 cid) | THUNDERBIRD 4.9 L (302 cid) | Ford 302 Windsor, 5.0 marketing name = 302 cid. Diff 3 cid, borderline |
| 1993 Mercury Cougar 5.0 | 5.0 L (305 cid) | COUGAR 4.9 L (302 cid) | same 302 Windsor |
| 1993 Chevrolet Lumina 3.1 | 3.1 L (189 cid) | LUMINA 3.3 L (204 cid) | different engines; ±3 cid correctly rejects |
| 1993 Chevrolet Lumina 3.4 | 3.4 L (207 cid) | LUMINA 3.3 L (204 cid) | same engine (3.4 L LQ1 marketed, 204 cid); ±3 cid rejects |
| 1993 Toyota Corolla 1.6 | 1.6 L (98 cid) | COROLLA 1.8 L (108 cid) | different engines (4A-FE vs 7A-FE); ±3 cid correctly rejects |
| 1993 Ford Taurus 3.0 | 3.0 L (183 cid) | TAURUS 3.2 L (195 cid) | 3.0 L Vulcan vs 3.2 L Yamaha SHO V6; different engines; ±3 cid correctly rejects |
| 1993 Mazda 929 3.0 | 3.0 L (183 cid) | 929 2.9 L (180 cid) | same JE 3.0 L V6, Mazda rounds up; ±3 cid rejects legitimate match |

## Conclusion

- Row 46 correctly refuses under ±3 cid (bug fix).
- Row 45 stays matched under ±3 cid.
- **14.8% of pre-2010 matches lose at least one candidate.** A plain
  ±3 cid over-rejects where EPA's cubic-inch rounding doesn't line up
  with the manufacturer's advertised liter figure (Ford 302 = 5.0 L
  marketing = 302 cid EPA; Chevrolet 3.4 L LQ1 = 204 cid). To avoid
  that, the rule would need either:
    - a **hybrid tolerance**: accept if either `|diff_L| <= 0.15 L`
      OR `|diff_cid| <= 3`, so near-identical same-engine pairs
      still pass,
    - or a **source-stricter cid rule** bound to known collisions
      (6.0 vs 6.2 GM V8, 4.6 vs 5.0 Ford V8) by an explicit list.
- Not applied. Waiting on your call. Row 46 stays in the miss list.
