"""AI estimate of horsepower + curb weight with web search.

Reads the Anthropic key from os.environ["ANTHROPIC_KEY"] (populated by
dotenv from web/.env.local) and passes it EXPLICITLY to the Anthropic
client as `api_key=`. The key is intentionally NOT named
ANTHROPIC_API_KEY, so that nothing in the harness or SDK falls back to
Claude Code's own billing. Never print or echo the key.

Model: claude-haiku-5-5 (per the claude-api skill table, the current
cheap Haiku; thinking adaptive by default; web search tool variant
basic `web_search_20250305` because haiku does not accept the
_20260209 dynamic-filtering variant). Each call goes through the
anthropic budget counter (100/day / 500/month in budget.py).
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from .budget import try_reserve
from .common import OUTPUT_DIR

MODEL = "claude-haiku-5-5"
WEB_SEARCH_TOOL_TYPE = "web_search_20250305"
WEB_SEARCH_TOOL_NAME = "web_search"


def available() -> bool:
    return bool(os.environ.get("ANTHROPIC_KEY"))


def unavailable_reason() -> str:
    return "ANTHROPIC_KEY missing from web/.env.local"


def _cache_path(vin: str) -> Path:
    d = OUTPUT_DIR / "ai_estimate"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{vin}.json"


def _client():
    """Build an Anthropic client with an EXPLICIT key so the SDK does
    not fall back to ANTHROPIC_API_KEY. Caller must check available()."""
    from anthropic import Anthropic  # type: ignore
    key = os.environ.get("ANTHROPIC_KEY") or ""
    if not key:
        raise RuntimeError(unavailable_reason())
    return Anthropic(api_key=key)


def _extract_json_payload(text: str) -> dict[str, Any] | None:
    """Pull the first `{...}` JSON object out of a text response."""
    s = text or ""
    start = s.find("{")
    end = s.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(s[start:end + 1])
    except Exception:
        return None


def _prompt(year: int, make: str, model: str, trim: str | None) -> str:
    trim_bit = f" {trim}" if trim else ""
    return (
        f"Find the manufacturer-rated peak horsepower (SAE net, hp) and "
        f"curb weight (pounds) for the {year} {make} {model}{trim_bit}.\n\n"
        f"Use the web_search tool to find authoritative sources (the "
        f"manufacturer's own specs page, Car and Driver, Motor Trend, "
        f"NHTSA, or EPA). Prefer the OE rating over aftermarket figures. "
        f"If the exact trim is ambiguous and you cannot pin it down, "
        f"report the base-trim values and say so in notes.\n\n"
        f"Respond ONLY with a single JSON object, no prose before or "
        f"after, of this exact shape:\n"
        f'{{"horsepower": <int or null>, "curb_weight_lb": <int or null>, '
        f'"confidence": "high" | "medium" | "low", '
        f'"sources": [{{"url": "<full URL>", "field": "horsepower" | "curb_weight_lb" | "both"}}], '
        f'"notes": "<one short line>"}}\n\n'
        f"If no source found, set both numbers to null and confidence "
        f"to \"low\". Do not include any other text in your response."
    )


def estimate(vin: str, year: int, make: str, model: str, trim: str | None,
             *, dry_run: bool = True) -> dict[str, Any]:
    p = _cache_path(vin)
    if p.exists():
        try:
            return {"cached": True, **json.loads(p.read_text(encoding="utf-8"))}
        except Exception:
            pass
    if not available():
        return {"skipped": True, "reason": unavailable_reason()}
    if dry_run:
        return {"dry_run": True}

    ok, reason = try_reserve("anthropic")
    if not ok:
        return {"error": f"budget: {reason}"}

    try:
        client = _client()
    except Exception as e:
        return {"error": f"client_init: {type(e).__name__}"}

    try:
        msg = client.messages.create(
            model=MODEL,
            max_tokens=2048,
            tools=[{
                "type": WEB_SEARCH_TOOL_TYPE,
                "name": WEB_SEARCH_TOOL_NAME,
                "max_uses": 3,
            }],
            messages=[{"role": "user", "content": _prompt(year, make, model, trim)}],
        )
    except Exception as e:
        return {"error": f"{type(e).__name__}"}

    # Walk content blocks: collect text + any web_search_tool_result citations.
    text_parts: list[str] = []
    cited_urls: list[str] = []
    web_search_error: str | None = None
    for block in getattr(msg, "content", []) or []:
        btype = getattr(block, "type", "")
        if btype == "text":
            text_parts.append(getattr(block, "text", "") or "")
        elif btype == "web_search_tool_result":
            content = getattr(block, "content", None)
            if isinstance(content, list):
                for item in content:
                    url = getattr(item, "url", None)
                    if url:
                        cited_urls.append(str(url))
            elif hasattr(content, "error_code"):
                web_search_error = str(getattr(content, "error_code", "unknown"))

    full_text = "\n".join(text_parts).strip()
    parsed = _extract_json_payload(full_text) or {}

    out: dict[str, Any] = {
        "cached": False,
        "model": MODEL,
        "stop_reason": getattr(msg, "stop_reason", None),
        "parsed": parsed,
        "cited_urls": cited_urls,
        "web_search_error": web_search_error,
        "usage": {
            "input_tokens": getattr(getattr(msg, "usage", None), "input_tokens", None),
            "output_tokens": getattr(getattr(msg, "usage", None), "output_tokens", None),
        },
    }
    p.write_text(json.dumps(out, indent=2, default=str), encoding="utf-8")
    return out
