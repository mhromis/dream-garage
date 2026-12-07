# CLAUDE.md

Guidance for Claude Code working in this repository.

## Project

Dream Garage: a daily/weekly game where players build garages from real used-car listings and get scored. Read `README.md` for the concept and `docs/decisions.md` for everything already decided.

**Current phase: seed build, Part 1** (`docs/specs/seed-build.md`): build the catalog seed offline for model years 2000+ from EPA's vehicle file (families, generations, engine ratings) per D60-D65, with a review queue for anything uncertain. v0.1, v0.2 and v0.2b are done. The app lives in `web/` (Next.js + TypeScript + Tailwind, local only; see `docs/stack.md`). Code under `spikes/` is throwaway research code. Build only what the active spec asks for: no hosting or auth until a spec says so.

## Environment

- Windows, PowerShell. Commands assume the repo root.
- App: Node + npm in `web/` (`npm run dev` at localhost:3000). Keys for the app in `web/.env.local`.
- Python 3 for Spike 0 code, in a virtual environment at `.venv`. Keys for Python in the root `.env`.
- Work on `main` for now.

## Hard rules

### Secrets
1. **Never read, print, or open `.env` or `web/.env.local`.** `.claude/settings.json` denies it (created in Spike 0 setup); don't work around that. Code loads keys from environment variables (via `python-dotenv`) without you ever seeing their values.
2. **Never put a key in code, comments, docs, commit messages, test fixtures, or output files.**
3. **Mask secrets in all logging.** Some providers take the key as a URL query parameter (Marketcheck uses `api_key=`). Never log full request URLs; log the endpoint path and status only.
4. If a key ever lands in a commit, stop and tell Max. A committed key is treated as leaked and gets rotated; deleting the file isn't enough.
5. The gitleaks pre-commit hook must stay on. Don't bypass it with `--no-verify`.
5a. **Next.js: never give a key a `NEXT_PUBLIC_` prefix** (that ships it to the browser). Any module that uses a key imports `server-only`.

### Data and licensing
6. **Raw provider responses stay local.** Write them to `outputs/` (gitignored). Provider terms restrict persisting or redistributing their data. Commit only summary statistics and conclusions (hit rates, counts, cost), never bulk provider records.
7. **Don't scrape marketplace sites** (CarGurus, Autotrader, Facebook, Craigslist, etc.) or work around bot protection. Data comes from provider APIs and free government APIs only, unless a spec says otherwise.
8. **Respect rate limits and budgets** stated in the spec. Every spike runner needs a `--dry-run` flag and a hard cap on paid calls.

### Live provider calls (Marketcheck, Auto.dev, Visor)
9. **Default is offline.** Tests and day-to-day development use saved responses (fixtures from `outputs/raw/`), never live calls. Live calls happen only behind an explicit opt-in (e.g. a `--live` flag or `LIVE_CALLS=1`).
10. **Never make live provider calls without Max's go-ahead in the current session.** Dry run first, show the planned call count, wait for approval.
11. **Enforce a call budget in code:** a counter persisted to a local file (gitignored) with a daily cap and a monthly cap per provider. Defaults: Marketcheck 25/day and 400/month; Auto.dev 25/day and 800/month; Visor 20/day. When a cap is hit, calls stop and the code says so.
12. **Cache by VIN for 24 hours.** Never look up the same VIN twice in a day.
12a. **Preflight any batch of live calls.** Before firing a batch, check the endpoint, host and auth against the provider's current docs, make one call, and confirm the response contains the expected fields. Space batch calls at least 1s apart and honor `Retry-After` on HTTP 429. (Added after a Spike 3 run burned 14 Auto.dev slots on an endpoint that had moved to `api.auto.dev` with a different auth-param case.)

### Working style
13. **Read the active spec end to end before planning.** Read whole files before editing them.
14. **Propose a plan and wait for approval** before writing code on anything non-trivial.
15. **One commit per logical step.** Ship, let Max verify, then continue. Clear commit messages.
16. **Stay in scope.** Each spec has a "Not in scope" list; respect it. Park ideas in `docs/decisions.md` under "Parked" instead of building them.
17. **Check `docs/decisions.md` before relitigating** something already decided.

## Conventions

- Files open with a short comment block explaining their purpose (same style as Dex).
- App code: TypeScript, strict mode. Keep dependencies few; add one only when a spec calls for it or you explain why in the plan.
- Spike 0 code: plain Python, standard library + `requests` + `python-dotenv`.
- Fetching listing sites: one request per link, honest user agent, no bot-wall workarounds, never Facebook or Craigslist (D11).
- Docs are Markdown. No em dashes in docs (Max's preference).
- Spike results go in `docs/research/spike-N-results.md`.
