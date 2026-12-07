# MPG fingerprint probe

Validation: on backbone rows where the join is already unambiguous
(spread == 0), does the fingerprint pick the same HP value that the
join matched?

- spread-0 backbone rows checked: **14,829**
- fingerprint picked the correct HP: **14,713** (99.2%)

## 21+ HP spread bucket

- bucket size: **9,050**
- fingerprint could resolve (>= 2 candidate HP groups each with MPG data):
  **8,249** (91.1%)

## Examples

| year | make | model | displ | UCity | UHighway | orig HP values | orig spread | fingerprint picked HP | candidate HP groups with MPG |
|---|---|---|---|---|---|---|---|---|---|
| 1993 | Ford | Taurus SHO | 3.0 | 20.0 | 33.3333 | 140;220 | 80 | 220 | 2 |
| 1993 | Ford | Thunderbird | 3.8 | 21.1111 | 34.0 | 140;210 | 70 | 210 | 2 |
| 1993 | Ford | Thunderbird | 3.8 | 19.0 | 29.0 | 140;210 | 70 | 210 | 2 |
| 1993 | Ford | Thunderbird | 3.8 | 19.0 | 31.0 | 140;210 | 70 | 210 | 2 |
| 1996 | Ford | Mustang | 4.6 | 19.0 | 31.0 | 210;300 | 90 | 210 | 2 |
| 1996 | Ford | Mustang | 4.6 | 20.0 | 35.0 | 210;300 | 90 | 210 | 2 |
| 1996 | Ford | Mustang | 4.6 | 20.0 | 33.3333 | 210;300 | 90 | 210 | 2 |