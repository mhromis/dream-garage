# Spike 3 — spec catalog + HP / weight / commonness sources

Research spike to answer: can we fill horsepower, curb weight, and
commonness for a 14-car sample using free sources, paid-but-cheap
sources, and an AI-with-web-search fallback — and load the result into
Supabase keyed by VIN pattern (positions 1-8 + 10)?

See `docs/research/spike-3-catalog.md` for the findings.

## Sources tried

| Source | Shape | Call cost | Used for |
|---|---|---|---|
| NHTSA vPIC `/vehicles/DecodeVinValues` | free, JSON | 0 | make/model/body/doors/drivetrain/fuel/cyl/displ/HP |
| EPA Test Car List | free bulk download, CSV / XLSX / ZIP | 0 | curb weight (ETW − 300), transmission codes, rated HP |
| Marketcheck `/v2/search/car/active` (free tier) | paid, 25/day cap | 1 slot per query | commonness (active-listing count) |
| Auto.dev `/vin/{vin}` / `/specs/{vin}` | free / Growth $299/mo | n/a | **skipped** — see report, `/specs` requires Growth plan |
| Anthropic `claude-haiku-5-5` + `web_search_20250305` | ~$0.004 per car | 1 slot per query | HP + curb fallback when vPIC/EPA miss |

## Reproduction

All commands run from the repo root in the `.venv` interpreter.

```powershell
# One-time: deps
.venv\Scripts\pip install python-dotenv openpyxl supabase anthropic requests

# Build the sample (reads outputs/spike-2/ + data/garages/garage.json)
.venv\Scripts\python.exe -m spikes.spike_3.sample

# Dry-run: free EPA downloads only; prints the live-call plan + env status
.venv\Scripts\python.exe -m spikes.spike_3.collect

# First live pass (Marketcheck; Auto.dev part retained for the record but 404s)
.venv\Scripts\python.exe -m spikes.spike_3.collect --live

# Second live pass: 1s MC throttle + Retry-After, trim probes, EPA redownload,
# AI-with-web-search on all 14 cars
.venv\Scripts\python.exe -m spikes.spike_3.rerun --live

# Build report + outputs/spike-3/catalog_rows.jsonl (no network)
.venv\Scripts\python.exe -m spikes.spike_3.inventory

# Load into Supabase (dry-run first; --live upserts on vin_pattern / make)
.venv\Scripts\python.exe -m spikes.spike_3.load_catalog
.venv\Scripts\python.exe -m spikes.spike_3.load_catalog --live
```

## Schema

`supabase/migrations/0001_spec_catalog.sql` creates:

- `brand_countries` (make PK, country, notes, updated_at)
- `spec_catalog` (vin_pattern PK, year, make, model, model_family,
  trim_options, body/doors/drivetrain/fuel_type, cylinders/displacement_l,
  horsepower, curb_weight_lb, transmissions_available,
  manufacturer/plant_country/brand_country, recall/complaint counts,
  commonness fields, cross-ref IDs, provenance jsonb)

RLS is enabled on both tables with zero public policies — only the
Supabase service_role key can read or write.

## Files

```
spikes/spike_3/
  __init__.py
  README.md               ← this file
  common.py               ← paths, VIN masking, VIN-pattern, env loader
  sample.py               ← build the 14-car sample
  links.txt               ← 12 listing URLs
  fetch_new.ts            ← Node tsx; fetch Autotrader HTML (TLS)
  budget.py               ← shared daily/monthly call counter
  marketcheck.py          ← 1s-throttled, Retry-After-aware count() wrapper
  autodev.py              ← kept for reference; DEPRECATED this spike
  ai_estimate.py          ← Anthropic + web_search_20250305
  epa_tcl.py              ← EPA Test Car List loader + matcher
  ground_truth.py         ← manufacturer-sourced HP/curb for 14 cars
  collect.py              ← first-pass orchestrator
  rerun.py                ← second-pass (post-rate-limit-fix) orchestrator
  inventory.py            ← merge + score vs ground truth → report + jsonl
  load_catalog.py         ← Supabase upsert

outputs/spike-3/          (gitignored)
  pages/<id>.html         ← Autotrader HTML dumps
  epa_tcl/<year>.*        ← downloaded EPA files
  ai_estimate/<VIN>.json  ← AI responses with full citation set
  collected.json          ← first-pass results
  collected_v2.json       ← second-pass results
  catalog_rows.jsonl      ← the 14 rows loaded into Supabase
```

## Secrets

All API keys live in `web/.env.local` and are loaded at runtime via
python-dotenv. The loader never prints a key's value; it only reports
`set` or `MISSING`. The Anthropic key lives under `ANTHROPIC_KEY`
(deliberately NOT `ANTHROPIC_API_KEY`) so the SDK does not fall back
to Claude Code's own billing credential.

## Budgets

Call counters live under `outputs/budget/<provider>.json` with daily
and monthly caps, UTC midnight rollover. Defaults: Marketcheck 25/day
400/month, Auto.dev 25/day 800/month, Anthropic 100/day 500/month.
