# Spike 2: Attribute inventory

Goal: find out which car attributes we can capture reliably, so scoring is
only built on fields we trust.

Research only. No changes to `web/src`. No Marketcheck or carimage calls
(NHTSA and EPA are free and allowed). The existing intake fetch is reused by
POSTing to the Next.js dev server's `/api/intake` endpoint.

## How to run

1. Paste the Autotrader URLs into `spikes/spike_2/links.txt`, one per line.
2. Start the Next.js dev server (`cd web && npm run dev`) so the intake
   endpoint is reachable at `http://localhost:3000/api/intake`.
3. Collect:

   ```
   .venv/Scripts/python.exe -m spikes.spike_2.collect
   ```

   Raw dumps go to `outputs/spike-2/<idx>/` (gitignored). 2s delay between
   listings; each run writes a fresh folder per link.

4. Build the report:

   ```
   .venv/Scripts/python.exe -m spikes.spike_2.inventory
   ```

   Writes `docs/research/spike-2-attribute-inventory.md` (checked in).

## Rules

- Raw provider responses stay under `outputs/` (gitignored).
- The committed report masks VINs to the last 6 characters.
- Full URLs are never printed to the console; only the index + domain +
  masked VIN. Raw HTML files on disk DO contain the original URL in their
  markup, which is why they're gitignored.
