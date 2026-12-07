# sample.py
# Reads the 20-car coverage sample CSV into typed rows. Pure stdlib csv.

import csv
from dataclasses import dataclass
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_CSV = _REPO_ROOT / "data" / "samples" / "coverage-sample-2026-10-25.csv"


@dataclass(frozen=True)
class Listing:
    source: str
    url: str
    vin: str
    year: int
    make: str
    model: str
    trim: str
    price: int
    miles: int
    seller_type: str
    seller_name: str
    city: str
    state: str
    seen_date: str
    notes: str


def load_sample(path: Path = SAMPLE_CSV) -> list[Listing]:
    rows: list[Listing] = []
    with path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            rows.append(
                Listing(
                    source=r["source"],
                    url=r["url"],
                    vin=r["vin"].strip().upper(),
                    year=int(r["year"]),
                    make=r["make"],
                    model=r["model"],
                    trim=r["trim"],
                    price=int(r["price"]),
                    miles=int(r["miles"]),
                    seller_type=r["seller_type"],
                    seller_name=r["seller_name"],
                    city=r["city"],
                    state=r["state"],
                    seen_date=r["seen_date"],
                    notes=r["notes"],
                )
            )
    return rows
