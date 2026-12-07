# Tech Stack

*Decided Oct 29, 2026. See decisions D33-D38.*

## Summary

| Layer | Choice | When |
|---|---|---|
| App framework | **Next.js** (App Router) | Now |
| Language | **TypeScript** | Now |
| Styling | **Tailwind CSS**, plus an animation library when the design pass needs one | Now |
| Runs on | **Your machine only** (`npm run dev`, localhost:3000) | Now |
| Storage | **Local JSON files** in `data/` | v0.1 |
| Database | Supabase (Postgres + accounts) | When garages or challenges need real storage |
| Hosting | Vercel | When you want to play from your phone or invite friends |
| Tests | Vitest, for intake parsers, budget math, and later scoring | From Spike 1 |
| Research spikes | Python in `spikes/` (Spike 0); TypeScript from Spike 1 on | Now |

## Why this stack

- **It's a game, not a dashboard.** The UI and design are part of the fun, so we build on the real stack from day one instead of throwing away a prototype UI.
- **React is familiar from Dex.** Next.js adds server code (link reading, API calls) in the same project, so there's one thing to run and later one thing to deploy.
- **TypeScript** because there are many connected objects (cars, garages, challenges, scores) and Claude Code writes most of the code. Types catch mistakes early.
- **Local first, no rush to deploy.** Nothing here costs money or needs an account until a feature needs it.

## Folder layout

```
Dream_Garage/
  web/                    the Next.js app (all app code lives here)
    src/app/              pages and server routes
    src/lib/intake/       link -> VIN -> car data (built in Spike 1)
    src/lib/nhtsa/        vPIC decode + recalls (ported from Spike 0)
    src/lib/verify/       price verification (Marketcheck), pluggable
    src/lib/images/       car image bank lookup
    src/components/       UI
    scripts/              one-off jobs (intake test runner, image bank builder)
    .env.local            keys for the app (gitignored, Claude can't read it)
  data/
    samples/              hand-built test inputs (committed)
    garages/              saved garages as JSON (gitignored)
    car-art/              image bank: images gitignored, manifest committed
  spikes/                 research code (Spike 0 Python)
  outputs/                raw API responses (gitignored)
  docs/
```

## Keys and secrets in Next.js

- **Keys for the app live in `web/.env.local`.** Same names as `.env.example`. Max fills it in; Claude Code is denied from reading it.
- **Never prefix a key with `NEXT_PUBLIC_`.** Next.js sends anything with that prefix to the browser.
- **Any module that touches a key imports `server-only`**, so the build fails if that code ever ends up in the browser.
- The root `.env` stays for the Python spikes.

## What comes later (not now)

- **Supabase:** saved garages across devices, challenges, accounts. Free tier pauses idle projects, which is fine for a solo build. Check current limits when we add it.
- **Vercel:** needed for phone share links and friends. Its free plan is for non-commercial use. Check current terms when we deploy.
- **Phone share target:** an installable web app can receive "share" links on Android; iOS would need a native app later.
- **Link reading that needs a full browser render** (if Spike 1 shows some sites require it) may not run on Vercel's servers and could need a small separate worker. Local development is unaffected.
