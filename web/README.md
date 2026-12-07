# web

The Dream Garage Next.js app. See the root `README.md` for the project concept,
`docs/stack.md` for stack choices, and `docs/specs/spike-1-link-intake.md` for
what's being built here now.

## Commands

```
npm run dev        # start dev server at http://localhost:3000
npm run test:run   # run the Vitest suite once
npm run test       # Vitest in watch mode
npm run build      # production build
```

## Keys

Copy `.env.example` to `.env.local` and fill in. Never prefix a key with
`NEXT_PUBLIC_`. Claude Code is denied from reading `web/.env.local`.
