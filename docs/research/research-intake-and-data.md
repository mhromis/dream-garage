# Research: Intake, Data Sources, and Constraints

*Status: research findings, October 23, 2026. Not legal advice.*
*Feeds into: README, decision log, tech stack choice.*

---

## Summary

1. **You can verify most cars cheaply.** Dealer inventory, which is what CarGurus, Autotrader, and Cars.com mostly show, can be price-checked by VIN for about **$0.003 per lookup** (Visor). Free tiers from Auto.dev (1,000 calls/mo) and Marketcheck (500 calls/mo) cover testing and private-party gaps.
2. **Specs, recalls, safety, and fuel economy are free** from NHTSA and EPA, including bulk downloads you can host yourself.
3. **No consumer listing site offers a usable API**, except eBay, and eBay's terms conflict with a mixed-source game.
4. **The real constraint is licensing, not technology.** None of the paid providers clearly allows showing their data on a public leaderboard or storing it long term. That needs written answers before launch.
5. **Never rehost listing photos.** Facts (price, mileage, VIN) are not copyrightable. Photos are, and there's direct case law against a car-listing site (Trader v. CarGurus).
6. **Private sellers (Facebook, Craigslist) are the weak spot.** They're often unverifiable and legally risky to fetch. Treat them as "unverified" or require the same VIN on a verifiable site.

**Bottom line:** the game is buildable on a hobby budget, about $10 to $100 a month in data at early scale. The blocking question is whether providers will let you display verified prices publicly.

---

## Recommended intake architecture

**1. Capture (identity only).** The player pastes a link. A per-site URL parser extracts what it can.
- **VIN in the URL:** TrueCar (`/listing/{VIN}/`).
- **Item ID:** eBay (`/itm/{id}`), then the official API.
- **Single server fetch** of the submitted URL: dealer sites (JSON-LD), and Autotrader/Cars.com where it isn't blocked.
- **Browser extension, on the player's click:** CarGurus, Facebook, and any site that blocks server fetches. The extension sends the **VIN and listing URL only**.

**2. Verify (price of record).** The VIN is looked up with a provider the player can't touch.
- **Primary:** Visor, for dealer listings (price, miles, dealer, listing URL, active/sold status).
- **Fallback:** Auto.dev or Marketcheck, which have private-party coverage and first/last-seen dates.
- **No match:** mark the car "unverified" and score it at the higher of the claimed price and market value.

**3. Enrich (free).** NHTSA vPIC VIN decode (self-hosted database), recalls and complaints (flat files), NCAP safety ratings (CSV), EPA fuel economy (CSV).

**4. Display.** Facts only, a masked VIN, the seller shown as "Dealer: name" or "Private seller," city/state location, a plain-text "via Autotrader" link out, and no copied photos.

**5. Store.** A minimal snapshot: listing URL, VIN, verified price, a timestamp, and your own derived score. Get provider sign-off first.

---

## Data providers (verified October 23, 2026)

| Provider | What you get by VIN | Free | Paid entry | Per call | Public display / storage |
|---|---|---|---|---|---|
| **Visor** | Active/sold status, price, price with fees, miles, dealer, listing URL, sold date | $1 starter credit (about 330 lookups) | Prepaid credit | $0.003 detail; $0.008 with price history; failed lookups free | **No terms found.** Ask in writing. Dealer inventory only; public beta |
| **Auto.dev** | Current or last listing for a VIN, with a removed date | 1,000 calls/mo (VIN decode, listings, photos) | $299/mo (Growth) | $0.0015 listings | "Internal business purposes" only; no redistribution. Ask |
| **Marketcheck** | Listing history by VIN: price, miles, seller, seller type (dealer/private/auction), source, first/last seen | 500 calls/mo, **100-mile radius limit** | $299/mo + data fees | $0.006 history; $0.002 listing; $0.01 private party; $0.07 valuation | Display "within your application" allowed; may not "cache, store, index, or otherwise persist substantial portions." Commercial use may need an enterprise deal |
| **VinAudit** | Market value; listings (enterprise) | 100-query trial | $100/mo + $0.10/query | $0.10 | Bans publishing to third parties. **Out** |
| **eBay Browse API** | Price, seller, end date, availability by item ID | 5,000 calls/day | Free | Free | Needs partner (EPN) approval. Bans mixing eBay with non-eBay listings and using data to "model prices." **Probably out** |
| **Old Cars Data** | Collector auction results (BaT, Cars & Bids, 19 sources) | 10 calls/mo | $49/mo | about $0.05 | Commercial use allowed on paid plans; public display unconfirmed. For auction mode later |
| **NHTSA / EPA** | Specs, recalls, complaints, safety ratings, fuel economy | Free, no key, bulk downloads | n/a | n/a | US government data; free to use |

**Not viable for a hobby:** KBB, Black Book, and J.D. Power/NADA are enterprise sales only. Edmunds shut down its public API. Hagerty has no API. Classic.com has no API and moved sold prices behind a paywall in July 2026.

---

## Intake by site

| Tier | Sites | How | Notes |
|---|---|---|---|
| **Easy** | eBay Motors, TrueCar, franchise dealer sites | API, VIN in URL, or one server fetch of JSON-LD | eBay usable technically, but its terms likely exclude it |
| **Medium** | Autotrader, Cars.com, CarMax, Carvana, OfferUp, Hemmings | Listing ID from URL; VIN from server fetch or extension; price from provider | Restrictive terms; Akamai on Autotrader and Cars.com. Autotrader test: price in plain fetch, VIN only after rendering |
| **Hard** | CarGurus | Extension captures VIN; provider supplies price | Returned 403 to an automated browser in our test |
| **Unverifiable** | Facebook Marketplace, Craigslist | Extension or paste for VIN only; "unverified" unless the VIN appears on a verifiable site | Login wall (Facebook); Craigslist sues ($3,000/day terms; $31M Instamotor judgment). Never server-fetch either |
| **Later (auction mode)** | Bring a Trailer, Cars & Bids | Old Cars Data | No official APIs; Cars & Bids masks VINs |

**Other capture ideas tested on paper:**
- **Share sheet:** works on Android as a web app; iOS needs a native app. It only delivers a URL.
- **Forwarded alert emails:** signed (DKIM) emails can't be faked, so this is promising, but it's unconfirmed whether alerts include VIN or price. Worth testing.
- **Link previews (Open Graph):** easy to read, but rarely include a VIN. A supporting signal only.

---

## Legal guardrails

| Topic | Rule for this game |
|---|---|
| **Fetching pages** | One user-submitted URL at a time, logged out, at human rates. No crawling, proxy rotation, CAPTCHA solving, or bot-wall workarounds (DMCA §1201 risk). Stop immediately if any site sends a cease-and-desist |
| **Photos** | Don't rehost. Use a linked small thumbnail at most, or your own generic art. Register a DMCA agent (about $6) and publish a takedown page |
| **Browser extension** | Runs only on click, limited to listing pages, sends listing fields only (never cookies or account data). Clear disclosure and a single stated purpose, per the Chrome Web Store's 2026 rules |
| **Provider data** | Show derived scores and verified/unverified flags. Get written permission before showing raw provider prices publicly or keeping them long term |
| **Privacy** | Mask VINs publicly. Never show private sellers' names, phones, or exact addresses. Coarse location only. Provide a removal path |
| **Prizes** | Free entry only. No paid entry with prize pools (California treats daily fantasy as illegal gambling). Lawyer review before any prize |
| **Trademarks** | Plain-text names ("via CarGurus," "Porsche") are fine. No marketplace or carmaker logos; add a "not affiliated" disclaimer |

---

## Cost model (data only)

Assumptions: 1 daily car per active player plus a 3-car weekly garage, about 43 lookups per player per month, plus one status recheck per car at the deadline, so about 86 calls per player per month at $0.003 (Visor).

| Active players | Calls/month | Data cost/month |
|---|---|---|
| 25 (friends test) | about 2,150 | about $6, or free on Auto.dev's tier |
| 100 | about 8,600 | about $26 |
| 1,000 | about 86,000 | about $260 |

Specs and recall data are free at any scale. Marketcheck's and Auto.dev's $299/mo plans are only worth it if private-party coverage or licensing forces it.

---

## Open questions (need answers before building)

1. **Display and storage rights:** Will Visor, Auto.dev, and Marketcheck permit a public leaderboard showing verified price, and storing a per-submission snapshot? This is the blocking question; email all three.
2. **Coverage:** Of about 20 real enthusiast-car listings across sites and seller types, how many return a verified price from Visor or Auto.dev? Run on free credits.
3. **Marketcheck's 100-mile radius limit:** does it apply to the history-by-VIN endpoint, or only to search?
4. **Alert emails:** do CarGurus and Autotrader saved-search emails include VIN or price?
5. **Extension capture on CarGurus:** can a click-to-submit extension read the VIN in a real browser session?

---

## Sources

**Providers**
- [Visor: Quickstart and pricing](https://api.visor.vin/docs/quickstart.md)
- [Visor: Look up a VIN](https://api.visor.vin/docs/api-reference/inventory/look-up-a-vin.md)
- [Marketcheck: Pricing](https://www.marketcheck.com/pricing.md)
- [Marketcheck: Terms of service](https://www.marketcheck.com/terms-of-service)
- [Marketcheck: History by VIN](https://docs.marketcheck.com/docs/api/cars/vehicle-history)
- [Auto.dev: Pricing](https://www.auto.dev/pricing)
- [Auto.dev: Terms](https://auto.dev/terms)
- [VinAudit: Terms](https://data.vinaudit.com/terms)
- [eBay: API license](https://developer.ebay.com/products/license)
- [eBay: Buy API requirements](https://www.developer.ebay.com/api-docs/buy/buy-requirements.html)
- [Old Cars Data](https://oldcarsdata.com)
- [Edmunds: Developer API discontinued](https://help.edmunds.com/hc/en-us/articles/4414038118679-Edmunds-Developer-API)
- [Classic.com: July 2026 changes](https://insights.classic.com/whats-changing-july2026/)
- [NHTSA vPIC](https://vpic.nhtsa.dot.gov/api/)
- [NHTSA datasets and APIs](https://www.nhtsa.gov/node/102181)
- [fueleconomy.gov web services](https://fueleconomy.gov/feg/ws)

**Sites**
- [Craigslist: Terms of use](https://www.craigslist.org/about/terms.of.use/en)
- [Craigslist v. Instamotor settlement](https://newmedialaw.proskauer.com/2017/08/24/ending-data-scraping-dispute-craigslist-reaches-31m-settlement-with-instamotor/)
- [eBay Motors VIN requirement](https://edp.ebay.com/api-docs/user-guides/static/trading-user-guide/ebay-motors-vin.html)
- [CarMax: Terms](https://www.carmax.com/terms)
- [Cox Automotive visitor agreement](https://www.coxautoinc.com/visitor-agreement/)
- [Autotrader scraping overview](https://scrape.do/blog/autotrader-scraping/)
- [Web Share Target support](https://caniuse.com/mdn-manifests_webapp_share_target)
- [Keepa extension data practices](https://palant.info/2021/08/02/data-exfiltration-in-keepa-price-tracker/)

**Legal**
- [Van Buren v. US](https://www.supremecourt.gov/opinions/20pdf/19-783_k53l.pdf)
- [hiQ v. LinkedIn wrap-up](https://www.zwillgen.com/alternative-data/hiq-v-linkedin-wrapped-up-web-scraping-lessons-learned/)
- [Meta v. Bright Data](https://www.fbm.com/post/102kqw7/)
- [X Corp v. Bright Data](https://blog.ericgoldman.org/?p=27226)
- [Trader v. CarGurus](https://www.mccarthy.ca/en/insights/blogs/techlex/information-location-tool-and-fair-dealing-copyright-defenses-rejected-trader-v-cargurus)
- [Feist v. Rural](https://supreme.justia.com/cases/federal/us/499/340/)
- [Perfect 10 v. Amazon](https://law.justia.com/cases/federal/appellate-courts/F3/508/1146/558916/)
- [Chrome Web Store 2026 policy update](https://developer.chrome.com/blog/cws-policy-updates-2026)
- [Amazon v. Perplexity, Ninth Circuit](https://www.retail-insight-network.com/news/us-court-overturns-amazon-injunction-perplexity/)
- [CCPA and VINs](https://dataprivacy.foxrothschild.com/2020/06/articles/california-consumer-privacy-act/ccpa-regulations-vin-i-vidi-vici/)
- [California AG on daily fantasy sports](https://www.gamblinginsider.com/news/30140/california-attorney-general-issues-opinion-declaring-daily-fantasy-sports-illegal-under-state-law)
- [Toyota v. Tabari](https://law.justia.com/cases/federal/appellate-courts/ca9/07-55344/07-55344-2011-02-25.html)
