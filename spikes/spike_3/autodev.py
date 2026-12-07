"""Auto.dev /specs/{vin} client. Records which fields actually come back
per VIN. Single call per VIN; cached response written per-VIN so re-runs
don't re-call."""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .budget import try_reserve
from .common import OUTPUT_DIR, USER_AGENT

BASE = "https://auto.dev"


def _key() -> str:
    k = os.environ.get("AUTODEV_API_KEY") or ""
    if not k:
        raise RuntimeError("AUTODEV_API_KEY missing")
    return k


def _cache_path(vin: str) -> Path:
    d = OUTPUT_DIR / "autodev"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{vin}.json"


def specs(vin: str, *, dry_run: bool = True) -> dict[str, Any]:
    """Fetch /specs/{vin}. Uses on-disk cache; one paid call per unique
    VIN per run. In dry-run returns a stub."""
    p = _cache_path(vin)
    if p.exists():
        try:
            return {"cached": True, "body": json.loads(p.read_text(encoding="utf-8"))}
        except Exception:
            pass
    if dry_run:
        return {"cached": False, "dry_run": True}
    ok, reason = try_reserve("autodev")
    if not ok:
        return {"error": f"budget: {reason}"}
    url = f"{BASE}/specs/{urllib.parse.quote(vin)}?apikey={_key()}"
    req = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT, "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            status = resp.status
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return {"error": f"http_{e.code}"}
    except Exception as e:
        return {"error": f"{type(e).__name__}"}
    p.write_text(json.dumps(body, indent=2), encoding="utf-8")
    print(f"[autodev] /specs/<vin> status={status}")
    return {"cached": False, "status": status, "body": body}


# Tolerant field pickers against the observed Auto.dev shape; these keys
# vary between its pricing tiers, so every candidate is tried.
HP_KEYS = ("horsepower", "engine_horsepower", "hp", "maxHorsepower")
CURB_KEYS = ("curb_weight", "curbWeight", "curb_weight_lb", "weight")
TRANS_KEYS = ("transmission", "transmission_style", "transmission_type", "transmissionDescription")
TORQUE_KEYS = ("torque", "engine_torque", "maxTorque")


def _pick(body: dict | None, keys: tuple[str, ...]) -> Any:
    if not isinstance(body, dict):
        return None
    for root in (body, body.get("engine") or {}, body.get("specs") or {}, body.get("drivetrain") or {}):
        if not isinstance(root, dict):
            continue
        for k in keys:
            v = root.get(k)
            if v not in (None, "", []):
                return v
    return None


def pick_fields(body: dict | None) -> dict[str, Any]:
    return {
        "horsepower": _pick(body, HP_KEYS),
        "curb_weight_lb": _pick(body, CURB_KEYS),
        "transmission": _pick(body, TRANS_KEYS),
        "torque": _pick(body, TORQUE_KEYS),
    }
