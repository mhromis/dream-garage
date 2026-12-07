"""Seed-local budget counter.

Separate from the app's counters (web/src/lib/budget/*) so the
seed build can set and enforce its own daily / monthly caps
without competing with v0.2 app traffic. Persists to
outputs/budget/seed_<provider>.json; the JSON shape matches
spikes/spike_3/budget.py so reads are interchangeable.

Defaults are conservative; override via the environment:

  SEED_<PROVIDER>_DAILY   e.g. SEED_ANTHROPIC_DAILY=80
  SEED_<PROVIDER>_MONTHLY e.g. SEED_ANTHROPIC_MONTHLY=2000
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BUDGET_DIR = ROOT / "outputs" / "budget"


# Max's defaults (2026-11-18): 60/day, 300/month. The pilot
# (39 calls) fits in one day; the 840-family full-run spans
# ~14 days inside the monthly cap, so the full run needs a
# cap bump when Max is ready. Env overrides:
# SEED_ANTHROPIC_DAILY, SEED_ANTHROPIC_MONTHLY.
DEFAULT_CAPS = {
    "anthropic": {"day": 60, "month": 300},
}


@dataclass
class BudgetState:
    day: str
    month: str
    callsToday: int
    callsThisMonth: int


def _caps(provider: str) -> dict:
    base = DEFAULT_CAPS.get(provider, {"day": 0, "month": 0})
    day_env = os.environ.get(f"SEED_{provider.upper()}_DAILY")
    mon_env = os.environ.get(f"SEED_{provider.upper()}_MONTHLY")
    return {
        "day": int(day_env) if day_env else base["day"],
        "month": int(mon_env) if mon_env else base["month"],
    }


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _day(d: datetime) -> str: return d.strftime("%Y-%m-%d")
def _month(d: datetime) -> str: return d.strftime("%Y-%m")


def _path(provider: str) -> Path:
    return BUDGET_DIR / f"seed_{provider}.json"


def _read(provider: str) -> BudgetState:
    p = _path(provider)
    now = _now()
    if not p.exists():
        return BudgetState(_day(now), _month(now), 0, 0)
    try:
        js = json.loads(p.read_text(encoding="utf-8"))
        state = BudgetState(**{
            k: js.get(k)
            for k in ("day", "month", "callsToday", "callsThisMonth")
        })
    except Exception:
        return BudgetState(_day(now), _month(now), 0, 0)
    today = _day(now)
    this_month = _month(now)
    return BudgetState(
        day=today, month=this_month,
        callsToday=state.callsToday if state.day == today else 0,
        callsThisMonth=(state.callsThisMonth
                        if state.month == this_month else 0),
    )


def _write(provider: str, s: BudgetState) -> None:
    BUDGET_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _path(provider).with_suffix(f".tmp-{os.getpid()}")
    tmp.write_text(json.dumps(asdict(s), indent=2),
                   encoding="utf-8")
    tmp.replace(_path(provider))


def status(provider: str) -> dict:
    caps = _caps(provider)
    s = _read(provider)
    return {
        "provider": f"seed_{provider}",
        "callsToday": s.callsToday,
        "remainingToday": max(0, caps["day"] - s.callsToday),
        "callsThisMonth": s.callsThisMonth,
        "remainingThisMonth": max(0,
                                   caps["month"] - s.callsThisMonth),
        "dailyCap": caps["day"],
        "monthlyCap": caps["month"],
    }


def try_reserve(provider: str) -> tuple[bool, str]:
    caps = _caps(provider)
    s = _read(provider)
    if s.callsThisMonth >= caps["month"]:
        return False, f"monthly cap reached ({caps['month']})"
    if s.callsToday >= caps["day"]:
        return False, f"daily cap reached ({caps['day']})"
    s.callsToday += 1
    s.callsThisMonth += 1
    _write(provider, s)
    return True, "ok"
