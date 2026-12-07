# Spike 1: Link to VIN

**Status:** ready to plan. Not started.

**Goal.** Answer: **when a player pastes a listing link (including a share link from a phone app), can we get the car's VIN for free, and how, site by site?**

Spike 0 proved we can enrich and price-check a car once we have its VIN. This spike proves (or disproves) the step before that. Its results decide which sites v0.1 accepts on day one.

**Unlike Spike 0, this code is not throwaway.** It's written in TypeScript inside the real app (`web/src/lib/intake/`) so v0.1 uses it directly. The experiment is throwaway; the library isn't.

---

## Background

- **Intake is link-only** (D37). No browser extension. A phone share link is just a URL, sometimes a short link that redirects.
- **What we already know** (`docs/research/research-intake-and-data.md`, Spike 0):
  - CarGurus returned 403 to an automated browser, but a plain fetch of its *search results* pages showed VINs.
  - Autotrader: a plain fetch gave price and specs but an encrypted VIN; a fully rendered page showed the VIN.
  - TrueCar puts the VIN in the URL. Many dealer sites embed full details (JSON-LD).
  - eBay requires VINs on listings but its API needs partner approval.
- **Never fetch Facebook Marketplace or Craigslist from code** (D11). Those sites are tested on URL shape only.

---

## Part A: Scaffold the app

1. Create the Next.js app in `web/`: TypeScript, Tailwind, App Router, `src/` directory, npm. Use the official create command; accept defaults otherwise.
2. Add Vitest for tests.
3. Update `.claude/settings.json` deny rules to also cover `./web/.env.local` (Read, Edit, and the `cat`/`type`/`Get-Content` Bash patterns). **Max restarts Claude Code** after this and confirms it can't read the file.
4. Confirm `.gitignore` covers `web/.env.local`, `web/node_modules`, `web/.next`, `data/garages/`, and `data/car-art/images/`.
5. **Max** creates `web/.env.local` from `.env.example` and pastes keys. Claude Code doesn't touch it.

**Verify:** `npm run dev` shows the default page at localhost:3000. Claude Code is refused when asked to read `web/.env.local`.

---

## Part B: The link test

### Input: a fresh test set Max captures by hand

`data/samples/link-intake-sample.csv`, about 20-30 links Max copies from his own browser and phone **on the same day the spike runs**:

| Site | Links | Notes |
|---|---|---|
| CarGurus | 3 | Desktop listing URLs |
| Autotrader | 3 | Desktop listing URLs |
| Cars.com | 2 | |
| CarMax | 2 | |
| Carvana | 2 | |
| TrueCar | 2 | |
| eBay Motors | 2 | |
| Franchise dealer sites | 3 | e.g. a Toyota or Honda dealer's own site |
| Phone share links | 3 | Shared from the Autotrader / CarGurus / Cars.com apps |
| Facebook Marketplace, Craigslist | 1-2 each | URL shape only, never fetched |

Columns: `site, url, vin_seen, price_seen, miles_seen, notes`. Max fills in the VIN and price he sees on the page; that's the ground truth to check against.

### Methods, tried in order per link (all free)

| # | Method | What it does |
|---|---|---|
| M0 | **Resolve redirects** | Follow short or share links to the final listing URL. Record the final URL and how many hops |
| M1 | **VIN in the URL** | Find a 17-character VIN in the URL and validate its check digit |
| M2 | **Plain fetch + parse** | One normal request for the page. Look for the VIN, price, mileage, color, and title in: JSON-LD (schema.org `Vehicle`/`Car`, `vehicleIdentificationNumber`), Open Graph tags, and embedded page data (e.g. `__NEXT_DATA__`) |
| M3 | **Rendered fetch** | Only if M2 fails: load the page once in a headless browser (Playwright, Chromium), then parse the same way |
| M4 | **Provider lookup by URL** *(optional, Max approves first)* | Check whether Marketcheck's free tier can find a listing by its URL or listing ID. Docs check first; live calls only under the `CLAUDE.md` guardrails |

Each method that succeeds records what it found. Stop at the first method that yields a valid VIN, but still record what M2 found for price and color.

### Rules for fetching

- **One request per link per method.** No retry loops, no crawling, no following links to other listings.
- **No bot-wall workarounds:** no stealth plugins, no proxy rotation, no CAPTCHA solving, no fake logins. If a site blocks (403, CAPTCHA page, challenge page), record "blocked" and move on.
- **Never fetch `facebook.com` or `craigslist.org`**, not even to resolve a redirect. Record them as "manual only."
- Sleep about 2 seconds between requests to the same site.
- Note in the results that these fetches came from Max's home connection. A server later may get different treatment.

### Outputs

- `outputs/link-intake/<site>/<n>.html` or `.json`: raw pages, **gitignored**, for debugging only.
- `outputs/link-intake/results.csv`: one row per link: site, final URL, redirect hops, VIN found, method that worked, VIN matches ground truth, price found, price matches, mileage, exterior color, blocked (y/n), HTTP status, latency.
- `docs/research/spike-1-results.md` (**committed**):
  - A **site matrix**: for each site, does link to VIN work, which method, and how reliably.
  - Share-link findings.
  - Which sites v0.1 should accept on day one, and which say "not supported yet."
  - Whether any site needs M3 (rendering), since that affects hosting later.

### Code shape (it carries into v0.1)

```
web/src/lib/intake/
  resolve.ts          M0: redirect resolution
  vin.ts              VIN regex + check-digit validation
  extract.ts          M1-M3 extraction from URL / HTML / rendered page
  sites/              one small adapter per site that needs special handling
  types.ts            IntakeResult: { finalUrl, site, vin, price, miles, color, title, method, blocked, errors }
web/scripts/intake-test.ts   reads the sample CSV, runs the methods, writes results
```

`npm run intake:test` runs the whole sample. `npm run intake:test -- <url>` runs one link. A `--dry-run` flag prints what would be fetched.

**Tests (Vitest):** VIN check-digit validation, VIN-in-URL detection, and JSON-LD/Open Graph parsing against saved HTML fixtures. No live network in tests.

### Commit plan

1. **Scaffold** (Part A). Max verifies the dev server and the deny rule.
2. **M0-M2 + test runner + unit tests.** Max fills in the sample CSV, then runs it.
3. **M3 rendering**, only for links that M2 couldn't resolve.
4. **Results doc.** Max reviews.

Reviewer pass after each commit (`DEV-PROCESS.md`).

### Not in scope

- Any UI beyond the default Next.js page
- NHTSA, Marketcheck price checks, scoring, images (v0.1)
- Fetching Facebook or Craigslist in any way
- Browser extensions, screenshots, alert emails
- Making blocked sites work by any workaround

### Questions to resolve in the plan

1. Which headless browser package and how heavy the install is on Windows.
2. What user agent the plain fetch sends: an honest, descriptive one (e.g. `DreamGarage/0.1 (personal project)`), not one disguised as a browser.
3. How to detect a "blocked" page reliably (status codes, challenge-page markers).

Propose the plan. Wait for approval. Then build commit 1.
