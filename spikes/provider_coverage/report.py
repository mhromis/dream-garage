# report.py
# Joins any per-provider CSVs under outputs/results/ into one coverage_report.csv
# keyed by VIN, with the sample's listing on the left and each provider's
# columns appended. Idempotent: safe to re-run.

import csv
from pathlib import Path

from .sample import load_sample

_REPO_ROOT = Path(__file__).resolve().parents[2]
_RESULTS = _REPO_ROOT / "outputs" / "results"
_OUT = _REPO_ROOT / "outputs" / "coverage_report.csv"

_SAMPLE_FIELDS = [
    "vin", "source", "url", "year", "make", "model", "trim", "price",
    "miles", "seller_type", "seller_name", "city", "state", "seen_date",
]


def _load_provider_csv(path: Path) -> tuple[list[str], dict[str, dict[str, str]]]:
    with path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        fields = [c for c in reader.fieldnames or [] if c != "vin"]
        by_vin: dict[str, dict[str, str]] = {}
        for row in reader:
            by_vin[row["vin"].strip().upper()] = row
    return fields, by_vin


def main() -> int:
    sample = load_sample()
    if not _RESULTS.exists():
        print(f"no results directory at {_RESULTS}; run a provider first")
        return 1

    provider_files = sorted(_RESULTS.glob("*.csv"))
    if not provider_files:
        print("no provider CSVs found; run a provider first")
        return 1

    provider_fields: list[tuple[str, list[str]]] = []
    provider_rows: dict[str, dict[str, dict[str, str]]] = {}
    for pf in provider_files:
        provider = pf.stem
        fields, by_vin = _load_provider_csv(pf)
        provider_fields.append((provider, fields))
        provider_rows[provider] = by_vin

    out_fields = list(_SAMPLE_FIELDS)
    for _p, fields in provider_fields:
        out_fields.extend(fields)

    _OUT.parent.mkdir(parents=True, exist_ok=True)
    with _OUT.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=out_fields)
        w.writeheader()
        for s in sample:
            row = {
                "vin": s.vin, "source": s.source, "url": s.url,
                "year": s.year, "make": s.make, "model": s.model, "trim": s.trim,
                "price": s.price, "miles": s.miles, "seller_type": s.seller_type,
                "seller_name": s.seller_name, "city": s.city, "state": s.state,
                "seen_date": s.seen_date,
            }
            for provider, fields in provider_fields:
                pr = provider_rows[provider].get(s.vin, {})
                for col in fields:
                    row[col] = pr.get(col, "")
            w.writerow(row)

    print(f"wrote {_OUT.relative_to(_REPO_ROOT)} with {len(sample)} rows and {len(provider_files)} provider(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
