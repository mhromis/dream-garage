"""Paths + env loading for Spike 3b. Reuses Spike 3's dotenv loader
so secrets are never read directly from web/.env.local in this process."""
from __future__ import annotations

from pathlib import Path

from ..spike_3.common import (
    REPO_ROOT, env_status_line, load_web_env, mask_url, mask_vin,
    vin_pattern, ensure_dirs,
)

OUTPUT_DIR = REPO_ROOT / "outputs" / "spike-3b"
GEN_DIR = OUTPUT_DIR / "generation"
MC_DIR = OUTPUT_DIR / "marketcheck"
REPORT_FILE = REPO_ROOT / "docs" / "research" / "spike-3b-generations.md"

GEN_ROWS_FILE = OUTPUT_DIR / "generation_rows.jsonl"
VARIANT_ROWS_FILE = OUTPUT_DIR / "variant_rows.jsonl"
VIN_PATTERN_ROWS_FILE = OUTPUT_DIR / "vin_pattern_rows.jsonl"
COMMONNESS_ROWS_FILE = OUTPUT_DIR / "commonness_rows.jsonl"

__all__ = [
    "REPO_ROOT", "OUTPUT_DIR", "GEN_DIR", "MC_DIR", "REPORT_FILE",
    "GEN_ROWS_FILE", "VARIANT_ROWS_FILE", "VIN_PATTERN_ROWS_FILE",
    "COMMONNESS_ROWS_FILE",
    "env_status_line", "load_web_env", "mask_url", "mask_vin",
    "vin_pattern", "ensure_dirs",
]
