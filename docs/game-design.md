# Dream Garage: Game Design and Scoring Spec (v1)

*From focused game design session 1 (Nov 12, 2026), amended by the lead chat after review (Nov 13, 2026). Agreed items are logged as D46-D51 in `docs/decisions.md`. No code in this document; formulas are written as math so Claude Code can plan the build.*

**Supersedes:** the session brief's "theme value per dollar" idea. There is no price term anywhere in scoring (D47, section 5).

**Status markers used below**
- **[Agreed, Dnn]**: approved by Max and logged in `docs/decisions.md`.
- **[Default]**: a starting number to tune during testing. Build it as config, not a constant.
- **[Proposed, not reviewed]**: written to fill a gap; Max has not reviewed it. Build hooks for it if cheap, but don't treat it as settled.
- **[Deferred]**: agreed in principle, not built until a prompt needs it.

**Lead review amendments (Nov 13):** spec-fact tags count only for passenger-car bodies, flat-4 dropped from special engines, `manual_offered` judged per variant (3.4, 6.5); uncountable trims fall back to the generation count, snapshots frozen at challenge open, log-scale bounds calibrated on generation counts (3.2); eligibility uses the catalog's body, not raw vPIC (6.6); 0-60 deferred (6.3).

---

## 1. Principles [Agreed, D46]

1. **Scoring changes with the prompt.** Every prompt defines its own attributes, weights, directions and combiner. No single formula wins forever.
2. **Objective first.** Scores come from data facts and from outside authorities' lists. Nobody on the team judges how a car looks. Any team taste appears only as a labeled tag on a specific prompt, never in always-on scoring.
3. **The budget is a ceiling, not a score (D47).** Players try to get the highest total score they can within the budget. Spending less is allowed but usually scores lower, because money buys better cars.
4. **Reward the hunt.** Finding the rare right car should beat picking the obvious popular one. In the Sleeper Agents test, a hunted garage beat the obvious garage by about 13%, which Max confirmed as the right size of gap.
5. **Never score on data we can't trust.** Estimates are labeled. A missing core value makes the car ineligible for that prompt (D51).
6. **Every number is configurable and versioned.** Anchors, weights and tier points live in prompt config so they can be tuned while Max tests.

---

## 2. Score pipeline overview

```
listing + catalog facts
  -> data checks (eligibility, est. labels, unverified flags)          section 6
  -> attribute scores 0-100 via anchor curves / log scale / tables     section 3
  -> car score 0-100 via the prompt's combiner (sum or geometric)      section 4
  -> garage score = sum of 3 car scores, plus synergy                  section 5
  -> budget check (hard ceiling)                                       section 5
  -> result: total + full breakdown stored for display and debugging   section 9
```

Every stage writes its intermediate values into a stored **score breakdown** so Max can see exactly why a car scored what it did (D4: black box to the public, fully visible to Max).

---

## 3. Attribute scores (raw value to 0-100) [Agreed, D48]

Every attribute a prompt uses is turned into a score from 0 to 100 by one of three methods.

### 3.1 Anchor curves [Default values]

An anchor curve is a list of (raw value, score) points. The score for a raw value is **linear interpolation between the two nearest anchors**, clamped to 0 at the low end and 100 at the high end.

- **Diminishing returns are built into the anchor spacing:** the score rises quickly at first and flattens near 100. This applies to every attribute, not only power-to-weight. It is the main defense against a cheap car that maxes one attribute.
- **Anchors are fixed numbers, not market percentiles,** for now: objective, stable day to day, free. Percentiles against the live market can replace them later when we have enough market data.
- **Direction:** each curve has a natural direction (below). A prompt can flip it: flipped score = 100 minus normal score.

Default curves:

| Attribute | Unit | Anchors (raw -> score) | Natural direction |
|---|---|---|---|
| Power-to-weight | lb per hp (lower is better) | 20 -> 0, 14 -> 45, 10 -> 70, 8 -> 83, 6 -> 95, 4 -> 100 | Lighter per hp is better |
| Horsepower | hp | 100 -> 0, 200 -> 40, 300 -> 65, 450 -> 85, 600 -> 95, 800 -> 100 | More is better |
| 0-60 (est.) [Deferred] | seconds | 10 -> 0, 8 -> 40, 6.5 -> 65, 5 -> 85, 4 -> 95, 3 -> 100 | Quicker is better |
| Miles per year | mi/yr | 25,000 -> 0, 15,000 -> 40, 12,000 -> 55, 8,000 -> 75, 4,000 -> 90, 1,000 -> 100 | Fewer is better |
| Total miles | mi | 0 -> 0, 100,000 -> 30, 200,000 -> 60, 300,000 -> 80, 400,000 -> 92, 500,000 -> 100 | More is better (only Million-Mile-type prompts use it this way) |
| MPG (combined) | mpg | 15 -> 0, 20 -> 30, 25 -> 55, 30 -> 70, 40 -> 90, 50 -> 100 | More is better |
| Age | years | Prompt-specific anchors | Prompt decides |

Power-to-weight = curb weight (lb) / horsepower. It inherits the "est." label if either input is estimated.

### 3.2 Log scale for commonness (rarity) [Default values]

Commonness runs from about 30 listings (2008-10 Viper) to tens of thousands (popular generations), so it uses a log scale:

```
rarity = 100 x ( log10(N_max) - log10(n) ) / ( log10(N_max) - log10(N_min) ), clamped to 0..100
```

- `n` = active listing count from `commonness_snapshots` at the prompt's chosen grain (below).
- **Bounds are calibrated on generation-level counts,** not all-years counts. The Camry all-years control (83,605) is not a generation count and must not set `N_max`. [Default] Start with `N_min = 30` and `N_max` = the largest generation-level count in the catalog at calibration time; store the values used with each scoring version and recalibrate periodically.
- Prompts that want "common is good" (blending in) use the flipped score, 100 minus rarity.
- A snapshot with `status = suspect_zero` is treated as **missing**, never as n = 0.

**Rarity grain is chosen per prompt.** Options: `generation` or `trim` (trim only where the trim defines the car, per D45: M cars, Type R, Raptor, Porsche S/GTS/GT3, NISMO, Hellcat, Challenge Stradale). Example of why it matters: at trim grain, a Model 3 *Performance* looks rare (about 3k listings vs about 20k for all Model 3s) and wins Sleeper Agents. But the neighbor only sees "a Model 3," so Sleeper Agents uses generation grain. `commonness_snapshots` must support both grains.

**Uncountable trims fall back to the generation count.** Some defining trims can't be counted by the provider (Spike 3b: Marketcheck labels every Ferrari 360 "Base", so the Challenge Stradale has no trim count). At trim grain, such a car uses its generation count, labeled "est." in the breakdown, rather than being treated as missing (which would make the car ineligible). Curated rarity for these trims is a later option.

**Snapshots are frozen per challenge.** Listing counts change daily. A challenge scores rarity from the latest `ok` snapshot dated on or before the day the challenge opens, and the score breakdown records which snapshot (id and `as_of`) was used, so a garage scores the same tomorrow as today. Snapshots are refreshed on a schedule, not on every submission (Marketcheck free-tier cap).

### 3.3 Lookup tables for categorical facts [Default values]

Categorical facts map to scores through a per-prompt table. Defaults for the facts used so far:

| Fact | Default table |
|---|---|
| Exterior color family | gray / silver / white / black = 100; blue / green / brown / beige = 60; red / yellow / orange / purple = 20 (used as "quiet" score; a prompt can flip or replace it) |
| Body | Prompt-specific; usually an eligibility filter instead of a score (see 6.6) |
| Drivetrain | Prompt-specific |
| Coolness tier | See section 3.4 |

Color family comes from the listing (`exteriorColorSimple` on Autotrader; equivalent per source). The mapping from raw color names to families needs its own small table. VIN-only submissions have no listing color, so color is missing for them (supporting attribute, default 40 per 6.2) unless the verifier returns one.

### 3.4 Coolness: tags rolled up into tiers [Agreed, D50]

Coolness is a **classification, not a measured number.** Store tags as facts, roll them into a tier, and let each prompt decide what each tier is worth.

**Tags (stored truth).** Each tag is a fact with a source:

| Field | Notes |
|---|---|
| grain | `generation`, or `generation + trim` where the trim defines the car (D45). Spec facts derived from variant data are evaluated per variant |
| year range | Lists name specific years. The 2008 Mazda3 on 10Best does not make every Mazda3 a winner |
| tag type | `list_membership` or `spec_fact` |
| tag value | e.g. `gran_turismo_roster`, `10best_2008`, `manual_offered`, `rwd`, `rotary` |
| bucket | for lists: `cool` or `quality` (see below) |
| source | citation URL or curator (Max) |

**Two kinds of tags:**

1. **Enthusiast spec facts** (objective, applied to every car the same way). **They count only for passenger-car bodies** (coupe, convertible, sedan, hatchback, wagon); trucks, vans and SUVs get none. Without this rule, a 2WD manual V10 F-250 would rank as an enthusiast car. Starting set [Default]:
   - `rwd`
   - `manual_offered`: judged on the **variant** (trim + engine), from the transmissions stored on the variant (D43), never on the whole model line. A 2009 Camry V6 does not get credit because the 4-cylinder offered a manual. See the caveat in 6.5.
   - `naturally_aspirated` (vPIC turbo fill rate is low, about 27%; unknown counts as not present, see 6.4)
   - `special_engine`: rotary, flat-6, V10, V12, W12 (maintained as a small lookup table). Flat-4 is excluded: it is every Subaru.
2. **List membership** from outside authorities, split into two buckets:
   - **Cool lists** (feed the coolness tier): Gran Turismo rosters, Top Gear (Max curates), Hagerty watch lists.
   - **Quality lists** (feed "good car" or reliability prompts, NOT the coolness tier): Car and Driver 10Best, Motor Trend Car of the Year. Reason: the Accord has been on 10Best most years since the 1980s, so counting 10Best as "cool" would make the Accord an Icon.
   - Store list membership (a fact) only. Never copy a magazine's text.

**Tier rules [Default, tune in testing]:**

| Tier | Rule |
|---|---|
| Icon | On 2+ cool lists, OR on 1 cool list AND a trim that defines the car |
| Enthusiast | On 1 cool list, OR 3+ enthusiast spec facts |
| Interesting | 1-2 enthusiast spec facts |
| Ordinary | None of the above |

**Unknown facts and tiers [Agreed, D54]:** compute the tier twice, once counting every unknown spec fact as absent and once as present. If the two tiers differ, the car's tier is **unknown**, and an unknown tier scores as a missing supporting value (40, "est.", D51). Without this, a car with blank turbo data would look "Ordinary" and win the flipped Quiet score in Sleeper Agents. Engine configuration and aspiration come from vPIC, then the AI estimate (D54); electric cars get `none`, which never counts as naturally aspirated.

**Tier points [Default]:** Icon 100, Enthusiast 70, Interesting 40, Ordinary 10. Each prompt can override the points, flip them (Sleeper Agents: Ordinary 100, Interesting 70, Enthusiast 40, Icon 10), or ignore coolness entirely.

**List mix is per prompt.** There is a default mix (cool lists drive the tier). A prompt may choose a different list type or a weighted blend of list buckets.

**Tags as requirements.** The same tags can be used as filters ("all three cars must be Gran Turismo cars") instead of scores.

**Coolness layers in use for v1:** enthusiast spec facts and curated lists. **Later:** market-revealed desire (a generation that still sells high for its age, measured at the generation level, never the listing's own price; needs price-by-generation-and-age data we don't have yet). **Much later:** player voting (D17).

### 3.5 Universal attributes [Default weights]

Universal attributes count in every prompt at a small weight. A prompt can raise, lower, flip or zero them.

| Universal | Default weight (share of car score) | Direction | Status |
|---|---|---|---|
| Power-to-weight | 5% | Lighter per hp is better | Agreed (D46) |
| Miles per year | 5% | Fewer is better | Agreed (D46) |
| Reliability | 5% | More reliable is better | Proposed, not reviewed |

**Reliability [Proposed, not reviewed]:** complaint rate = NHTSA complaints for the model and year / commonness of the generation. Lower rate scores higher. Anchors to be calibrated once the catalog has a meaningful number of generations; until then the engineer proposes anchors from existing data for Max to approve. Known weakness: complaints come from all cars ever sold, commonness from cars listed today, so this is a rough signal only. Pre-1995 complaint data is treated as missing (section 6.4). Until reviewed, build with reliability weight 0.

---

## 4. Car score (attributes to 0-100) [Agreed, D49]

Each prompt picks one combiner.

**Weighted sum** (strength in one attribute makes up for weakness in another; for "be impressive overall" prompts):

```
car_score = sum( w_i x s_i ) / sum( w_i )
```

**Weighted geometric mean** (a weak attribute drags the whole car down; for "be X AND Y" prompts):

```
car_score = exp( sum( w_i x ln( max(s_i, 1) ) ) / sum( w_i ) )
```

- `s_i` = attribute score 0-100, `w_i` = weight from prompt config (weights need not sum to 1; they are normalized).
- The floor of 1 inside the log stops a single zero from making the whole car 0. [Default]
- Universal attributes are included in the same list as theme attributes with their own weights.

Why the geometric mean matters (Sleeper Agents, rough numbers): Model 3 Performance (perf 85, rarity 10, quiet 90) vs Taurus SHO (70, 65, 90) at weights 50/20/30. Weighted sum: Tesla 71.5, SHO 75. Geometric: Tesla 56, SHO 74. The geometric mean rewards the hunted car clearly.

---

## 5. Garage score and budget

### 5.1 Garage total [Agreed, D49]

- **Three identical slots.** Every slot is scored by the same prompt config. No role slots.
- **Garage total = sum of the three car scores + synergy bonus** (0 to 300 before synergy).
- **Weakest-link mode** (optional per prompt): garage total = 3 x geometric mean of the three car scores, so one weak car hurts more. Use only when a prompt wants to stop "one hero car plus two beaters."
- A garage with fewer than three eligible cars cannot be scored. [Default]

### 5.2 Budget [Agreed, D47]

- **The budget is a hard ceiling** on the sum of the three cars' prices. Over budget = garage invalid (blocked at submission, with the overage shown).
- **No price term in any score.** No deal bonus, no value per dollar, no reward or penalty for leftover money. Unspent money just means points not bought. A good deal on one car still helps, because it frees budget for another.
- Price source follows D8/D30/D39: in development the captured price is used and flagged unverified; at launch the verified price is used.

**Known trap (goes into the balance test):** "spend to score more" only works when the theme goes up with price. In Million Mile Club the best cars are the cheapest (a 500k-mile Prius for $3k), so the budget never limits anyone. Each prompt must check whether more money actually buys more score.

### 5.3 Synergy [Agreed, D49]

**One synergy mechanic per prompt, at most.** Bonus synergies are **capped at 15% of the sum of car scores** [Default].

| Mechanic | Type | How it works | Example |
|---|---|---|---|
| Requirement | Pass/fail | Garage must meet a rule or it is invalid | Three different brand countries; three different generations |
| Diversity bonus | Bonus | Bonus scales with spread across one attribute | Three different drivetrains or engine layouts |
| Set bonus | Bonus | Bonus when all three share a tag | All Gran Turismo cars; all one color family |
| Lineage | Bonus | Same model family, different generations | E30 / E36 / E46 M3; NA / NB / NC Miata |

Rules:
- **No free set bonuses.** A set bonus may only use tags where matching all three takes hunting (a cool list, a color family, a lineage), not tags most of the market shares ("all Japanese").
- Lineage depends on clean `generation_code` values and the trim distinction (an M3 is not just a 3 Series). It is a good early test of the D45 catalog.
- **The UI shows synergy progress while building:** "Lineage 2/3", "Countries: Japan, Italy, ?".

---

## 6. Data rules [Agreed, D51, unless marked]

### 6.1 Core vs supporting attributes

Each prompt marks its attributes as **core** (the theme depends on it) or **supporting**.

### 6.2 Missing values

| Attribute role | If the value is missing |
|---|---|
| **Core** | **Car is ineligible for this prompt.** Shown at submission ("Can't score this car for Sleeper Agents: no curb weight"), never as a surprise after lock. |
| **Supporting** | Fill down a chain: listing -> variant -> generation. If still missing, the attribute **score** is set to 40 [Default] and labeled "est." |

Why 40 and not 50: a filled-in value must never beat real data, or players will hunt cars with data gaps on purpose. A gap is never better than slightly below average.

Exception: an uncountable defining trim at trim grain falls back to the generation count (3.2); it is not "missing."

### 6.3 Estimated values

- **Score estimates at face value** (no penalty), labeled "est." on the card.
  - Reason: vPIC misses exactly the enthusiast cars (GT-R, Viper, Cayman S, Challenge Stradale, LS 400). Penalizing estimates would push the game away from them. Spike 3 measured AI horsepower within 5% on 14/14 cars and curb weight on 12/14.
- **Popularity-triggered review:** when a variant with an estimated core value has been picked more than N times [Default N = 5, across all players; during solo testing, flag every estimated core value Max picks], it is queued for a one-time manual check. The fix lands on the variant row, so it corrects the value for everyone.
- Estimated status propagates: power-to-weight is "est." if horsepower or curb weight is.
- **0-60 [Deferred]:** would join the AI-estimate chain (same pattern as horsepower: confidence `low`, top-3 citation URLs in provenance, cached per variant). Not built until a prompt uses it; adding it extends D43 and needs its own decision. Caveat: 0-60 depends on manual vs automatic, and we don't know which this car has.
- **Braking distance (70-0) is parked.** Magazine methods and tires vary too much, and older cars are often missing.

### 6.4 "No" vs "unknown"

These must be stored differently.
- Not on the Gran Turismo roster = **no** (a real answer; the car simply lacks that tag).
- Complaints for a 1987 car = **unknown**, not zero.
- Spec-fact tags with unknown source data (e.g. turbo field empty) are **not applied**, and the tag record notes "unknown" so it can be filled later. If an unknown tag could change the car's coolness tier, the tier itself is unknown (3.4, D54). vPIC's blank `Turbo` field means unknown, never "no".

### 6.5 Known data traps, as rules

| Trap | Rule |
|---|---|
| NHTSA complaints are thin before about MY1995, so old cars look flawless | Complaint counts for MY < 1995 are **missing** |
| Five-digit odometers that roll over at 99,999 | MY < 1990 with listed miles < 100,000 -> miles **unverified** [Default] |
| Implausible miles (dealer typos, 1 mile, 999,999) | Miles per year < 1,000 or > 50,000 -> miles **unverified** [Default] |
| Listings marked TMU (true mileage unknown) or "exempt" | Miles **unverified** (keyword check on listing text where available) |
| Unverified miles in a prompt where miles are core | Treated as missing -> car ineligible |
| The actual transmission of a specific car is unknown | `manual_offered` is a variant-level fact (an automatic E46 M3 gets the same credit as a manual, because that variant offered one). Keep any transmission-based input at a small weight; no prompt may make transmission a core attribute until we can get it per car |
| Commonness `suspect_zero` | Missing, never zero |

### 6.6 Body comes from the catalog, not raw vPIC

Eligibility filters on body (Sleeper Agents: sedan, wagon, hatchback, minivan) read the body stored on the catalog variant, never vPIC's raw `BodyClass`. vPIC labels some cars in ways an enthusiast wouldn't (it calls the B9 A4 allroad an SUV), and cars like the 987 Cayman, which has a rear hatch, can show up as hatchbacks; a hatchback label would let a Cayman into Sleeper Agents. Per-generation overrides pin these to the right body (A4 allroad: wagon; 987 Cayman: coupe). Getting the body right on the variant is therefore a v0.2 requirement, not polish.

---

## 7. Prompt config template

Every prompt is one config record. Claude Code should plan a schema for this; it is the main thing scoring reads.

| Field | Meaning |
|---|---|
| `prompt_id`, `title`, `blurb` | Identity and player-facing text |
| `scoring_version` | Version of anchors, tables, log bounds and defaults used (scores must be reproducible) |
| `budget` | Hard ceiling, US dollars |
| `slots` | 3 |
| `opens_at` | Challenge open date; fixes which commonness snapshot is used (3.2) |
| `eligibility` | Filters: body list (catalog body, 6.6), year range, fuel type, required tags, etc. |
| `attributes[]` | For each: attribute id, method (curve / log / table / tier), weight, direction (normal / flipped), role (core / supporting), curve or table override |
| `universal_overrides` | Changes to the default universal weights (raise, lower, flip, zero) |
| `combiner` | `sum` or `geometric` |
| `rarity_grain` | `generation` or `trim` |
| `coolness` | Tier points (or flipped), list mix (cool / quality / weighted blend) |
| `synergy` | One mechanic + its parameters, or none |
| `garage_mode` | `sum` (default) or `weakest_link` |
| `balance_notes` | Obvious winners found, twist applied, data-readiness result (section 10) |

---

## 8. Worked prompts

### 8.1 Sleeper Agents [Agreed, reference test]

*"Three cars your neighbor wouldn't look twice at, all secretly fast. $45k."*

- **Eligibility:** catalog body in sedan, wagon, hatchback, minivan.
- **Combiner:** geometric mean.
- **Attributes:**
  - Performance, weight 45, core: power-to-weight curve.
  - Quiet, weight 35, supporting: average of color family table score and **flipped** coolness tier (Ordinary 100, Interesting 70, Enthusiast 40, Icon 10). Being famous on cool lists counts against a car; this is the objective version of "sporty reputation."
  - Rarity, weight 20, core: log commonness, rarer is better, **generation grain**.
  - Universals at default weights (reliability at 0 until reviewed).
- **Synergy:** requirement, three different generations.

**Illustrative scores** (session estimates for price, specs and listing counts; not verified, universals omitted, and computed with simpler anchors than section 3.1, so recomputed values will differ slightly). Use these as a **sanity check on ranking**, not as exact test fixtures:

| Car | Price | lb/hp | Perf | Quiet | Rarity | Score |
|---|---|---|---|---|---|---|
| 2009 Pontiac G8 GT, gray | $13k | 11.1 | 62 | 85 | 67 | 71 |
| 2013 Ford Taurus SHO, silver | $12k | 12.0 | 56 | 85 | 62 | 66 |
| 2011 Lexus GS 350, gray | $9k | 12.4 | 53 | 100 | 51 | 66 |
| 2017 Volvo V60 Polestar, blue | $25k | 10.6 | 66 | 50 | 97 | 65 |
| 2006 Volvo V70 R, silver | $8k | 12.7 | 51 | 70 | 91 | 64 |
| 2021 Tesla Model 3 Performance, white | $24k | 9.0 est. | 76 | 100 | 18 | 63 |
| 2018 Dodge Charger R/T, gray | $17k | 11.1 | 62 | 85 | 22 | 56 |
| 2016 Toyota Camry XSE V6, silver | $9k | 13.0 | 49 | 100 | 24 | 55 |

| Garage | Cars | Spent | Total |
|---|---|---|---|
| Hunter | G8 GT + SHO + V70 R | $33k | 201 |
| Obvious | Charger R/T + Camry V6 + GS 350 | $35k | 177 |
| Tesla-first | Model 3 Perf. + Camry V6 + GS 350 | $42k | ~182 (loses to Hunter) |

Expected behavior for tests: the hunter garage beats the obvious garage by roughly 10-15%. The budget is a ceiling, not a filter: at $45k a Model 3 Performance garage fits under the budget alongside two cheap sedans, so the Tesla-first play has to lose on scoring. The geometric mean + generation-grain rarity does that work: the Model 3 is common at the Model 3 generation (D45), so its rarity leg collapses even when its performance leg is high. If Model 3 Performance were scored at trim grain, it would jump to about 74 and win; generation grain prevents that.

Known accepted limitation: Charger R/T and G8 GT get the same Quiet score even though the Charger looks like a muscle car. Objective rules can't see looks; rarity separates them. This is a deliberate choice, not a bug.

Note: the Quiet values above were estimated before the spec-fact amendments in 3.4. Recompute them; rankings should hold, but check.

### 8.2 Passport Garage [Proposed, not reviewed]

*"Three cars, three different countries. $50k."*

Draft config for the engineer to hold a place; needs a design pass with Max before build.
- **Synergy:** requirement, three different **brand countries**.
- **Brand country rule (needs Max's confirmation):** heritage brand country, not parent company. Mini = UK, Polestar = Sweden, Volvo = Sweden, Saab = Sweden. Uses the curated `brand_countries` table.
- **Country rarity:** log scale of how many active listings come from that brand country (objective, same method as section 3.2).
- **Open problems found in the exploit pass:**
  - The Fiat 500 (Italian brand, built in Mexico) gets a rare country plus a wrong passport for about $5k, which removes the "the Italian car eats the budget" tension. Likely fix: add coolness tier and performance so a cheap Fiat scores low on everything except country.
  - The wrong-passport bonus is close to free, because most Japanese and Korean cars sold in the US were built in the US. It needs a narrower rule (for example, only when the factory country is uncommon for that brand's US listings). Undecided.
  - The VinFast VF8 (Vietnam) is the cheapest rare country. Possibly fine.
- Good intended answers: Saab 9-7X (Swedish brand, built in Ohio), Saab 9-2X (Swedish brand, built in Japan).

### 8.3 Million Mile Club [Proposed, not reviewed]

*"The highest-mileage garage still on the road. $15k."*

Draft config; needs a design pass with Max.
- **Attributes:** total miles (core, curve in 3.1), reliability (core).
- **Eligibility:** passenger bodies only; exclude commercial vans and cutaways (E-350, Sprinter cargo) unless Max wants them.
- **Data rules that matter most here:** miles plausibility (6.5) and pre-1995 complaints = missing (otherwise any 1980s car scores as perfectly reliable).
- **Open problem:** the budget never limits players here (high-mile cars are cheap). Options: lower the budget, accept leftover money, or add an attribute that rises with price (coolness tier, for example "highest-mileage Icon").
- Expected winners: ex-taxi Prius or Crown Victoria at 400-600k miles. That is a fair answer to the prompt.

---

## 9. What the player and Max see

- **Card:** car facts, coolness badges (e.g. "Gran Turismo roster", "10Best 2008"), "est." marks on estimated values, "unverified" on miles or price where flagged.
- **Eligibility messages at submission,** never after lock.
- **Synergy progress** while building.
- **Score breakdown** (stored for every car and garage): each attribute's raw value, source and confidence, attribute score, weight, combiner, car score, synergy, total, scoring version, and the commonness snapshot (id and `as_of`) used. Visible to Max now. Before public launch, decide how much players see (D4 keeps the formula private).

---

## 10. Balance test [Proposed, not reviewed]

Run on every new prompt before it ships. Built from the session's exploit passes.

1. **Obvious winners:** name the 3 most obvious picks from real car knowledge and score them.
2. **Hunt gap:** build a "hunter" garage and an "obvious" garage. The hunter garage should win by roughly 10-15% (Max approved about 13% in Sleeper Agents).
3. **Budget binds:** does more money buy more score? If not, change the budget or add a price-correlated attribute.
4. **One-attribute carry:** can a cheap car win by maxing a single attribute? If so, use the geometric mean or flatten that curve.
5. **Data readiness:** does every core attribute come from a reliable source with enough fill? Which likely-popular variants have estimated core values (pre-verify them)?
6. **Data holes:** does any data trap in section 6.5 favor a class of cars (old cars, EVs, commercial vehicles)?
7. **Free synergy:** can most garages earn the synergy without hunting?
8. **Rarity grain:** was generation vs trim chosen on purpose? At trim grain, which defining trims fall back to the generation count?
9. **Tag leakage:** do spec-fact tiers put work trucks, commuters or other non-enthusiast cars into Enthusiast or Interesting?

---

## 11. Not yet designed

- **Solo scoring** [Proposed, not reviewed]: until there are other players, show the garage score against a **par garage** per prompt (the hunter garage from the balance test) as a percentage, plus Max's personal best. Letter grades by percentile come when there is a field.
- **More prompts:** Max wants a wider and stranger range (session brief question 7, not yet answered). Each should be tagged with its inputs and whether they exist today.
- **Uniqueness bonus (D15):** multiplayer only; leave a hook in the garage stage.
- **Curated rarity for uncountable trims** (Challenge Stradale and similar).
- **Market-revealed desire** (coolness layer 2), **player voting** (layer 4), **0-60**, **braking distance**.

---

## 12. Build order (reference)

Plan first, one commit per step, per the working agreement. No live paid calls without Max's go-ahead. The v0.2 spec sets the actual scope: catalog connection plus Sleeper Agents end to end, with spec-fact tiers only (curated lists come once Max supplies them).

1. Prompt config schema and scoring version (section 7).
2. Attribute scoring functions: anchor curves, log rarity, lookup tables, direction flip; unit tests for interpolation, clamping and flipping.
3. Combiners (sum, geometric with floor) and garage total (sum, weakest-link); tests.
4. Data checks: core/supporting roles, ineligibility, fill chain with the 40 default, "est." propagation, unverified-miles rules, pre-1995 complaints, suspect_zero handling, catalog body for eligibility.
5. Tags and tiers: tag storage at generation/trim grain with year ranges and buckets; passenger-body rule; variant-level `manual_offered`; tier roll-up. Curated list import later (Max supplies lists).
6. Commonness at both grains (generation and trim) with generation fallback for uncountable trims, snapshot frozen per challenge. Watch the Marketcheck free-tier cap.
7. Synergy mechanics (requirement first, then lineage).
8. Score breakdown storage and a debug view for Max.
9. Sleeper Agents end-to-end as the reference prompt; check that the ranking matches section 8.1.

**Cost note:** new capped calls come from trim-grain commonness (Marketcheck, per generation or trim, refreshed on a schedule and cached). They scale with distinct cars in the catalog, not with players.
