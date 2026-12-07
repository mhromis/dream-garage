"""Per-provider daily/monthly budget guard used by Spike 3.

Mirrors web/src/lib/marketcheck/budget.ts in spirit: counters persisted
to outputs/budget/<provider>.json, roll over by day/month, hard cap on
paid calls. A cache hit never reserves. --dry-run never reserves.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path

from .common import REPO_ROOT

BUDGET_DIR = REPO_ROOT / "outputs" / "budget"


CAPS = {
    "marketcheck": {"day": 25, "month": 400},
    "autodev":     {"day": 25, "month": 800},
    "anthropic":   {"day": 100, "month": 500},
}


@dataclass
class BudgetState:
    day: str
    month: str
    callsToday: int
    callsThisMonth: int


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _day(d: datetime) -> str: return d.strftime("%Y-%m-%d")
def _month(d: datetime) -> str: return d.strftime("%Y-%m")


def _path(provider: str) -> Path:
    return BUDGET_DIR / f"{provider}.json"


def _read(provider: str) -> BudgetState:
    p = _path(provider)
    now = _now()
    if not p.exists():
        return BudgetState(_day(now), _month(now), 0, 0)
    try:
        js = json.loads(p.read_text(encoding="utf-8"))
        state = BudgetState(**{k: js.get(k) for k in ("day", "month", "callsToday", "callsThisMonth")})
    except Exception:
        return BudgetState(_day(now), _month(now), 0, 0)
    # Rollover.
    today = _day(now)
    this_month = _month(now)
    return BudgetState(
        day=today,
        month=this_month,
        callsToday=state.callsToday if state.day == today else 0,
        callsThisMonth=state.callsThisMonth if state.month == this_month else 0,
    )


def _write(provider: str, s: BudgetState) -> None:
    BUDGET_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _path(provider).with_suffix(f".tmp-{os.getpid()}")
    tmp.write_text(json.dumps(asdict(s), indent=2), encoding="utf-8")
    tmp.replace(_path(provider))


def status(provider: str) -> dict:
    caps = CAPS.get(provider, {"day": 0, "month": 0})
    s = _read(provider)
    return {
        "callsToday": s.callsToday,
        "remainingToday": max(0, caps["day"] - s.callsToday),
        "callsThisMonth": s.callsThisMonth,
        "remainingThisMonth": max(0, caps["month"] - s.callsThisMonth),
        "dailyCap": caps["day"],
        "monthlyCap": caps["month"],
    }


def try_reserve(provider: str) -> tuple[bool, str]:
    caps = CAPS.get(provider)
    if not caps:
        return False, f"unknown provider {provider}"
    s = _read(provider)
    if s.callsThisMonth >= caps["month"]:
        return False, f"monthly cap reached ({caps['month']})"
    if s.callsToday >= caps["day"]:
        return False, f"daily cap reached ({caps['day']})"
    s.callsToday += 1
    s.callsThisMonth += 1
    _write(provider, s)
    return True, "ok"
