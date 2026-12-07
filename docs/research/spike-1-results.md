# Spike 1 Results

Spec: `docs/specs/spike-1-link-intake.md`. Sample: 18 links captured 2026-11-02 at `data/samples/link-intake-sample.csv`. Code: `web/src/lib/intake/`, test runner at `web/scripts/intake-test.ts`. All runs completed 2026-11-02 to 2026-11-03 from a home residential connection with an honest User-Agent `DreamGarage/0.1 (personal project)`. No raw pages or VIN data appear here; raw bodies stay local in `outputs/link-intake/` (gitignored).

## Headline

Link-to-VIN works today on **Autotrader, TrueCar, and enthusiast dealer sites that embed JSON-LD**. CarMax works intermittently and starts blocking after repeated requests from one IP. CarGurus, Cars.com, Carvana, eBay Motors, and sophisticated dealer platforms are hard-blocked by DataDome, Cloudflare, Akamai, or equivalent, and a headless Chromium render does not change that without stealth plugins (which both the spec and D11 forbid).

For v0.1, day-one supported sites are **Autotrader, TrueCar, and dealer sites with JSON-LD**, with CarMax best-effort. Blocked sites are addressed by D39 (one smart input, link or VIN, VIN is the key; see `docs/decisions.md`), which is already decided.

## Site matrix

| Site | Result | Method that worked | Notes |
|---|---|---|---|
| Autotrader | Works | M2 plain fetch (JSON-LD + Open Graph) | 3/3 on sample. Spike 0's research noted an encrypted VIN on plain fetch; today's listings exposed the real VIN in JSON-LD. Full price and mileage recovered. |
| TrueCar | Works | M1 URL + M2 scalars | 2/2. VIN sits in the URL path and validates on check digit; price, miles, color, title come from the page. |
| Enthusiast dealer with JSON-LD (Mercedes-Benz) | Works | M2 plain fetch (JSON-LD) | 1/1. VIN, price, miles, color, title all recovered. |
| CarMax | Intermittent | M2 labeled-key sweep | First two fetches on 11-02 returned 200 and the VIN and title (listing is embedded as inline JSON, not JSON-LD / `__NEXT_DATA__`). Later same-day fetches returned a 538-byte Akamai "Access Denied" (`errors.edgesuite.net`). Appears to tier up after a few requests from one IP. |
| Dealer with VIN in URL, body gated (Lexus) | VIN only, body blocked | M1 URL (body 403, ~237 KB decoy) | VIN recovered from URL path; body is a 403 with a generic "Dealer Website" title. Not clear whether this is their own anti-bot or a platform-level block. |
| Dealer with no VIN in URL, full block (Ferrari) | Blocked | - | 403 only. |
| CarGurus | Blocked | - | DataDome challenge page served (`captcha-delivery.com` and typical DataDome payload). 3/3. |
| Cars.com | Blocked | - | Cloudflare "Just a moment..." challenge page. 2/2. |
| Carvana | Blocked (plain fetch) | - | Cloudflare challenge on plain fetch. 2/2. Rendered fetch (M3) returned the real 200 page but without any labeled VIN in the DOM; see "M3 findings". |
| eBay Motors | Blocked | - | 403 "SORRY ... Something went wrong on our end" error page, no challenge markers. 2/2. |
| Facebook Marketplace | Policy-blocked | - | Spec and D11 refuse to fetch. URL-shape test only. Not in this sample. |
| Craigslist | Policy-blocked | - | Spec and D11 refuse to fetch. URL-shape test only. Not in this sample. |

Totals across 18 sampled links:

| Outcome | Count |
|---|---:|
| Clean parse (VIN + price + miles via M2) | 4 (Autotrader 3, MBZ dealer 1) |
| VIN from URL plus price and miles from page | 2 (TrueCar 2) |
| VIN from URL only, body blocked | 1 (Lexus dealer 1) |
| First run succeeded, later runs blocked | 2 (CarMax 2) |
| Hard-blocked, no VIN | 9 (CarGurus 3, Cars.com 2, Carvana 2, eBay 2, Ferrari 1) |
| Total | 18 |

## Accuracy vs ground truth

On the 7 rows that returned a VIN against Max's hand-entered ground-truth columns:

| Field | Agreement | Notes |
|---|---|---|
| VIN | 7/7 | Perfect agreement. The two reported "VIN mismatches" in the raw results CSV are both paste-cuts in the ground-truth column (16-char VIN in `vin_seen` vs the correct 17-char VIN extracted from the page). |
| Price | 6/6 | Perfect agreement on the 6 rows with a `price_seen` value. Row 14's reported "mismatch" is a swap of `price_seen` and `miles_seen` in the ground-truth CSV. |
| Mileage | 6/6 | Perfect agreement on the 6 rows with a `miles_seen` value. Same row 14 swap as price. |

So the extractor made zero errors on the rows it reported. Three CSV data-entry issues account for the apparent "mismatches":

- Row 13 TrueCar: `vin_seen` cut to 16 chars.
- Row 14 TrueCar: `price_seen` and `miles_seen` swapped.
- Row 17 MBZ dealer: `vin_seen` cut to 16 chars.

## Fetching behavior on a home connection

- **Honest UA was used.** `DreamGarage/0.1 (personal project)`. No browser spoofing, no stealth plugins. One request per link per method. ~2 s pause between requests to the same host.
- **CarMax tiered up after a few requests.** First run: CarMax 200 with full JSON. Second run same day: still 200. Third run same day: Akamai `Access Denied` 538-byte decoy from `errors.edgesuite.net`. This is probably tier-based reputation, not a permanent block.
- **Residential IP vs server IP.** These fetches came from Max's home connection. Autotrader and most dealer sites treat a residential ASN and an honest UA relatively leniently. A server IP (datacenter ASN) running the same code will almost certainly see more challenges and more outright blocks, including on sites that worked here. The intake test needs to be repeated from any production host before trusting its numbers.

## M3 findings (no commit)

A one-shot Playwright Chromium render was tried against 1 CarGurus, 1 Cars.com, 1 Carvana URL, same honest UA, no stealth, no retries, 3 s wait after `domcontentloaded`.

- **CarGurus:** 403, DataDome challenge (`captcha-delivery.com`). No VIN. Rendering did not get past the gate.
- **Cars.com:** 403, Cloudflare "Just a moment..." interstitial with a Ray ID. No VIN. Rendering did not get past the gate within the 3 s wait.
- **Carvana:** 200, real listing page rendered (512 KB, title "2022 Kia Stinger | Carvana"). But **no labeled VIN anywhere in the rendered DOM**, not in JSON-LD, not in a `"vin":` key. Carvana appears to expose VIN only after a user interaction that calls a separate API. Not pursued; addressed by D39's VIN fallback instead.

**Net:** M3 reclaims zero VINs on this sample. Shelving M3 as not useful under the "no bot-wall workarounds" rule.

## Phone share links

Untested in this spike. Max was at a desktop when the sample was captured; no Autotrader / CarGurus / Cars.com phone-share URLs collected. **Will be tested in v0.1.** The redirect-resolver (M0) is already in place and tested offline, so when phone share URLs come in they should resolve to the same desktop listing URLs tested here.

## Day-one supported sites for v0.1

Accept and auto-extract:

1. **Autotrader** (desktop URL).
2. **TrueCar** (desktop URL; VIN also recoverable from the URL alone).
3. **Dealer sites that embed JSON-LD or an inline labeled listing object.** Will require a per-site check at submission time; the extractor is generic but dealer-platform variance is wide.

Accept but warn / retry:

4. **CarMax.** Best-effort; will tier-block after a few requests. On a server, assume it will be blocked more often than not.

Link not auto-read; accepted via the D39 VIN fallback (link + VIN):

- CarGurus, Cars.com, Carvana (plain fetch blocked; rendering blocked for CarGurus and Cars.com; Carvana renders but exposes no VIN).
- eBay Motors (blocked).
- Facebook Marketplace, Craigslist (policy: never fetched).

For all of these the user pastes the link and the VIN; the link is stored for reference only and does not supply page scalars. Phone share links from the three app-share surfaces (Autotrader / CarGurus / Cars.com apps) will be tested in v0.1; for the two surfaces whose desktop URL works (Autotrader) we expect the redirect resolver to land on a readable URL, and for the surface whose desktop URL is blocked (CarGurus) the user falls through to the VIN fallback like any other blocked link.

## Decision for blocked sites: D39

Recorded as D39 in `docs/decisions.md`: **one smart input, link or VIN. VIN is the key.** The v0.1 intake field accepts either a listing URL or a 17-character VIN. If the user pastes a URL from a site we can reach, we extract the VIN automatically and the same page supplies price, color, and mileage when the extractor can read them (Autotrader, TrueCar, dealer sites with JSON-LD, CarMax when it serves us). If the site is blocked (CarGurus, Cars.com, Carvana, eBay, Facebook, Craigslist, or any dealer site that bot-blocks us), we ask the user to paste the VIN from the listing; the link they pasted is stored for reference only in that case, and the VIN alone goes to verification. Either way, the VIN is the key we verify against with Marketcheck.

This closes the open question posed by the blocked-site rate above. No scraping workarounds are needed.

## Code shape that carries forward

The intake library at `web/src/lib/intake/` is not throwaway. It lands in v0.1 as-is:

- `vin.ts`: ISO-3779 check-digit validator, URL/text VIN scanner.
- `fetch.ts`: single manual-redirect fetch (max 5 hops), FB/CL short-circuit on input and redirect targets, challenge-marker-based block classifier, honest UA.
- `extract.ts`: URL M1, JSON-LD M2 (including `@type` arrays, string prices, `QuantitativeValue` mileage, main-entity preference), `__NEXT_DATA__`, Open Graph, labeled-key sweep across the whole HTML. Free-text VIN scanning is intentionally absent after it was caught false-positive-ing on DataDome and Cloudflare challenge bodies.
- `index.ts`: `runLink(url, { dryRun })` orchestration, 403/429 skip extraction entirely.
- `scripts/intake-test.ts`: sample runner with per-host 2 s spacing, repo-root `outputs/link-intake/` writer.

35 Vitest tests pass, all offline: VIN validation, URL scan, JSON-LD / `__NEXT_DATA__` / Open Graph / labeled-key parsing, redirect counting, FB/CL short-circuit, block classification, challenge-page regression (real DataDome body + real Cloudflare "Just a moment"), free-text-VIN-only regression (ignored), CarMax inline-JSON recovery.

VIN candidate flagging is implemented end to end. The extractor returns every distinct VIN it found across sources (URL, JSON-LD, `__NEXT_DATA__`, Open Graph, labeled-key sweep) and marks `vin_ambiguous` when more than one candidate passes the check digit. Both fields appear in each row of `outputs/link-intake/results.csv` as `vin_candidates` and `vin_ambiguous`. On this 18-link sample none of the clean parses flagged as ambiguous.

## Pre-launch follow-ups

- **Server-IP rerun.** Repeat the intake sample from the production host (not Max's home connection) before v0.1 goes beyond localhost. Expect more challenges and more outright blocks; the day-one supported list may shrink.
- **Phone share links.** Collected and tested as part of v0.1 (D39 covers the fallback either way).
- **Marketcheck fresh-sample retest.** Parked. Spike 0's recommendation to re-run verification on a same-day captured sample stands; owner-decide when to pick this up.
