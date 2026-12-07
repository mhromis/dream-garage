# Decision Log

Settled decisions, newest section at the bottom. Check here before reopening anything. To change a decision, add a new entry that supersedes the old one; don't edit history.

---

## Concept (Oct 22-23, 2026)

| # | Decision | Why |
|---|---|---|
| D1 | **Game:** build a dream garage from real, live used-car listings against a challenge (budget, slot count, theme). Daily and weekly cadence | Gamifies something car people already do in forums and comment sections, with real prices enforced |
| D2 | **Buy-now mode first.** Auction mode (pick before the hammer price is known; can bust the budget) comes later, with a fixed end window | Buy-now prices are knowable at submission; auctions need their own rules |
| D3 | **US only** for now; zone-based geography later | Data providers and legal research are US-focused |
| D4 | **Private repo, not open source.** Scoring stays a black box | Protects scoring from gaming |
| D5 | **Built Dex-style** (chat specs, Claude Code builds, Max verifies), upgraded per `DEV-PROCESS.md` | The process worked; fix its gaps rather than replace it |

## Intake and integrity

| # | Decision | Why |
|---|---|---|
| D6 | *(Superseded by D39)* **Link-only intake, auto-filled. No manual data entry** | Integrity: players can't type their own facts |
| D7 | **Players come from the sites they already use** (CarGurus, Autotrader, etc.). The game adapts to them, not the reverse | Gamify existing behavior |
| D8 | **The player never supplies the price.** The capture step (link, extension, screenshot) only identifies the car (VIN/URL). Price comes from a provider lookup by VIN | Pages and screenshots can be spoofed; provider data can't be edited by the player |
| D9 | *(Reopened, see Parked)* **Unverifiable price rule:** if a price can't be verified, score at the higher of the claimed price and market value | Makes faking a low price pointless |
| D10 | **Listing must have been live during the challenge window** (provider first/last-seen dates) | Blocks stale or sold listings |
| D11 | **No server-side scraping of marketplaces; no bot-wall workarounds.** Never server-fetch Facebook Marketplace or Craigslist | Legal risk (terms of service, DMCA §1201, Craigslist litigation) |

## Anti-repetition and anti-meta

| # | Decision | Why |
|---|---|---|
| D12 | **Freshness window:** cars must be recently listed (e.g. last 48-72 hours) | The market rotates, so yesterday's picks aren't eligible |
| D13 | **No repeat VINs per player** (per season or ever, TBD) | Forces new hunting |
| D14 | **Rotating prompt deck** of challenge parameters | Daily variety without hand-writing every prompt |
| D15 | **Uniqueness bonus:** a car's points shrink the more players pick it. Formula stays black box | Kills convergence on one "solved" answer |
| D16 | **Blind picks** until the challenge locks | No copying the leaderboard |
| D17 | **Scoring = algorithm + community.** Head-to-head (Elo-style) voting comes later | Algorithm keeps value honest; fans decide what's cool |

## Data and legal (Oct 23-25, 2026)

| # | Decision | Why |
|---|---|---|
| D18 | *(Superseded by D31)* **Primary price check: Visor by VIN** (dealer inventory, $0.003/lookup). **Fallbacks: Auto.dev, Marketcheck** (private party, history) | Cheapest per verified car; see `docs/research/research-intake-and-data.md` |
| D19 | **Free enrichment:** NHTSA vPIC, recalls, complaints, NCAP; EPA fuel economy | Free, public domain, bulk downloadable |
| D20 | **eBay API out for now** | Its terms ban mixing eBay listings with other sources and using the data to model prices |
| D21 | **Max reports permission from providers for public display and storage** (Oct 25). Save the written confirmations in `docs/research/provider-permissions/` | Was the blocking licensing question |
| D22 | **Never rehost listing photos.** Facts only; at most a small linked thumbnail or our own art | Copyright (Trader v. CarGurus) |
| D23 | **Privacy display rules:** mask VINs publicly; no private-seller names, phones or exact addresses; city/state only | Seller privacy, CCPA caution |
| D24 | **Free entry only.** No paid-entry prize pools | California gambling law on daily fantasy |

## Tooling (Oct 25-29, 2026)

| # | Decision | Why |
|---|---|---|
| D25 | **GitHub, private repo** | Already used for Dex; best Claude Code integration |
| D26 | **API keys only in `.env`**; Claude Code denied from reading it; gitleaks pre-commit hook | Keys never enter code, commits, or chat |
| D27 | **Spikes in Python.** App stack decided after the spikes | Fast for data work; don't commit to a stack before the data is proven |
| D28 | **Project lives at `C:\Side_Proj\Dream_Garage`** | Max's choice |

## Development approach (Oct 29, 2026)

| # | Decision | Why |
|---|---|---|
| D29 | **Free-first development.** Build and test with free sources only: NHTSA/EPA, plus the Marketcheck (500/mo) and Auto.dev (1,000/mo) free tiers. No paid plans or design dependencies on paid data until there's a testable tool. **Marketcheck's free tier may be used live** for real-price checks, behind the guardrails in `CLAUDE.md` (offline by default, Max's go-ahead per session, daily/monthly call caps in code, 24-hour VIN cache). All accounts are on free plans with no auto-upgrade or auto-reload, so the worst case is hitting a cap, never a bill | Get to a working tool before spending money, with real data available when needed |
| D30 | **Price verification is a pluggable step.** In development, cars are accepted with a captured price flagged "unverified." Spike 0's saved provider responses serve as local test data. A paid verifier slots in later without changing the rest of the build | Lets the game be built and tested without a paid dependency, while keeping D8 as the launch rule |
| D31 | **Supersedes D18.** Spike 0 results: Marketcheck strongest (20/20 found, 8/20 strictly verified, all seller types); Visor weak (7/20 found, 5/20 verified, all within Marketcheck's 8); Auto.dev data lags by months. **Marketcheck is the planned launch verifier, deferred per D29.** Visor optional; Auto.dev not used for price | See `docs/research/spike-0-results.md` |
| D32 | **Recall counts mean NHTSA safety recalls only**, by model and year. Not emissions recalls or manufacturer service programs | Scope of NHTSA data, found in Spike 0 |

## Stack and v0.1 (Oct 29, 2026)

| # | Decision | Why |
|---|---|---|
| D33 | **Stack: Next.js + TypeScript + Tailwind**, app in `web/`. See `docs/stack.md` | It's a game, so build on the real stack from day one; React familiar from Dex; TypeScript catches mistakes in a many-object app |
| D34 | **Local only for now.** No hosting, no database in v0.1; garages saved as JSON in `data/garages/`. Supabase and Vercel added when a feature needs them | No rush to deploy; nothing to pay for or manage yet |
| D35 | **Personal-use image exception.** While the app runs only on Max's machine, stock car images can be used freely. Credits are stored anyway. **D22 comes back into force before anyone else sees the app** | No distribution, no money moving; revisit at the right moment instead of carrying it forward |
| D36 | *(Superseded by D41)* **Car images come from a local image bank** built from Wikimedia Commons (one stock image per model generation, front three-quarter or side view), with Max's own images able to override any entry. Fallback: tinted body-style silhouette. Not using Imagin.studio without our own key | Free, good enthusiast coverage, consistent look; Wikimedia test returned a white FL5 Type R front three-quarter view |
| D37 | *(Superseded by D39)* **Link-only intake.** No browser extension. Phone share links count as links | Players paste from the sites and apps they already use; a share link is just a URL |
| D38 | **v0.1 = solo skeleton:** 3 fixed slots, budget field with verified/unverified totals, cards with all scoring inputs, JSON save, live Marketcheck verification behind a button and the guardrails. No scoring yet | Prove link to data to screen before designing scoring |

## Intake revised (Nov 3, 2026)

| # | Decision | Why |
|---|---|---|
| D39 | **Supersedes D6 and D37. One smart input that accepts a link or a VIN; the VIN is the car's key either way.** A 17-character VIN is detected as a VIN; anything else is a link. **Link is the default path** (free on supported sites, keeps listing context: link out, page price, color). **VIN is the universal fallback:** if a link is blocked or has no VIN, the slot asks for the VIN and keeps the link (link + VIN). **VIN-only submissions must be confirmed as a current listing by the verifier** before they count at launch; in personal v0.1 they're accepted and flagged unverified. The card shows how the car came in (link / link + VIN / VIN only). The player still never supplies the price (D8) | Spike 1: CarGurus, Cars.com, Carvana and eBay block automated reads, even rendered. VIN-only for everyone adds friction (17 characters, often hidden, hard on mobile) and fully depends on the paid verifier to prove the car is for sale |

## Design (Nov 3, 2026)

| # | Decision | Why |
|---|---|---|
| D40 | **Visual direction: "Festival, racing livery."** Racing-game sharpness (slanted tabs, italic display type, cut-corner cards, boost-meter budget) in classic livery colors: off-white, navy, a three-stripe band, red for attention, racing yellow highlights. Livery is a setting (Martini default; M Stripe, Le Mans GT). See `docs/design.md` | Max picked the Forza-Horizon-style energy but wanted classic racing colors instead of neon, and a look that doesn't read as AI-generated |

## Images (Nov 3, 2026)

| # | Decision | Why |
|---|---|---|
| D41 | **Supersedes D36. v0.1 cards use body-style silhouettes, not photos.** The design pass turns them into a proper illustrated set (coupe, roadster, sedan, SUV, truck, wagon, hatch) in the livery style. The commit 3 manifest/pin code stays as a manual-override layer; the Wikimedia search builder is experimental and not being extended. **When real images return, they come from an on-demand lookup cached per model** (fetch once per year/make/model/trim, reuse for every player), likely a paid studio-render service priced before launch (D29) | Wikimedia photos are inconsistent (angles, backgrounds, lighting) and a pre-built bank can't cover an open-ended car list. A cache keyed by model keeps cost tied to distinct models, not players |
| D42 | **Partly supersedes D41. Cards show studio renders from carimage.dev**, falling back to the silhouette when the car isn't covered or the match is low-confidence. Free plan (100 images/month, personal non-commercial use). Per its terms, render bytes are not stored on disk; only the vehicle-match and color data are cached. Manual pins still override. Before anyone else sees the app, move to a paid plan (commercial license, allows storing copies) or reassess | Render APIs now have usable free tiers with transparent backgrounds, 9 angles and color matching, which fixes the consistency problem that sank Wikimedia (D36). The paid upgrade is $49/month and only needed at launch |

**Known consequence of D11 + D39:** Facebook Marketplace and Craigslist links are never read by code; those cars come in through the VIN fallback (link + VIN). Revisit with the private-seller question before launch.

## Data (Nov 9, 2026)

| # | Decision | Why |
|---|---|---|
| D43 | **Catalog (`variants`) stores facts only, no images and no bulk paid-API data.** Public-domain bulk data (NHTSA vPIC, EPA Test Car List) is fair game and lives in `variants` (via its parent `generations`); listing-level facts (price, miles, color, status) stay in the listing layer, short-lived per car. **Horsepower chain: vPIC → `ai_web_estimate`.** EPA Test Car List is not used for HP (Spike 3 measured 40% accuracy on filled matches: the TCL matcher often picks a related test configuration whose engine differs from the listed trim). **Curb weight chain: EPA (ETW − 300 lb) → `ai_web_estimate`.** **Transmissions chain: EPA transmission codes → vPIC `TransmissionStyle`.** The AI fallback is labeled with confidence `low` and stores its top-3 citation URLs in `provenance`. Horsepower is stored as US SAE net (foreign-market PS/kW is converted before storage). **Market data lives in a separate, time-stamped `commonness_snapshots` table, append-only, measured at the generation level with the exact query recorded.** D45 details the identity model this plugs into. See `docs/research/spike-3-catalog.md` and `docs/research/spike-3b-generations.md` | Keeps Supabase small and re-distributable; avoids provider-TOS issues with persisting bulk Marketcheck/Auto.dev payloads; separates the stable model-level truth (generation → variant, per D45) from the volatile listing layer and from the time-series market layer |
| D44 | *(Superseded by D45)* **Catalog key is the VIN pattern (positions 1-8 + position 10 of the VIN).** 9 characters. Position 9 (check digit) and 11-17 (serial) are excluded. One row per pattern, upserted idempotently. Commonness is counted at the **model family** level, since Marketcheck indexes on family (`3 Series`, `360`, `LS`) with trim as a separate field; catalog carries both `model` and `model_family` so lookups work either way | VIN pattern is free, exact, and universal across every provider we might use. Model family matches how Marketcheck counts active listings; Spike 3 found `M340i` → `3 Series+trim`, `Challenge Stradale` → `360` (no trim), `LS400` → `LS` likely. Measuring commonness at family level is also what players intuitively mean ("how rare is a 360?", not "how rare is this specific CS trim?") |
| D45 | **Supersedes D44. Catalog identity is generation → variant.** A generation is a major platform or chassis (987, E46, NA, R35, F131, G20) with its US model-year range. A variant is generation + model year + trim + body + engine + drivetrain, and holds the performance facts (HP, curb weight, transmissions); the facelift phase (987.1, B9.5, LCI, CBA/DBA) is stored on the variant. Body- or drivetrain-specific codes (GSJ15 vs GSJ10, I12 vs I15, G21, UCF21) live on the variant as `chassis_code`; `generation_code` stays the model-family code. The VIN pattern (positions 1-8 + 10) is a **lookup** table pointing at a variant; several patterns can share one variant, and ambiguous patterns keep their candidates in `candidate_variant_ids`. Cars without 17-character VINs (pre-1981, JDM chassis numbers) attach to a generation and variant directly, without a `vin_patterns` row. Commonness, curated lists and the uniqueness bonus work at the generation level, narrowed by trim where the trim defines the car (M cars, Type R, Raptor, Porsche S/GTS/GT3, NISMO, Hellcat, Challenge Stradale). `commonness_snapshots` records the exact query sent (`query_make`, `query_model`, `query_trim`, `year_min`, `year_max`) so a zero filed under the wrong car is traceable; a zero for a car we have a live listing for is `status='suspect_zero'`, not `ok`. See `docs/research/spike-3b-generations.md` | The VIN pattern split one car into many rows (model year, restraint codes) while lumping trims and transmissions together, and does not exist for classics or JDM imports. Enthusiasts and players think in generations (E46, NA, 987, R35). Measuring rarity by raw `model_family` filed failed Marketcheck queries (M340i → 0, Challenge Stradale → 0) under the wrong car; recording the exact query makes those zeros recoverable instead of becoming silent lies |

## Game design (Nov 13, 2026)

| # | Decision | Why |
|---|---|---|
| D46 | **Scoring framework.** Each prompt defines its own attributes, weights, directions and combiner. Scores come only from data facts and outside authorities' lists; team taste appears only as a labeled tag on a specific prompt. Every number (anchors, weights, tier points, log bounds) lives in versioned prompt config. A full score breakdown is stored for every car and garage. Universal attributes power-to-weight and miles per year count in every prompt at a default 5% each; a prompt can raise, lower, flip or zero them. See `docs/game-design.md` | No single formula wins forever; objective inputs keep scoring defensible; versioning makes scores reproducible while Max tunes |
| D47 | **The budget is a hard ceiling; there is no price term in any score.** Over budget blocks submission. No deal bonus, no value per dollar, no reward for leftover money. Replaces the session brief's "theme value per dollar" idea. Every prompt must show that more money buys more score | Players chase the highest score within the budget; a good deal on one car still helps by freeing money for another. Prompts where price doesn't buy score (Million Mile Club) need a fix before they ship |
| D48 | **Attribute scores 0-100.** Numeric facts use fixed anchor curves with diminishing returns; commonness uses a log scale with bounds calibrated on generation-level counts; categorical facts use lookup tables; any attribute can be flipped per prompt. Rarity grain (generation or defining trim, per D45) is chosen per prompt. A defining trim the provider can't count falls back to its generation count, labeled. A challenge scores rarity from the latest `ok` snapshot on or before its open date, recorded in the breakdown. `suspect_zero` counts as missing | Fixed anchors are stable and free; log scale fits counts from about 30 to tens of thousands; generation grain stops trim-level rarity from rewarding the obvious car (Model 3 Performance); the fallback keeps cars like the Challenge Stradale eligible (Spike 3b); frozen snapshots keep scores reproducible |
| D49 | **Car and garage scores.** Car score is a weighted sum or a weighted geometric mean (floor of 1 per attribute), chosen per prompt. Garage = three identical slots, summed, plus at most one synergy mechanic (requirement, diversity, set or lineage); bonus synergies are capped at 15% of the car-score sum and set bonuses must need hunting. Optional weakest-link mode | The geometric mean makes "be X and Y" prompts reward the hunted car; one capped synergy turns three picks into a portfolio without overwhelming the car scores |
| D50 | **Coolness is stored tags rolled into tiers** (Icon, Enthusiast, Interesting, Ordinary), with tier points set per prompt. Tags are enthusiast spec facts (counted only for passenger-car bodies; `manual_offered` judged per variant; no flat-4) and list memberships split into cool lists (tier) and quality lists (not tier). Store membership facts only, never magazine text | A classification from facts, not team taste; the body rule and variant grain stop work trucks and commuters from ranking as enthusiast cars; splitting quality lists keeps the Accord from becoming an Icon |
| D51 | **Data rules for scoring.** A missing core value makes the car ineligible, shown at submission. A missing supporting value fills listing → variant → generation, else scores 40 labeled "est.". Estimates score at face value, labeled, with a manual check once a variant is popular. "No" and "unknown" are stored differently. The trap rules in `docs/game-design.md` section 6.5 apply (pre-1995 complaints missing, miles plausibility, transmission never core). Eligibility uses the catalog variant's body, never raw vPIC | Never score on data we can't trust; a gap must never beat real data; penalizing estimates would push players away from the enthusiast cars vPIC misses; vPIC's body labels let a Cayman pass as a hatchback |

## v0.2 (Nov 14, 2026)

| # | Decision | Why |
|---|---|---|
| D52 | **Amends D43's horsepower chain: cross-check vPIC against the AI estimate.** When both exist and differ by more than 10% [Default], store the AI value with confidence `low`, keep the vPIC value in `provenance`, and flag the variant for manual review | vPIC can be confidently wrong: it gave 258 hp for the 2006 Cayman S, which makes 295. vPIC-first alone would store the wrong number with high confidence |
| D53 | **Amends D48's snapshot rule.** A challenge uses the latest `ok` commonness snapshot dated on or before its open date; if none exists, the earliest `ok` snapshot taken during the challenge. Solo challenges get their open date from a "New challenge" action. New cars' catalog rows are created automatically on paste, behind the Anthropic caps | New generations have no snapshot before the challenge opens; without the fallback they could never be scored. Automatic catalog writes cost about 2 cheap calls per new car, never repeated |
| D54 | **Extends D43 to engine configuration and aspiration: vPIC, then the same AI estimate call as horsepower and weight** (citations, confidence `low`); pure-electric cars get `none`; a blank vPIC `Turbo` means unknown, never "no". **A coolness tier is "unknown" when unknown spec facts could change it** (computed with unknowns as absent and as present); an unknown tier scores as a missing supporting value (D51) | vPIC left turbo blank for 11 of 14 sample cars. Treating blanks as "no" would rate a GT-R or Cayman S as Ordinary and hand it the best flipped Quiet score in Sleeper Agents, so a data gap would beat real data |
| D55 | **Extends D43 to drivetrain: vPIC `DriveType`, then the listing's drivetrain, then the AI estimate** (same call, confidence `low`). All variant-key fields (trim, body, drivetrain, displacement) are resolved before a variant is inserted | vPIC left drive type blank for the G8 GXP preflight. A blank drivetrain drops the `rwd` spec fact, and because drivetrain is in the variant key, a later paste of the same car could create a duplicate variant |

## v0.2b (Nov 16, 2026)

| # | Decision | Why |
|---|---|---|
| D56 | **Saved garages live in Supabase and have their own pages.** The working garage stays in `data/garages/garage.json` as a draft; "Save" writes the attempt to Supabase with an id and a page at `/garages/<id>`, listed on a History page. Each save keeps the cars as they were that day (with catalog ids) apart from the scores, and every score row carries its scoring version, so saved garages can be re-scored later without losing earlier scores. Car-level scores are stored as their own rows. Many saves per challenge is a testing mode; the real game keeps one blind submission per player (D16). Saved garages keep listing price, miles and color long-term as a narrow exception to D43 | Max needs to look back at attempts to tune the game; reusing the live card components keeps the pages consistent and cheap; Supabase is already wired in (D34) and the same tables become the base for multiplayer. A listing disappears once the car sells, so a saved garage must keep its own copy to stay reproducible |
| D57 | **Engine-aware AI estimates.** The AI estimate receives the EPA-matched engine and vPIC's engine. When vPIC's cylinders or displacement (tolerance 0.2 L) disagree with a confident EPA match, the EPA engine is used for identity and stored specs; the trim key stays vPIC's, and the AI's trim for that engine is a display label flagged check_me (vpic_engine_conflict). Corrections to existing variants are logged in an append-only variant_corrections table, and corrected values come from sources, never typed by hand | vPIC sometimes decodes the wrong engine (2008 G8 GT stored as a 4.6L Base); the AI was then asked about the wrong car |
| D58 | **Sleeper Agents budget raised from $35,000 to $45,000 before the challenge opens.** Edited in place in v1 (no players yet, `opens_at` still null). Saved submissions keep the budget recorded at save time. The $35k Tesla-blocking example no longer holds and was removed; the Tesla-first garage has to lose on scoring, not budget | Opens_at is still null and no players have submitted anything; cheaper to edit than bump the scoring version. The old budget was crowding out legitimate sleeper picks at the top of the hunter list |

## Spike 4 (Nov 17, 2026)

| # | Decision | Why |
|---|---|---|
| D59 | **Spike 4 approved: test a prebuilt catalog seeded from bulk EPA data, with the live vPIC/EPA/AI path as fallback.** Reopens D43's horsepower ruling only for a bulk join by engine signature (Spike 3 tested per-VIN matching). D43 stands unless Spike 4 meets its go criteria. | Ad hoc paste-time lookups produced repeated wrong cars (G8, Cayman, Raptor); the number of distinct US configurations is finite enough to build ahead |
| D60 | **Spike 4 go: the catalog is seeded ahead of time.** EPA's vehicle file is the backbone (identity, engine, transmission, drivetrain, mpg). Horsepower and curb weight come from one AI call per distinct engine, using EPA's engine as the hint; EPA Test Car List ratings are stored as a cross-check, never as the answer (they are certification filings, not advertised figures). Ambiguous hints get one call per candidate engine and a review flag. A curated list covers special trims and odd cases; the live vPIC/EPA/AI path is the fallback. 2000+ first. Supersedes D43's horsepower and curb weight chains for seeded cars. | Spike 4: AI per engine hit 95.8% hp within 2% on 2000+ truth cars and 8/8 on same-engine tunes; EPA rated hp hit 79%. See docs/research/spike-4-catalog-seed.md |

## Seed build (Nov 17, 2026)

| # | Decision | Why |
|---|---|---|
| D61 | **Model family is EPA's `baseModel`.** A vPIC-to-family lookup is built from data with evidence counts, never typed from memory. Families whose members span body or size classes (possible over-merges such as Camry/Camry Solara, Legacy/Outback, BMW "M") go on a review list. Family names are checked against how Marketcheck counts listings (D44, D45) before commonness uses them | `baseModel` already groups 4,586 raw EPA model names into 1,032 families for 2000+ and files Shelby, Bullitt and Mach 1 under Mustang. Hand-made lookups drift; a family Marketcheck can't count breaks rarity |
| D62 | **Generations come from one AI call per family** (existing `aiGen` rules: model's own chassis code, phase for facelifts only, US model years), returning every US generation for the family. Free checks flag gaps, overlaps, low confidence and disagreement with EPA engine-change breaks; nothing is auto-fixed. Hand fixes live in an append-only generation override table with a source per fix. **A model year that belongs to two generations and can't be settled by body or engine goes to review, with no default**; at paste time the VIN pattern can resolve many of these. Pilot on the truth families before the full run | EPA engine-change breaks caught 10 of 19 known generation starts while flagging 35 (engines carry over across generations); hand curation can't cover about 1,000 families; Wikidata is too thin. See `docs/research/generations-options.md` |
| D63 | **Amends D60's call grain. Engine calls are grouped by family + generation + engine fingerprint, with the generation code in the prompt, and return horsepower by model year.** Seed rows hold the base rating for that engine; the call also returns which trims use the engine and their ratings where they differ, which feeds the curated special-trims list. A pilot on known traps (Mustang GT rating change in S550, GTI, WRX, Mustang 5.0 and Camaro 6.2 trims, plus the Spike 4 truth cars) logs `response.usage` and re-prices the full run; per-year calls are used only where the pilot shows drift | One call per year + model + engine would be about 14,800 calls; grouping cuts that to a few thousand while the per-year answer still catches rating changes inside a generation. Grouping by generation stops a carried-over engine (GTI 2.0T, Mk6 vs Mk7) from getting one rating across two generations |
| D64 | **Family split rules (applies D61's over-merge review).** Split a family only when EPA files a different model name in it (500X, Taurus X, EQE SUV). Keep together: the same name across big generation changes (QX50, C-HR; generations handle it); powertrain suffixes (Electric, Hybrid, Plug-in, "h"); number-based names (RX 350, C300, 328i); body variants of a car (coupe, convertible, wagon; the Cross Country and similar raised wagons that keep the name). **M (BMW) and JCW (MINI) are defining trims inside their model's family, never families.** **Sloped-roof "coupe" SUVs (GLC Coupe, GLE Coupe, Cayenne Coupe) are their own families with body SUV**, matching BMW's X4/X6. Rows EPA files under two cars at once ("Cayenne / Cayenne Coupe", "Legacy/Outback" 2002-2004) go to review. Fleet-only rows (Ioniq 5 Robo taxi) are excluded per row. Max's decisions for the 37 must-decide families and the related families are in `data/seed/family_overmerge_decisions.csv`. Body overrides from the same review: Purosangue SUV; coupe SUVs SUV; Murano CrossCabriolet both convertible and SUV (the body model needs a second value or tag, for the Part 2 spec) | Name-based rules are objective; splitting on generation changes would be subjective and push the same question elsewhere. Keeps M and JCW countable at trim level (D45) without inventing families |
| D65 | **Under-merge rules (mirror of D64), from the review of families EPA splits.** Merge into one family when EPA files the same model under several names: body or version names (911 Carrera/Targa/Turbo/GT names, Ferrari GTB/Spider/Pista, McLaren Coupe/Spider, TT Coupe/Roadster), earlier or alternate names of the same car (MX-5 Miata, Continental Flying Spur, V70 XC, Lacrosse/Allure), capitalization (370z, LEAF, Granturismo, S-type) and updates sold as the same car (California T into California). **The M rule applies to every brand: performance sub-lines are trims of the base model, never families** (Audi S/RS/SQ, Cadillac -V, SRT, Jaguar R, Lexus F, Bentley Supersports, Mazdaspeed, Alpina, Mercedes-Maybach). Plug-in and electric versions stay with their model (Prius Prime, RAV4 Prime, F-150 Lightning, ActiveHybrid X6). Porsche 718 splits into Boxster and Cayman (982 continues each lineage); Carrera GT and 918 stay separate. Where vPIC only names a model differently (Mazda3 vs 3, EQE-Class Sedan vs EQE), the family keeps its name and records the vPIC name as an alias. **Excluded from the seed:** fleet and coachbuilt rows (hearses, armored cars, limos, taxis, postal vehicles) and tuner makes that carry the base maker's VIN (Roush, Saleen, Shelby 2008, Tecstar/Foose, STI S209); notable tuner cars become special-trim candidates under the base model. Combined EPA rows naming two cars (Lumina/Monte Carlo, Town and Country/Voyager, Sephia/Spectra, Elise/Exige) go to review. Decisions per family are in `data/seed/family_undermerge_decisions.csv` | EPA naming drift split single models (the 911 alone across about 30 families), which would give each fragment its own generation call and break lineage and rarity. Applying the M rule to every brand keeps the catalog consistent: an RS 5 is an A5 the way an M3 is a 3 Series |


## Repo (Dec 7, 2026)

| # | Decision | Why |
|---|---|---|
| D66 | **Supersedes D4 for now. A public copy of the repo is published for review** (job application), as a new GitHub repo named `dream-garage` built from a cleaned snapshot with one fresh commit; the private repo stays the working repo and its history is never made public. Scoring code and config are included. No open-source license: "all rights reserved, shared for review". Excluded from the public copy: real listing VINs and links, provider responses and anything derived from them in bulk (Marketcheck vocabulary files), raw outputs, personal contact details, and project-only docs. Test fixtures use made-up VINs, except NHTSA's public documentation example | No players yet, so a public scoring model gives nothing away today; it can move out of the public repo before launch. A fresh history avoids exposing everything ever committed. Privacy (D23) and provider terms (D43) still apply to anything public |

## Demo prep (Dec 7, 2026)

| # | Decision | Why |
|---|---|---|
| D67 | **Sleeper Agents budget raised from $45,000 to $65,000**, edited in place in v1 like D58 (no players, opens_at only set for solo testing). Saved garages keep the budget recorded at save time | The showcase garage (Passat W8 wagon, G8 GXP, CLS550) is a realistic sleeper set at today's prices and didn't fit $45k |
| D68 | **carimage.dev renders may appear in screenshots in the public README.** Max checked the terms of his current plan on Dec 7, 2026. Render bytes are still never stored in the repo (D42) | Partly settles D42's "reassess before anyone else sees the app" for screenshots only; a hosted public app still needs the license check |

---

## Parked (ideas not yet decided or scheduled)

- **D9 (unverifiable cars) reopened, decide before launch.** Options: fail closed (can't submit), keep D9 (score at the higher of page price and market value; needs a paid valuation call), or count-but-flag (excluded from rankings). Moot during development since every car is flagged (D30)
- **Spike 1, back burner until before launch:** fresh same-day sample of 30-40 cars (at least 10 private), captured manually for Facebook/Craigslist, run through Marketcheck history and active search within 24 hours
- **Auto.dev as a second VIN decoder (free `/vin/{vin}`, 1,000 calls/mo).** Returns trim/body/drivetrain, not HP or curb; could serve as a cross-check against vPIC when a VIN decode disagrees. Not needed for HP/weight (`/specs/{vin}` is $299/mo Growth plan); keep parked until we hit a vPIC mis-decode worth triangulating

- Auction mode details (end window, bust rules)
- Head-to-head voting format
- Daily (1 car) vs weekly (3-car garage) split, and streaks
- Capture channels beyond link paste: browser extension, screenshots, forwarded alert emails (DKIM), Discord bot
- Private-party handling: "unverified" tag vs requiring the same VIN on a verifiable site
- Prompt deck parameters and sample dailies
- **Rarity, two separate ideas for scoring:** real-world rarity (production numbers, survivors, condition for age, e.g. a 1990 Accord under 20k miles) and in-game rarity (how many players picked it; the uniqueness bonus)
- **Curated rarity for defining trims the provider can't count** (Challenge Stradale and similar); D48's generation-count fallback applies until then
- **0-60 as an AI-estimated attribute;** extends the D43 estimate chain, so it needs its own decision when a prompt uses it
