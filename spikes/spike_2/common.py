"""Shared helpers: paths, VIN masking, polite URL logging."""
from __future__ import annotations

from pathlib import Path
from urllib.parse import urlsplit

REPO_ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = REPO_ROOT / "outputs" / "spike-2"
LINKS_FILE = REPO_ROOT / "spikes" / "spike_2" / "links.txt"
REPORT_FILE = REPO_ROOT / "docs" / "research" / "spike-2-attribute-inventory.md"

USER_AGENT = "DreamGarage/0.1 (personal project)"


def mask_vin(vin: str | None) -> str:
    """Mask a VIN to the last 6 characters (per CLAUDE.md spike rules)."""
    if not vin:
        return ""
    v = vin.strip().upper()
    if len(v) <= 6:
        return v
    return "***" + v[-6:]


def polite_label(idx: int, url: str, vin: str | None = None) -> str:
    """Printable per-link label with host + idx + masked VIN. Never full URL."""
    try:
        host = urlsplit(url).hostname or "?"
    except Exception:
        host = "?"
    vin_tag = f" vin={mask_vin(vin)}" if vin else ""
    return f"[{idx:02d}] {host}{vin_tag}"


def listing_dir(idx: int) -> Path:
    d = OUTPUT_DIR / f"{idx:02d}"
    d.mkdir(parents=True, exist_ok=True)
    return d


def ensure_output_root() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
