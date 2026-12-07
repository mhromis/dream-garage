# Tiered name matching probe

Second join variant: tier 1 is exact normalized equality
(backbone.model_norm == tcl.model_norm) or backbone.base_model
== tcl.model_norm; tier 2 is the existing token-overlap rule as
a fallback. Nothing applied; this is a measurement.

## Tier use across all matched backbone rows

- exact: **18,975**
- token overlap (fallback): **7,575**

## Change to the 21+ HP spread bucket

Backbone rows in the original 21+ bucket: **9,017**

In the tiered variant those same rows land in these buckets:

| original spread bucket | new bucket | rows |
|---|---|---|
| 21+ | 21+ | 5,558 |
| 21+ | 0 | 3,325 |
| 21+ | 6-20 | 78 |
| 21+ | 1-5 | 56 |

Of the 21+ rows, 6,132 were served by the exact-name tier and 2,885 still fell through to token overlap.