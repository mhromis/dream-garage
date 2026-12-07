# Spike 0 Results

Spec: `docs/specs/spike-0-provider-coverage.md`. Sample: 20 cars seen 2026-10-25 at `data/samples/coverage-sample-2026-10-25.csv`. Code: `spikes/provider_coverage/`. All runs completed 2026-10-29 against live provider APIs. No raw provider records appear here; those stay in local `outputs/` (gitignored).

## Headline

Marketcheck is the right primary verification source. Visor adds a small amount of independent confirmation. Auto.dev's listing data lags by months on this sample and should not be used for price verification.

| Provider | Called | Found | Verified (strict) | Private-party found | Cost | Freshness of latest listing |
|---|---:|---:|---:|---:|---:|---|
| NHTSA vPIC (decode) | 1 batch | 20/20 clean | n/a | n/a | $0.00 | n/a |
| NHTSA recalls | 20 base + 6 fallbacks | 16/20 unique model-years have recalls | n/a | n/a | $0.00 | n/a |
| Auto.dev | 20 | 16/20 | **0/20** | 1/5 | $0.00 (free tier) | all `removedAt` dates predate Oct 25 by 262-489 days |
| Marketcheck | 20 | 20/20 | **8/20** | 5/5 | $0.00 (free tier) | 12 within 30d of Oct 25, 1 in 30-90d, 7 older |
| Visor | 20 | 7/20 | **5/20** | 0/5 | **$0.021** (7 paid, 13 free 404s) | 6 of 7 last-checked today |

"Verified (strict)" means Marketcheck/Visor returned the car with `last_seen` within 7 days of Oct 25 AND price within 5% of the sample price. "Found" alone is not verification.

All 5 verified Visor hits are a subset of Marketcheck's 8. Visor on its own would verify 25% of the sample; Marketcheck 40%; the union is still 40% because of the subset relation. On the 7 cars Visor returned, 6 were last checked today, so Visor's data is the freshest when it has data at all; it just has data much less often than Marketcheck.

Secret handling: every provider run finished with the automated secret scan reporting zero matches of each key value anywhere under `outputs/`. The one key handled as a URL query parameter (Marketcheck) never appears in logs because the client never prints `resp.url`.

## Sample caveat: these verification rates are a floor, not a ceiling

The sample was built across several days of searching, and five VINs - 1 carpro.com, 3 cars.netlook.com, 1 hendrickcars.com - look like aggregator or dealer-site snapshots that were already stale by the time Max captured them on 2026-10-25:

| VIN | sample source | sample seller | Auto.dev removedAt | days before Oct 25 |
|---|---|---|---|---:|
| ***004520 | carpro.com | BMW of Grapevine | 2026-01-31 | 266 |
| ***003721 | cars.netlook.com | Courtesy Toyota of Brandon | 2026-02-04 | 262 |
| ***131788 | cars.netlook.com | Friendly Ford | 2025-10-24 | 365 |
| ***868769 | cars.netlook.com | Courtesy Hyundai | 2025-06-22 | 489 |
| ***077054 | hendrickcars.com | BMW of Southpoint | 2025-10-20 | 369 |

Each of these is also a Marketcheck "last_seen >90 days" row and a Visor 404 (or sold). It is extremely likely these cars were off the market months before Oct 25, and the aggregator mirror the sample scraped from had simply not been pruned. On a fresh same-day sample from the primary dealer and marketplace pages, verification rates would be noticeably higher. A real Spike 1 sample must be captured and verified within the same 24 hours.

A seller-identity caveat on the Marketcheck private-party successes: for 3 of the 5 private VINs the matched Marketcheck seller is "Big River RV & Flanders Auto Wholesale", repeated across a $11k Miata, a $70k M2, and a $14.5k Miata. This is almost certainly a wholesale/broker ingestion channel, not the actual private party. Price and existence are legitimately verified for those rows; seller identity is not.

## NHTSA findings

- **vPIC decode is 100% on this sample.** All 20 VINs returned `ErrorCode=0` in a single batch call (`DecodeVinValuesBatch`, 1.4s latency, 20 VINs). vPIC uses UPPERCASE make names and sometimes strips sub-model qualifiers from the model (Lexus "IS 250" becomes model "IS" + trim "250"; Mazda "MX-5 Miata" becomes model "MX-5"), which has downstream consequences for recall lookup.
- **`recallsByVehicle` returns HTTP 400 with body `{"Count":0,...}` when a known model has no recalls.** The HTTP status is misleading; the body is the ground truth. Our client ignores the 400 and parses the body. All downstream code uses `body_count`, not `http_status`, to decide outcome.
- **The model-list endpoint and the recalls endpoint use different vocabularies.** 2002 Mazda recalls are filed under `MIATA`; the model-list for 2002 Mazda has `MIATA MX-5` and no bare `MIATA`. Our client now paginates the model list and the runner tries a prioritized set of alternate names on any zero-count query: NHTSA list entries first, then tokens from the sample's user-visible model name and the decoded trim, capped at five attempts, stopping at the first hit.
- **Final recall picture on the sample's 20 unique model-years:**
  - 14 returned recalls on the first decoded-name query.
  - 2 flipped to a positive hit via fallback: 2002 Mazda Miata (2 recalls under `MIATA`) and 1997 Mazda Miata (1 under `MIATA`). The 2002 case was independently confirmed by looking up campaign `03V206000`, which lists 2002 `MAZDA / MIATA` as one of its six affected models.
  - 3 are confirmed zero because the decoded name is itself a valid 2026-10 entry in NHTSA's model list for that year and make: 2001 Honda S2000, 2010 Chevrolet Corvette, 2015 Lexus IS.
  - 1 is confirmed zero after a fallback probe exhausted its candidates: 2004 Land Rover Discovery (tried `DISCOVERY SERIES II`, 0).
- **NHTSA recall data has structural limits.** The dataset is NHTSA safety recalls only, not emissions actions and not manufacturer service bulletins (TSBs). The VIN-recall and recallsByVehicle lookups are documented to cover approximately the last 15 model years and to return only unrepaired recalls for a specific VIN; the by-vehicle endpoint we use here returns all open recall campaigns for a model/year, not VIN-specific repair status.
- **Proposed small change for completeness (not shipped in this spike):** on zero counts, try every candidate up to the cap and union the resulting campaign numbers rather than stopping at the first hit, so a split-vocabulary case where a model-year has some recalls under "MIATA" and other recalls under "MIATA MX-5" would not under-report. For this 20-car sample the current try-until-first-hit approach gives the right answer, so leaving it until Spike 1 unless the fresh sample shows a counter-example.

## Price agreement details

### Auto.dev vs sample, 11 cars Auto.dev marked `active`

- Exact: 8
- Within 2%: 1 (2001 Honda S2000, +1.6%)
- Within 5%: 0
- Off (>5%): 2 (2018 Jeep Wrangler -9.5%, 1997 Mazda Miata -10.4%)

But "active" is misleading on this provider: the 11 rows have `last_seen` on their original `createdAt`, which for a quarter of the sample is a year or more before Oct 25. Auto.dev is reporting its last stored snapshot, not current state.

### Marketcheck vs sample, 20 found rows

- Exact: 9
- Within 2%: 0
- Within 5%: 2
- Off (>5%): 7 (all lower than sample; range -5.7% to -40.0%)

Every off case is Marketcheck's historical latest-record price being lower than the sample's price. On three of these the underlying listing is years old (2003 BMW M3 last_seen 1874 days before Oct 25, etc.).

### Visor vs sample, 7 found rows

- Exact: 5
- Within 2%: 0
- Within 5%: 0
- Off (>5%): 2 (2018 Jeep Wrangler -9.5%, 2010 Corvette which Visor marks `sold` at $12,000 against a sample live price of $44,500)

Visor is the strictest signal: when it says `status=active` with a current `last_checked_at`, the price agreement is dead-on in 5 of 6 cases, with one outlier that is itself the same -9.5% Jeep Wrangler case Auto.dev flagged.

## "Loose" listing match (Marketcheck only)

The 20/20 Marketcheck-contains-the-sample-listing figure quoted during the spike was a loose membership check: any history record whose seller name overlaps the sample's seller OR whose price equals the sample's within $100. Split:

- Seller name AND price match: 12
- Seller name only: 4
- Price only: 4 (price-only is weak; a $47,000 record is not necessarily the same $47,000 listing)
- Neither: 0

Price-only matches should not be treated as "same listing". The strict verified count (8/20) remains the headline.

## Cost summary

- NHTSA (vPIC and recalls): free, no key, no cap concern. Spike total: ~45 calls.
- Auto.dev: free tier, 1,000/mo. Spike total: 20. Budget: ample.
- Marketcheck: free tier, 500/mo. Spike total: 20. Budget: ample.
- Visor: $0.003/paid call, 404 free. Spike total: 20 calls (13 free, 7 paid) = $0.021 total. Well under the spike's $100 total cap and the "20 calls per paid provider per run" rule.

## Recommendations for the intake and verification design

1. **Primary verification source: Marketcheck**, free tier for prototype. It returns coverage across dealer, private, and other seller types equally well (12/12, 5/5, 3/3 on this sample) and has 8/20 freshly-checked price matches without any sample-side priming. Its weak point is that private-party listings often get mapped through a wholesale/broker seller name; design the UI not to display seller identity verbatim from Marketcheck.
2. **Secondary: Visor, optional.** When Visor returns data, it is current and price-accurate. When it doesn't, it 404s for free, which is a feature rather than a bug for us. Keep it as a tie-breaker on dealer listings, not a replacement for Marketcheck.
3. **Auto.dev: not used for price verification at submission time.** Its "latest stored listing" is stored at month-to-year granularity and does not reflect current state. It may still be useful for the garage-building step as a VIN-indexed catalog of historical listings a player can draw from, but that is a Spike 1+ question, not a verification question.
4. **Verify at submission time, not at build time.** The gap between a player seeing a listing and submitting it to Dream Garage can be hours. The verification call must happen on submit against the then-current Marketcheck record. Design the submit path to accept a VIN and claimed price, call Marketcheck once, and gate acceptance on freshness and price agreement.
5. **For integrity signals:**
   - Price agreement band: exact or within 2% is clear ✓; 2-5% is ⚠ price-drifted; >5% is ✗.
   - Freshness band: last_seen within 7d ✓; 7-30d ⚠; >30d ✗.
   - Fail-closed on `>90d` or on no Marketcheck record at all; such a car is unverifiable and should not count toward a scored garage.

## Spike 1 scope

- A fresh same-day sample of 30-40 cars captured and verified **within a 24-hour window**, pulled from primary pages: cars.com, autotrader.com, cargurus.com dealer pages, carmax.com, carvana.com, Facebook Marketplace, Craigslist, and primary dealer sites. Avoid aggregator-mirror hosts (netlook, carpro, hendrickcars dealer-group aggregates).
- Mix of seller types explicitly stratified: at least 10 private-party listings and 10 enthusiast dealers.
- Re-run Marketcheck `/v2/history/car/{vin}` AND test Marketcheck's active search (`/v2/search/car/active?vins=...`) which may return current listings rather than history. Compare agreement on the fresh sample.
- Report the same strict verified rate on the fresh sample. If strict verification climbs materially above 40%, Marketcheck is a go for the prototype; if it stays near 40%, add a soft-match path (verification by VIN + seller + nearest price) or add a second verification source.
- Keep Visor as the paid-sanity-check only on dealer listings. Do not pay to call it on private-party VINs where its hit rate is zero on this sample.
