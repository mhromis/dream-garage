# EF_ID parse-rate check (1998-2009)

For each year, how often EF_ID at TCL characters 5-8 parses to NN.N,
and - of the parsed values - how often that displacement is in the
backbone's displacement set for the same (year, make, model_norm).

| year | TCL rows | EF_ID present | parsed NN.N | parse rate | parsed-in-backbone-set | backbone-match rate |
|---|---|---|---|---|---|---|
| 1998 | 2669 | 2669 | 2445 | 91.6% | 618 | 25.3% |
| 1999 | 2821 | 2821 | 2598 | 92.1% | 629 | 24.2% |
| 2000 | 2660 | 2660 | 2457 | 92.4% | 582 | 23.7% |
| 2001 | 2433 | 2433 | 2285 | 93.9% | 667 | 29.2% |
| 2002 | 2363 | 2363 | 2237 | 94.7% | 575 | 25.7% |
| 2003 | 2497 | 2497 | 2355 | 94.3% | 579 | 24.6% |
| 2004 | 2489 | 2489 | 2366 | 95.1% | 633 | 26.8% |
| 2005 | 2666 | 2666 | 2616 | 98.1% | 714 | 27.3% |
| 2006 | 2693 | 2693 | 2645 | 98.2% | 764 | 28.9% |
| 2007 | 2845 | 2845 | 2821 | 99.2% | 875 | 31.0% |
| 2008 | 3015 | 3015 | 2993 | 99.3% | 1005 | 33.6% |
| 2009 | 2950 | 2950 | 2926 | 99.2% | 1019 | 34.8% |

## Example parsed EF_ID values whose displacement was not in the backbone's set

### 1998

- `WCRXT03.95B2` -> 3.9L vs backbone set for (1998, DaimlerChrysler, B1500 VAN 2WD): [none]
- `WCRXT03.95B2` -> 3.9L vs backbone set for (1998, DaimlerChrysler, B1500 VAN 2WD): [none]
- `WCRXT03.95B2` -> 3.9L vs backbone set for (1998, DaimlerChrysler, B1500 VAN 2WD): [none]
- `WCRXT03.95B2` -> 3.9L vs backbone set for (1998, DaimlerChrysler, B1500 VAN 2WD): [none]

### 1999

- `XCRXV02.0VB0` -> 2.0L vs backbone set for (1999, DaimlerChrysler, NEON (DODGE)): [none]
- `XCRXV02.0VB0` -> 2.0L vs backbone set for (1999, DaimlerChrysler, NEON (DODGE)): [none]
- `XCRXV02.0VB0` -> 2.0L vs backbone set for (1999, DaimlerChrysler, NEON (DODGE)): [none]
- `XCRXV03.5VB0` -> 3.5L vs backbone set for (1999, DaimlerChrysler, 300 M): [none]

### 2000

- `YCRXV02.0VB0` -> 2.0L vs backbone set for (2000, Chrysler LLC, NEON): [none]
- `YCRXV02.0VB0` -> 2.0L vs backbone set for (2000, Chrysler LLC, NEON): [none]
- `YCRXV02.0VB0` -> 2.0L vs backbone set for (2000, Chrysler LLC, NEON): [none]
- `YCRXV02.0VB0` -> 2.0L vs backbone set for (2000, Chrysler LLC, NEON): [none]

### 2001

- `1CRXT03.95B9` -> 3.9L vs backbone set for (2001, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `1CRXT03.95B9` -> 3.9L vs backbone set for (2001, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `1CRXT03.95B9` -> 3.9L vs backbone set for (2001, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `1CRXT03.95B9` -> 3.9L vs backbone set for (2001, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]

### 2002

- `2CRXV02.0VD0` -> 2.0L vs backbone set for (2002, Chrysler LLC, NEON): [none]
- `2CRXV02.0VD0` -> 2.0L vs backbone set for (2002, Chrysler LLC, NEON): [none]
- `2CRXV02.0VD0` -> 2.0L vs backbone set for (2002, Chrysler LLC, NEON): [none]
- `2CRXV02.0VD0` -> 2.0L vs backbone set for (2002, Chrysler LLC, NEON): [none]

### 2003

- `3CRXV02.0VD0` -> 2.0L vs backbone set for (2003, Chrysler LLC, NEON): [none]
- `3CRXV02.0VD0` -> 2.0L vs backbone set for (2003, Chrysler LLC, NEON): [none]
- `3CRXV02.0VD0` -> 2.0L vs backbone set for (2003, Chrysler LLC, NEON): [none]
- `3CRXV02.0VD0` -> 2.0L vs backbone set for (2003, Chrysler LLC, NEON): [none]

### 2004

- `4CRXV02.0VH0` -> 2.0L vs backbone set for (2004, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]
- `4CRXV02.0VH0` -> 2.0L vs backbone set for (2004, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]
- `4CRXV02.0VH0` -> 2.0L vs backbone set for (2004, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]
- `4CRXV02.0VH0` -> 2.0L vs backbone set for (2004, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]

### 2005

- `5CRXV02.0VH0` -> 2.0L vs backbone set for (2005, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]
- `5CRXV02.0VH0` -> 2.0L vs backbone set for (2005, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]
- `5CRXV02.0VH0` -> 2.0L vs backbone set for (2005, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]
- `5CRXV02.0VH0` -> 2.0L vs backbone set for (2005, Chrysler LLC, NEON/SRT-4/SX 2.0): [none]

### 2006

- `6CRXV02.4VE1` -> 2.4L vs backbone set for (2006, Chrysler LLC, STRATUS 4-DR): [none]
- `6CRXV02.4VE1` -> 2.4L vs backbone set for (2006, Chrysler LLC, STRATUS 4-DR): [none]
- `6CRXT02.4ME0` -> 2.4L vs backbone set for (2006, Chrysler LLC, WRANGLER/TJ 4WD): [none]
- `6CRXT02.4ME0` -> 2.4L vs backbone set for (2006, Chrysler LLC, WRANGLER/TJ 4WD): [none]

### 2007

- `7CRXT05.7PE0` -> 5.7L vs backbone set for (2007, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `7CRXT05.7PE0` -> 5.7L vs backbone set for (2007, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `7CRXT03.7NE0` -> 3.7L vs backbone set for (2007, Chrysler LLC, LIBERTY/CHEROKEE 2WD): [none]
- `7CRXT03.7NE0` -> 3.7L vs backbone set for (2007, Chrysler LLC, LIBERTY/CHEROKEE 2WD): [none]

### 2008

- `8CRXT05.7PE0` -> 5.7L vs backbone set for (2008, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `8CRXT05.7PE0` -> 5.7L vs backbone set for (2008, Chrysler LLC, RAM 1500 PICKUP 2WD): [none]
- `8CRXT05.7PE0` -> 5.7L vs backbone set for (2008, Chrysler LLC, RAM 1500 PICKUP 4WD): [none]
- `8CRXT05.7PE0` -> 5.7L vs backbone set for (2008, Chrysler LLC, RAM 1500 PICKUP 4WD): [none]

### 2009

- `9CRXJ04.0TN0` -> 4.0L vs backbone set for (2009, Chrysler LLC, JOURNEY 2WD): [none]
- `9CRXJ04.0TN0` -> 4.0L vs backbone set for (2009, Chrysler LLC, JOURNEY 2WD): [none]
- `9CRXJ04.0TN0` -> 4.0L vs backbone set for (2009, Chrysler LLC, JOURNEY 4WD): [none]
- `9CRXJ04.0TN0` -> 4.0L vs backbone set for (2009, Chrysler LLC, JOURNEY 4WD): [none]
