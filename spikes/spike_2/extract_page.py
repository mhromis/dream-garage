"""Extract every attribute-bearing structure from a listing HTML page.

For each page we record:
  - json_ld: list of parsed JSON-LD objects (schema.org Vehicle, Product, etc.)
  - next_data: all vehicle-related key paths found in __NEXT_DATA__ with a
      sample value per path (not the whole blob)
  - og_tags: OpenGraph + Twitter meta
  - head_meta: generic meta tags that sometimes carry year/make/model
  - vin_candidates: 17-char VIN strings found anywhere in the HTML

Purely structural: no judgment about which fields are "trustworthy", that's
the inventory step's job.
"""
from __future__ import annotations

import json
import re
from typing import Any

from bs4 import BeautifulSoup

VIN_RE = re.compile(r"\b[A-HJ-NPR-Z0-9]{17}\b")

# Keys worth surfacing in __NEXT_DATA__. Anything whose name contains one of
# these substrings (case-insensitive) is flagged as "vehicle-like".
VEHICLE_KEY_HINTS = (
    "vin", "year", "make", "model", "trim", "price", "msrp", "mileage",
    "mile", "odometer", "transmission", "drive", "driveType", "drivetrain",
    "fuel", "engine", "cylinder", "horsepower", "hp", "body", "bodyStyle",
    "bodyType", "color", "exterior", "interior", "interiorColor",
    "doors", "seat", "seats", "owner", "condition", "turbo", "supercharger",
    "msrp", "cpo", "certified", "title", "vehicleId", "listing",
)


def _flatten(obj: Any, path: str = "", out: list[tuple[str, Any]] | None = None, max_depth: int = 10) -> list[tuple[str, Any]]:
    if out is None:
        out = []
    if max_depth < 0:
        return out
    if isinstance(obj, dict):
        for k, v in obj.items():
            _flatten(v, f"{path}.{k}" if path else str(k), out, max_depth - 1)
    elif isinstance(obj, list):
        # Sample the first element; record list length.
        if obj:
            _flatten(obj[0], f"{path}[0]", out, max_depth - 1)
        out.append((f"{path}#len", len(obj)))
    else:
        out.append((path, obj))
    return out


def _scalarize(v: Any) -> Any:
    if isinstance(v, (str, int, float, bool)) or v is None:
        # Cap long strings so a report snippet stays readable.
        if isinstance(v, str) and len(v) > 200:
            return v[:200] + "…"
        return v
    return str(type(v).__name__)


def extract_json_ld(soup: BeautifulSoup) -> list[Any]:
    out: list[Any] = []
    for tag in soup.find_all("script", {"type": "application/ld+json"}):
        text = tag.get_text(strip=True)
        if not text:
            continue
        try:
            data = json.loads(text)
        except Exception:
            # Sometimes @graph blobs are multiple JSON documents glued together.
            continue
        if isinstance(data, list):
            out.extend(data)
        else:
            out.append(data)
    return out


def extract_next_data(soup: BeautifulSoup) -> dict[str, Any]:
    tag = soup.find("script", {"id": "__NEXT_DATA__"})
    if not tag:
        return {}
    try:
        return json.loads(tag.get_text())
    except Exception:
        return {}


def vehicle_like_paths(next_data: dict[str, Any]) -> list[dict[str, Any]]:
    flat = _flatten(next_data)
    hits: list[dict[str, Any]] = []
    for path, value in flat:
        name = path.rsplit(".", 1)[-1].split("[")[0]
        low = name.lower()
        if any(h in low for h in VEHICLE_KEY_HINTS):
            hits.append({"path": path, "value": _scalarize(value)})
    return hits


def extract_og_and_meta(soup: BeautifulSoup) -> dict[str, str]:
    out: dict[str, str] = {}
    for m in soup.find_all("meta"):
        key = m.get("property") or m.get("name") or m.get("itemprop")
        content = m.get("content")
        if not key or not content:
            continue
        out[str(key)] = str(content)[:300]
    return out


def vin_candidates(html: str) -> list[str]:
    return sorted(set(VIN_RE.findall(html)))


def extract_all(html: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    next_data = extract_next_data(soup)
    return {
        "json_ld": extract_json_ld(soup),
        "next_data_vehicle_paths": vehicle_like_paths(next_data),
        "og_and_meta": extract_og_and_meta(soup),
        "vin_candidates": vin_candidates(html),
        "page_title": (soup.title.get_text(strip=True) if soup.title else ""),
    }
