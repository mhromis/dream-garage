"""Shared paths, VIN masking, VIN-pattern key for the spec catalog."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Iterable

REPO_ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = REPO_ROOT / "outputs" / "spike-3"
EPA_DIR = OUTPUT_DIR / "epa_tcl"
LINKS_FILE = REPO_ROOT / "spikes" / "spike_3" / "links.txt"
REPORT_FILE = REPO_ROOT / "docs" / "research" / "spike-3-catalog.md"
BRAND_COUNTRIES_FILE = REPO_ROOT / "data" / "reference" / "brand-countries.json"
CATALOG_ROWS_FILE = OUTPUT_DIR / "catalog_rows.jsonl"
WEB_ENV_LOCAL = REPO_ROOT / "web" / ".env.local"  # loaded via dotenv only

USER_AGENT = "DreamGarage/0.1 (personal project)"


def ensure_dirs(*dirs: Iterable[Path]) -> None:
    for d in dirs:
        Path(d).mkdir(parents=True, exist_ok=True)


def mask_vin(vin: str | None) -> str:
    if not vin:
        return ""
    v = vin.strip().upper()
    return v if len(v) <= 6 else "***" + v[-6:]


def vin_pattern(vin: str) -> str | None:
    """Spec-catalog key = VIN positions 1-8 plus the model-year character
    at position 10. Position 9 (check digit) and 11-17 (serial) are omitted."""
    if not vin:
        return None
    v = vin.strip().upper()
    if len(v) != 17:
        return None
    return v[:8] + v[9]  # positions 1-8 + position 10


def mask_url(url: str) -> str:
    """Return host+path only, dropping query string (may hold api_key=)."""
    try:
        from urllib.parse import urlsplit
        s = urlsplit(url)
        return f"{s.scheme}://{s.hostname}{s.path}"
    except Exception:
        return "<redacted-url>"


def load_web_env() -> dict[str, str | None]:
    """Load environment from web/.env.local via python-dotenv WITHOUT echoing
    any value. Returns a dict of keys we care about, with None when missing.
    The file itself is never read by this process in plaintext — dotenv
    reads it and promotes values into os.environ.

    Note: the Anthropic key lives in web/.env.local as ANTHROPIC_KEY
    (deliberately NOT ANTHROPIC_API_KEY, so it never overrides Claude
    Code's own billing). We read it under its real name and must pass
    it explicitly to the Anthropic client; never export it.

    After this call, downstream code must only consult os.environ[...].
    """
    try:
        from dotenv import load_dotenv  # type: ignore
    except Exception as e:
        raise SystemExit(
            "python-dotenv is required to load web/.env.local. "
            "Install it in the project venv: pip install python-dotenv"
        ) from e
    # override=False: don't overwrite anything the user exported in the shell.
    if WEB_ENV_LOCAL.exists():
        load_dotenv(WEB_ENV_LOCAL, override=False)
    present = {}
    for name in ("SUPABASE_URL", "SUPABASE_KEY", "MARKETCHECK_API_KEY",
                 "AUTODEV_API_KEY", "ANTHROPIC_KEY"):
        v = os.environ.get(name)
        present[name] = v if v else None
    return present


def env_status_line(env: dict[str, str | None]) -> str:
    """Return a safe one-line status like 'SUPABASE_URL=set SUPABASE_KEY=MISSING'
    without revealing any value."""
    parts = []
    for k, v in env.items():
        parts.append(f"{k}={'set' if v else 'MISSING'}")
    return " ".join(parts)
