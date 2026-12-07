# Spike 0: Provider Coverage

Throwaway research code answering: when a player submits a car, how often can we verify its price by VIN, and from which provider?

Spec: `docs/specs/spike-0-provider-coverage.md`. Results: `docs/research/spike-0-results.md` (committed later).

## Setup

From repo root, with the venv active:

```
pip install -r requirements.txt
```

Keys live in `.env` (gitignored). Only the free NHTSA endpoints are called in commit 2; paid providers come in commit 3.

## Run

```
python -m spikes.provider_coverage.run --provider nhtsa --dry-run
python -m spikes.provider_coverage.run --provider nhtsa
python -m spikes.provider_coverage.run --provider autodev|marketcheck|visor
python -m spikes.provider_coverage.report
```

Flags:

- `--provider nhtsa|autodev|marketcheck|visor` (required)
- `--dry-run` prints the exact calls that would be made (same dedup as a real run), makes no HTTP requests
- `--max-calls N` hard cap on paid calls per run (default 20; ignored for NHTSA)

A missing key for a paid provider is a skip with a clear message, not a crash.

## Outputs

- `outputs/raw/<provider>/...json` raw responses (gitignored, never committed)
- `outputs/results/<provider>.csv` one row per VIN; each provider run overwrites its own file
- `outputs/coverage_report.csv` joined report across providers, produced by `report.py` (gitignored)

Re-running any provider is safe; it rewrites only its own files.

## Commit 2 scope

NHTSA only:

- `vPIC DecodeVinValuesBatch` for all 20 VINs in one call
- `recallsByVehicle` per unique (vPIC-returned year, make, model); recall column name is `model_year_recall_count` because it is a per-model-year count, not a per-VIN count
- Recall queries use the make/model/year **as returned by vPIC**, not the CSV values; the names used are recorded in the row

## Logging and secrets

Logs are `endpoint_path VIN_or_mmy http_status latency_ms` only. Full URLs and headers are never logged. Keys live in `.env` and are read through `config.get_key`.
