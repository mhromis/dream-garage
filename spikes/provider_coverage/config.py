# config.py
# Loads API keys from .env into process environment. Keys are read by name only;
# this module never returns, prints, or logs the key value.

import os
from pathlib import Path

from dotenv import load_dotenv

_REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(_REPO_ROOT / ".env")


def get_key(name: str) -> str | None:
    val = os.environ.get(name)
    if val is None or val.strip() == "":
        return None
    return val


def have_key(name: str) -> bool:
    return get_key(name) is not None
