# Spike 4: catalog-seed feasibility

Research scripts. Nothing goes into Supabase and nothing changes intake.
Spec: `docs/specs/spike-4-catalog-seed.md`.

## Steps and scripts

| Step | Script | What it does |
|---|---|---|
| A | `download.py` | Fetch EPA backbone (`vehicles.csv.zip`) and every TCL year file (1984-2026) and the two field-definition PDFs. Writes `data/raw/epa/MANIFEST.md`. |
| A | `inventory.py` | For each downloaded file, report row count, column headers and format quirks. Writes `inventory_report.md` (committed). |
| B | `normalize.py` | Parse backbone + TCL into consistent columns in `outputs/spike-4/backbone.csv` and `tcl.csv`. |
| B | `join.py` | Join TCL to backbone by year + make + model + cylinders (+ displacement where available), counting candidates and ambiguity. Writes `hp_join.csv`, `unmatched_tcl.csv`, `grain_counts.csv`, `generation_breaks.csv`, `name_relations.md`. |
| C | `score.py` | (waits on `data/spike4/truth.csv`) |
| D | `ai_engine.py` | (approved, dry-run default) |
| E | `gap_sources.py` | Free gap sources: Wikidata, OpenSpec, GitHub dataset, Kaggle. |
| F | report | `docs/research/spike-4-catalog-seed.md` |

## How to run

```powershell
# One-time, free: downloads ~ 25 MB of EPA files and 2 PDFs.
.venv/Scripts/python.exe -m spikes.spike_4.download

# Re-run anytime; writes inventory_report.md next to this README.
.venv/Scripts/python.exe -m spikes.spike_4.inventory
```

`data/raw/epa/*` is gitignored except for `MANIFEST.md`. Large outputs under
`outputs/spike-4/` are gitignored except `grain_counts.csv` and
`name_relations.md`.

## Standing rules this spike inherits

- Free public data; no API keys, no Marketcheck, no Supabase.
- 1 s spacing between requests; honest User-Agent; no auth.
- Step D is the only paid step; dry-run first, cap 80 calls, stop after
  the first live call for review.
- No spec number or test value typed from memory; truth values come
  only from `data/spike4/truth.csv` (owned by the lead chat).
