"""Build the 14-car sample for Spike 3.

Sources:
  - outputs/spike-2/<idx>/summary.json for the 11 Spike 2 listings
  - data/garages/garage.json for the 3 garage cars
  - outputs/spike-3/pages/700000001.html for the new pre-2004 listing

VIN-level deduplication: the 2014 FJ Cruiser appears in both Spike 2 and
the garage. We emit it once.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .common import REPO_ROOT, vin_pattern, mask_vin


@dataclass(frozen=True)
class SampleCar:
    vin: str
    year: int
    make: str
    model: str
    trim: str | None
    source_tag: str  # "spike2:03", "garage:1", "new"

    @property
    def pattern(self) -> str | None:
        return vin_pattern(self.vin)

    @property
    def masked(self) -> str:
        return mask_vin(self.vin)


def _spike2_cars() -> list[SampleCar]:
    out: list[SampleCar] = []
    base = REPO_ROOT / "outputs" / "spike-2"
    if not base.exists():
        return out
    for d in sorted(base.iterdir()):
        if not d.is_dir():
            continue
        s = d / "summary.json"
        if not s.exists():
            continue
        js = json.loads(s.read_text(encoding="utf-8"))
        vin = js.get("vin") or ""
        year = js.get("year") or 0
        make = (js.get("make") or "").strip()
        model = (js.get("model") or "").strip()
        if not vin or not year or not make:
            continue
        trim = None
        pm = d / "page_meta.json"
        if pm.exists():
            try:
                pj = json.loads(pm.read_text(encoding="utf-8"))
                for p in pj.get("next_data_vehicle_paths") or []:
                    leaf = str(p.get("path", "")).rsplit(".", 1)[-1].split("[")[0].split("#")[0].lower()
                    if leaf == "attrim" and p.get("value"):
                        trim = str(p["value"]).strip()
                        break
            except Exception:
                pass
        out.append(SampleCar(vin=vin.upper(), year=int(year), make=make,
                             model=model, trim=trim, source_tag=f"spike2:{d.name}"))
    return out


def _garage_cars() -> list[SampleCar]:
    g = REPO_ROOT / "data" / "garages" / "garage.json"
    if not g.exists():
        return []
    js = json.loads(g.read_text(encoding="utf-8"))
    out: list[SampleCar] = []
    for i, slot in enumerate(js.get("slots") or [], start=1):
        if slot.get("kind") != "filled":
            continue
        car = slot.get("car") or {}
        def v(k):
            field = car.get(k)
            return field.get("value") if isinstance(field, dict) else field
        vin = (car.get("vin") or "").upper()
        year = v("year")
        make = v("make")
        model = v("model")
        trim = v("trim")
        if not vin or not year or not make:
            continue
        out.append(SampleCar(vin=vin, year=int(year), make=str(make).strip(),
                             model=str(model).strip() if model else "",
                             trim=str(trim).strip() if trim else None,
                             source_tag=f"garage:{i}"))
    return out


def _new_lexus() -> SampleCar | None:
    html_path = REPO_ROOT / "outputs" / "spike-3" / "pages" / "700000001.html"
    if not html_path.exists():
        return None
    # Pull VIN out of the inventory block and year/make/model via a
    # couple of targeted regexes rather than re-running extract_all (no
    # bs4 dependency here).
    html = html_path.read_text(encoding="utf-8", errors="ignore")
    vin_m = re.search(r'"vin"\s*:\s*"([A-HJ-NPR-Z0-9]{17})"', html)
    year_m = re.search(r'"BIRF"\s*:\s*\{[^{}]*?"year"\s*:\s*(\d{4})', html)
    make_m = re.search(r'"vehicle"\s*:\s*\{[^{}]*?"make"\s*:\s*\[\s*"([^"\\]{1,40})"', html)
    model_m = re.search(r'"vehicle"\s*:\s*\{[^{}]*?"model"\s*:\s*\[\s*"([^"\\]{1,40})"', html)
    if not (vin_m and year_m and make_m and model_m):
        return None
    return SampleCar(
        vin=vin_m.group(1).upper(),
        year=int(year_m.group(1)),
        make=make_m.group(1),
        model=model_m.group(1),
        trim=None,
        source_tag="new",
    )


def build_sample() -> list[SampleCar]:
    seen: dict[str, SampleCar] = {}
    for c in _spike2_cars():
        seen.setdefault(c.vin, c)
    for c in _garage_cars():
        seen.setdefault(c.vin, c)
    lexus = _new_lexus()
    if lexus and lexus.vin not in seen:
        seen[lexus.vin] = lexus
    return list(seen.values())


def unique_models(cars: list[SampleCar]) -> list[tuple[str, str]]:
    seen: set[tuple[str, str]] = set()
    out: list[tuple[str, str]] = []
    for c in cars:
        key = (c.make.upper(), c.model.upper())
        if key in seen or not c.make or not c.model:
            continue
        seen.add(key)
        out.append((c.make, c.model))
    return out


def model_years(cars: list[SampleCar]) -> list[int]:
    return sorted({c.year for c in cars if c.year})


if __name__ == "__main__":
    cars = build_sample()
    print(f"sample size: {len(cars)} unique VINs")
    for c in cars:
        print(f"  [{c.source_tag}] {c.year} {c.make} {c.model}  vin={c.masked}  pattern={c.pattern}")
    print(f"unique models: {len(unique_models(cars))}")
    print(f"model years: {model_years(cars)}")
