# Generations for the catalog seed: options memo

*Lead chat, Nov 17, 2026. Requested by the Spike 4 spec (question 7) and approved by Max as the step before the seed-build spec. Proposes; Max decides.*

## The problem

Every seeded variant needs a `generation_id` (D45). EPA's vehicle file has no generation concept. The seed needs, for every make + model family with 2000+ backbone rows, a list of generations with US model-year ranges, the model's own chassis code (never a shared platform, per the existing rule), and facelift phases.

## Evidence

### 1. EPA engine-change breaks (Spike 4 `generation_breaks.csv`)

The signal marks a break when a model's set of engines (displacement and cylinders) changes from the previous year. Scored against the generation start years recorded in `data/spike4/truth.csv` for 12 EPA models, 2000+ only, a break within 1 year of the true start counts as caught:

| EPA model | true starts (truth.csv) | breaks flagged | caught |
|---|---|---|---|
| Ford Mustang | 2005, 2015 | 9 | 2/2 |
| Chevrolet Camaro | 2010, 2016 | 4 | 2/2 |
| Subaru WRX | 2015, 2022 | 1 | 1/2 |
| VW GTI | 2009, 2015, 2022 | 4 | 0/3 |
| VW Golf R | 2015, 2022 | 0 | 0/2 |
| BMW 328i | 2006, 2012 | 2 | 2/2 |
| BMW 330i | 2019 | 1 | 0/1 |
| Chevrolet Corvette | 2005 | 4 | 1/1 |
| Toyota Camry | 2018 | 5 | 0/1 |
| Dodge Charger | 2011 | 3 | 1/1 |
| Toyota Prius | 2010 | 2 | 1/1 |
| Lexus GS 350 | 2013 | 0 | 0/1 |
| **Total** | **19** | **35** | **10/19** |

The 2012 Impreza WRX has no EPA model of its own (it sits inside the Impreza rows), so it could not be scored.

The signal misses wherever an engine carries over into a new generation (GTI's 2.0T, GS 350's V6, Camry). It fires on mid-generation engine changes (Mustang in 2011, 2013 and 2018), so most of its breaks are noise. **It cannot define generations on its own.**

### 2. Existing AI generation lookup (`web/src/lib/catalog/aiGen.ts`, from Spike 3b)

- Haiku + web search, one call per car.
- Rules: the model's own code (no MEB, MQB, TNGA), phase for facelifts only, confidence, and `check_me`.
- Spike 3b ran it on 14 cars: 12 came back high confidence, and the 2 `check_me` flags were real edge cases (G70 facelift, ID. Buzz with no common code).
- It has never been scored against a truth set.
- It answers one car at a time, so filling the seed with it as-is would mean one call per model-year.

### 3. Wikidata

Spike 4 Step E found model-level coverage, but unreliable at the grain we need for US mainstream cars. It isn't worth pursuing for this.

### 4. Model family from EPA

- EPA's `baseModel` field already groups raw model names into families: 1,032 make + family groups for 2000+, compared with 4,586 raw model names.
- It puts the Shelby GT500, Bullitt and Mach 1 under Mustang, GTI under "Golf/GTI", Cayman GT4 under Cayman, and BMW's 328i and 335i under 3 Series.
- It splits the WRX from the Impreza only from 2015, which matches the cars.

## Options

| Option | How | Verdict |
|---|---|---|
| A. Hand-curated table | Max or a research agent writes every generation | Accurate, but about 1,000 families is too many to maintain by hand. Keep it as the override layer only |
| B. Breaks derived from EPA | Use `generation_breaks.csv` as boundaries | 10/19 caught, about 2 breaks flagged per true one. Reject as the source; keep it as a review trigger |
| C. Wikidata | SPARQL by model | Coverage too thin. Reject |
| **D. AI per model family** | One call per EPA make + `baseModel`, returning **every** generation sold in the US with model-year ranges, code, name and facelift phases | **Recommended** |

## Recommendation: option D, with checks and an override table

1. **One call per family.**
   - Uses the existing `aiGen` rules (own chassis code, phase for facelifts only, confidence, citations).
   - Returns a list of generations covering every model year the backbone has for that family, as US **model years**. The truth file mixes model years and production years (E92 M3, 8th-gen Civic), and the catalog must not.
   - About 1,032 families, roughly $31 at Spike 4's per-call upper bound, before dropping cargo vans and postal vehicles.
2. **Checks run with no AI calls.** Each one flags rows for review; none of them auto-fixes anything.
   - Every backbone year for the family falls inside exactly one generation, or inside an overlap the AI declared (below).
   - Gaps and years outside every range are flagged.
   - An EPA engine-set change in a year the AI calls mid-generation, or a new AI generation with no engine change, is flagged. This is a weak signal: it only queues a look.
   - Confidence below high, or `check_me`, is flagged.
3. **Overlap years are normal, not errors.** One model year can belong to two generations: an outgoing body still on sale beside the new one, or a coupe that lagged the sedan. When that happens, the generation is assigned per backbone row using body and engine, and the row is flagged if those don't settle it. Today's `findGenerationFor` returns the first match by year, which is wrong for these years. The seed spec should replace that.
4. **Override table.**
   - Append-only, like `variant_corrections`. It holds hand fixes (code, year range, phase) with a source URL per fix.
   - The curated special-trims list and this table are the only hand-maintained catalog data.
5. **Generations come before engine calls.** The approved engine grouping (model + engine, hp per year) should group by **family + generation + engine**, and each engine call should receive the generation code as part of its hint. Without that, one call can cover a carried-over engine across two generations with different ratings (GTI's 2.0T in Mk6 vs Mk7). Grouping by generation will push the engine call count somewhat above 2,866. The pilot gives the real number.

## Lens concerns

- **Car enthusiast:**
  - The model-year vs production-year mismatch.
  - Overlap years.
  - Under D45, the M3 is a 3 Series generation (E90) with `chassis_code` E92, not its own generation. That is right for commonness, but the AI must not invent "E92" as a separate 3 Series generation. The prompt should state it.
  - The pre-2015 WRX sits inside Impreza rows, so its generation is the Impreza's.
- **Data architect:**
  - Code spelling drift ("Mk7" vs "MK7", "S197" vs "S-197") would create duplicate generations under the unique key. Codes need one normal form before insert, and the generation rows already created by pastes have to be reconciled against the seed.
  - `sameFamily()` can't match "Golf/GTI" to a vPIC "GTI", so the seed needs a family crosswalk from vPIC model names to EPA `baseModel`.
- **Game designer:** lineage synergy and generation-level rarity both depend on clean codes and correct overlap years. A wrong generation silently changes a car's rarity.
- **Cost:** about 1,032 calls, roughly $31 upper bound. Pilot first.

## Pilot (part of the seed-build pilot)

1. Run the family call on every family in `truth.csv`, about 25 families.
2. Score against truth on two things: the generation code (after normal-form cleanup) and the start year, within 1 year, with production-year truth rows marked as such.
3. Log `response.usage` per call.
4. Report how many families trip each check.

Go for the full run if codes match on at least 90% of truth rows and every miss is explained.

## Open questions for Max

1. Do you accept EPA `baseModel` as the model-family source, with a vPIC crosswalk?
2. Should overlap-year rows that body and engine can't settle go to review, or default to the newer generation with a flag? I recommend review, since these are few.
