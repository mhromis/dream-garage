# Spike 0: Repo Setup + Provider Coverage

**Status:** ready to plan. Not started.

**Goal.** Set up the repo with safe key handling, then answer one question with real API calls: **when a player submits a car, how often can we verify its price by VIN, and from which provider?**

This is research code. It answers questions and then mostly gets thrown away. The repo setup (structure, key handling, pre-commit hook) is not throwaway; the real build inherits it.

---

## Part A: Repo setup

**What.**
1. `git init` in `C:\Side_Proj\Dream_Garage`. Delete the empty `hello.py` placeholder.
2. Create a **private** GitHub repo `dreamgarage` and push (`gh repo create dreamgarage --private --source . --push`). If `gh` isn't installed or authenticated, stop and tell Max how to set it up.
3. Python virtual environment at `.venv`. `requirements.txt` with `requests` and `python-dotenv` (pinned versions).
4. Pre-commit hook running **gitleaks**: install `pre-commit` in the venv, add `.pre-commit-config.yaml` using the official gitleaks hook pinned to its current latest release, run `pre-commit install`.
5. Create `.claude/settings.json` with exactly this content, so Claude Code is blocked from reading the keys file:
   ```json
   {
     "permissions": {
       "deny": [
         "Read(./.env)",
         "Read(./.env.local)",
         "Edit(./.env)",
         "Bash(cat .env*)",
         "Bash(type .env*)",
         "Bash(Get-Content .env*)"
       ]
     }
   }
   ```
   Then confirm `.gitignore`, `.env.example`, and `.claude/settings.json` are committed, and `.env` is not. Restart Claude Code so the deny rules load.
6. **Max** copies `.env.example` to `.env` and pastes his keys himself. Claude Code must not do this step or read the file.

**Verification.**
- `git status` shows `.env` untracked and ignored.
- After the restart, asking Claude Code to read `.env` is refused.
- A test commit containing a fake key-shaped string (e.g. a dummy AWS-style key in a scratch file) is **blocked** by the hook. Delete the scratch file afterwards.
- The repo on GitHub shows as Private.

---

## Part B: Provider coverage spike

### Why

Our integrity model (`docs/decisions.md` D8, D9) depends on looking up a car's price by VIN from a source the player can't touch. Research says Visor covers dealer inventory cheaply, and Auto.dev and Marketcheck may cover private sellers. We haven't tested any of it on real enthusiast cars. If coverage is poor, the core design changes, so this comes before choosing a stack.

### Questions this spike must answer

1. **Hit rate:** for each provider, what share of the 20 sample VINs return a listing?
2. **By seller type and source site:** dealer vs private vs other; CarGurus vs eBay vs dealer sites, etc.
3. **Price agreement:** when found, how close is the provider's price to the listed price in the sample (exact, within 2%, within 5%, off)?
4. **Same listing?** Does the provider's listing URL point to the same listing (same site and ID) or a different one for the same VIN?
5. **Freshness and status:** active/sold/missing, first/last seen dates. Several sample cars may have sold since Oct 25; that's useful data, not an error.
6. **Marketcheck 100-mile radius (open question 3):** does the free tier's radius limit block history-by-VIN for cars far from LA? The sample includes TX, FL, NV, MA, NY, OR and others. Report any errors by distance.
7. **Cost:** calls made and cost per verified car, per provider.
8. **NHTSA enrichment:** does vPIC decode all 20 VINs cleanly, and do recalls come back by year/make/model?

### Input

`data/samples/coverage-sample-2026-10-25.csv`: 20 listings found Oct 25, 2026, each with source, URL, VIN, year/make/model/trim, price, miles, seller type, city/state.

### Providers and endpoints

Read each provider's docs for exact auth, base URLs, and field names before planning. Starting points:

| Provider | Endpoint (per research) | Docs | Notes |
|---|---|---|---|
| Visor | `GET /v1/vins/{vin}` | https://api.visor.vin/docs | $0.003/call; 404 = not found and **free**; 60 req/min on lowest tier |
| Auto.dev | `/listings/{vin}` | https://docs.auto.dev/v2/products/vehicle-listings | Free tier 1,000 calls/mo |
| Marketcheck | `GET /v2/history/car/{vin}` | https://docs.marketcheck.com/docs/api/cars/vehicle-history | Free tier 500 calls/mo, 5 req/s. **Key goes in the URL as `api_key`: never log URLs** |
| NHTSA vPIC | `DecodeVinValuesBatch` (up to 50 VINs per call) | https://vpic.nhtsa.dot.gov/api/ | Free, no key |
| NHTSA recalls | `recallsByVehicle?make=&model=&modelYear=` | https://www.nhtsa.gov/nhtsa-datasets-and-apis | Free, no key |

If a provider's docs contradict this table, follow the docs and note the difference in the results.

### Budget and safety

- **Hard cap:** 20 calls per paid provider per run (one per VIN). Total paid calls under 100 across all runs of this spike.
- `--dry-run` prints what would be called (endpoint path and VIN only) and makes no requests.
- `--provider` flag to run one provider at a time.
- Respect rate limits with a simple sleep between calls.
- A missing key skips that provider with a clear message; it doesn't crash.
- Log endpoint path, VIN, HTTP status, and latency only. **Never full URLs or headers.**

### Outputs

- `outputs/raw/<provider>/<vin>.json`: raw responses. **Gitignored. Never committed.**
- `outputs/coverage_report.csv`: one row per VIN per provider: found, status, provider price, price delta vs sample, miles, seller type, listing URL host, same-listing flag, first/last seen, HTTP status, latency. **Gitignored** (contains provider data).
- `docs/research/spike-0-results.md`: **committed.** Summary only: hit-rate tables (provider × seller type, provider × source site), price agreement distribution, radius finding, cost per verified car, NHTSA results, surprises, and a recommendation for the intake design. No raw provider records, no full price lists.

### Files to create

```
requirements.txt
.pre-commit-config.yaml
spikes/provider_coverage/
  README.md            how to run, flags, what it answers
  config.py            loads keys from env via python-dotenv; masks on repr
  clients/visor.py
  clients/autodev.py
  clients/marketcheck.py
  clients/nhtsa.py     vPIC batch decode + recalls
  run.py               reads sample CSV, calls providers, writes outputs
  report.py            builds coverage_report.csv + summary tables
docs/research/spike-0-results.md
```

Each client returns a small normalized dict (found, status, price, miles, seller_type, listing_url, first_seen, last_seen, http_status, latency_ms) plus the raw JSON for saving. Keep clients thin; normalization lives in one place.

### Commit plan

1. **Repo setup** (Part A). Max verifies the gitleaks block and private repo.
2. **NHTSA client + dry-run runner.** Free calls only. Max verifies decode on all 20 VINs.
3. **Paid provider clients**, run one provider at a time (Visor first, it's cheapest). Max adds keys before this step.
4. **Report + results doc.** Max reviews the findings.

Reviewer pass after each commit (see `DEV-PROCESS.md`), with special attention to anything that could log or commit a key.

### Not in scope

- Any database, web app, UI, auth, or hosting
- Scoring, uniqueness bonus, challenge logic
- Fetching or scraping any listing site (CarGurus, Autotrader, eBay pages, etc.)
- Browser extension, screenshot parsing, alert emails
- Retry/backoff frameworks, async, caching layers, tests. Keep it simple.
- Expanding the sample beyond 20 cars (a bigger sample can be Spike 1 if results are promising)

### Things that might tempt you to overreach (don't)

- Don't build a reusable "provider abstraction layer" for the future app. Thin clients are enough.
- Don't add providers not in the table (VinAudit, CarsXE, etc.).
- Don't "fix" sample data that looks wrong. Report the mismatch.
- Don't commit anything from `outputs/`.

### Questions to resolve in the plan

1. Exact auth method per provider (header vs query param) from the docs.
2. How to decide "same listing": compare host + listing ID extracted from URLs? Propose a rule.
3. Price delta: use the sample's listed price as the baseline; note that dealer prices change.
4. Anything in the provider docs that changes the budget or rate assumptions.

Propose the plan. Wait for approval. Then build commit 1.
