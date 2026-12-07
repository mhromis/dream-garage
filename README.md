# Dream Garage

A game for car people. Each challenge sets a budget and a theme ("Sleeper Agents: $65,000, three cars that are faster than they look"). Players build a garage from **real, live used-car listings** they find on the sites they already use, paste a link or VIN, and the game fills in every fact and scores the garage. The player never types a spec or a price.

**Status: work in progress, shared for review.** The app runs locally end to end for one challenge. The current work is a prebuilt car catalog seeded from public EPA and NHTSA data. All rights reserved; not licensed for reuse.

![A scored garage for the Sleeper Agents challenge](docs/design/screenshot-sleeper-agents.png)

---

## What works today

| Version | What it does |
|---|---|
| v0.1 | One smart input takes a listing link or a VIN. The app decodes the VIN (NHTSA vPIC), adds recalls and EPA fuel economy, and shows the car as a card in one of three garage bays with a budget meter. Price can be checked against a listing provider behind a capped button |
| v0.2 | Cards connect to a catalog organized by **generation, then variant** (E46, 987, S550, NA). Missing specs come from an AI estimate with sources, stored once per car and reused. The first challenge, **Sleeper Agents**, is scored end to end with a full per-attribute breakdown |
| v0.2b | Garages save to Supabase with their own pages and a history list, so attempts can be compared and re-scored later |

## What's in progress: the catalog seed

Building the catalog one paste at a time kept producing wrong cars (a Pontiac G8 GT stored as a V6 base model, a Cayman matched to a Boxster). The fix is to build the catalog ahead of time from bulk public data:

1. **Backbone:** EPA's vehicle file (every US car, 1984 to today), starting with 2000+.
2. **Families:** EPA's own model names cleaned into 840 model families. Rules for splitting and merging are written down (for example, an M3 is a 3 Series and an RS 5 is an A5, not their own models), and 766 families are matched to NHTSA's vPIC naming.
3. **Generations:** one AI call per family returns its generations and model years. The prompt, budget cap and dry run are ready; the 39-family pilot is next.
4. **Engines:** one AI call per family, generation and engine returns horsepower by model year and which trims use that engine, cross-checked against EPA test data.

Research behind this (Spike 4): the EPA backbone covers 97% of 2000+ test cars, and AI estimates given the correct engine landed within 2% on horsepower for 95.8% of them.

## How it's built

This is a solo side project built with AI as the engineering team, with a written process instead of ad hoc prompting:

- **Specs before code.** Every feature and research spike has a spec in `docs/specs/` with goals, files, a verification plan and an explicit "not in scope" list.
- **Research spikes with measured results.** Provider coverage, link intake, data sources and catalog accuracy were each tested on real samples before building. Results are in `docs/research/`.
- **A decision log.** `docs/decisions.md` holds 66 numbered decisions, each with the reason, superseded ones kept rather than rewritten.
- **Claude Code builds, under guardrails.** It plans first, commits one step at a time, can't read secret files, runs offline by default, and every paid or capped API sits behind a call budget in code. Rules are in `CLAUDE.md`; the workflow is in `DEV-PROCESS.md`.
- **Review against five lenses** before decisions: car enthusiast, data architect, game designer, player experience, and cost/legal/security.

## Stack

- **App:** Next.js, TypeScript, Tailwind (`web/`), Supabase for the catalog and saved garages
- **Data and research:** Python (`spikes/`, `scripts/seed/`)
- **Sources:** NHTSA vPIC and recalls, EPA fueleconomy.gov (public domain); a listing provider for price checks; Claude (Haiku with web search) for estimates with citations
- **Car art:** studio renders from a render API, with body-style silhouettes as a fallback

## Repo map

```
web/            Next.js app: intake, catalog, scoring, garage history
docs/
  decisions.md  numbered decision log
  specs/        one spec per version or spike
  research/     spike results and research notes
  game-design.md  scoring framework and challenge design
spikes/         research code, one folder per spike
scripts/seed/   catalog seed build (families, vPIC matching, generation runner)
data/           challenge config, reference tables, seed decision files, Spike 4 truth set
supabase/       database migrations
```

## Running it locally

```
cd web
npm install
npm run dev        # http://localhost:3000
npm run test:run   # unit tests (scoring, intake, catalog), no network
```

API keys go in `web/.env.local` (see `.env.example` for names). Live provider and AI calls stay off unless `LIVE_CALLS=1` is set, and every one runs behind a daily and monthly cap.

## Data and privacy notes

- No listing photos, provider responses or real listing VINs are stored in this repo. Test fixtures use made-up VINs, except NHTSA's public documentation example.
- EPA and NHTSA data are public domain.
