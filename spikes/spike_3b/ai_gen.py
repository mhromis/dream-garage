"""Generation identifier using Anthropic + web_search_20250305.

One call per car. For each (year, make, model, trim, engine), ask the
model to return the enthusiast chassis / platform code for the MODEL
(never a shared platform like MEB / MQB / TNGA / CLAR) plus the facelift
phase if one exists. Cites 1-3 URLs.

The key is loaded at runtime from web/.env.local as ANTHROPIC_KEY
(deliberately NOT ANTHROPIC_API_KEY, so the SDK does not fall back to
Claude Code's own billing). Never printed.
"""
from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from typing import Any

from .common import GEN_DIR, ensure_dirs, mask_vin
from ..spike_3.budget import try_reserve

MODEL = "claude-haiku-5-5"
WEB_SEARCH_TOOL_TYPE = "web_search_20250305"
MAX_TOKENS = 2000


SYSTEM = """You identify the generation of a specific car for an enthusiast catalog.

Rules:
- `generation_code` is the model's own chassis / platform / production code as enthusiasts use it (e.g. Porsche Cayman: 987, 981, 982; BMW 3 Series: E46, E90, F30, G20; Mazda Miata: NA, NB, NC, ND; Nissan GT-R: R35; Toyota Land Cruiser: J200, J300; Ford F-150: P415, P552, P702; Toyota Supra: A80, A90).
- NEVER return a shared platform code like MEB, MQB, TNGA or CLAR. Those cover many models. Use the MODEL's own code, or a plain ordinal like "1st gen" / "2nd gen" if no common code exists.
- `phase` holds facelift splits ONLY (e.g. 987.1 vs 987.2, E46 pre-LCI vs LCI, G20 pre-LCI vs LCI, 1997 LS 400 vs 1998 LS 400 facelift). If no facelift split applies, phase is null.
- `year_start` = first model year of this generation. `year_end` = last model year, or null if still in production.
- `generation_name` is a short human label like "987 Cayman" or "E46 3 Series".
- `confidence`: "high" if an enthusiast reference or OEM source explicitly confirms the code; "medium" if inferred from year ranges; "low" if guessing.
- `check_me` = true when confidence < high OR when the car might sit at a facelift boundary year.

Return ONE JSON object only (no prose, no markdown fences). Keep every `note` under 80 characters so the response fits in the token budget:
{"generation_code": "...", "generation_name": "...", "year_start": 2006, "year_end": 2012, "phase": "987.1" or null, "confidence": "high"|"medium"|"low", "check_me": false, "sources": [{"url": "...", "note": "<=80 chars"}], "notes": "<=200 chars"}
"""


def _client():
    key = os.environ.get("ANTHROPIC_KEY") or ""
    if not key:
        raise RuntimeError(
            "ANTHROPIC_KEY is not set. Load it via web/.env.local with python-dotenv."
        )
    from anthropic import Anthropic
    return Anthropic(api_key=key)


def _extract_json(text: str) -> dict | None:
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:
        return None


def _flatten_response(resp) -> tuple[str, list[str], str | None]:
    text_parts: list[str] = []
    citations: list[str] = []
    web_search_error: str | None = None
    for block in resp.content:
        bt = getattr(block, "type", None)
        if bt == "text":
            text_parts.append(block.text or "")
            for c in (getattr(block, "citations", None) or []):
                url = getattr(c, "url", None)
                if url:
                    citations.append(url)
        elif bt == "web_search_tool_result":
            content = getattr(block, "content", None)
            if isinstance(content, dict) and content.get("type") == "web_search_tool_result_error":
                web_search_error = content.get("error_code") or "unknown_error"
            elif isinstance(content, list):
                for r in content:
                    url = getattr(r, "url", None) if not isinstance(r, dict) else r.get("url")
                    if url:
                        citations.append(url)
    return "\n".join(text_parts), citations, web_search_error


def identify(vin: str, year: int, make: str, model: str, trim: str | None,
             engine: str | None = None, *, dry_run: bool = True,
             max_web_search_uses: int = 3) -> dict[str, Any]:
    ensure_dirs(GEN_DIR)
    out_path = GEN_DIR / f"{vin}.json"

    prompt = (
        f"Car: {year} {make} {model}"
        + (f" {trim}" if trim else "")
        + (f" (engine: {engine})" if engine else "")
        + f"\nVIN (masked): {mask_vin(vin)}"
        + "\n\nIdentify its generation. Prefer OEM, press-kit and enthusiast references. "
          "Return JSON only."
    )

    if dry_run:
        return {"dry_run": True, "model": MODEL, "prompt_preview": prompt[:200]}

    ok, reason = try_reserve("anthropic")
    if not ok:
        return {"error": reason}

    cli = _client()
    t0 = time.monotonic()
    resp = cli.messages.create(
        model=MODEL,
        max_tokens=MAX_TOKENS,
        system=SYSTEM,
        messages=[{"role": "user", "content": prompt}],
        tools=[{
            "type": WEB_SEARCH_TOOL_TYPE,
            "name": "web_search",
            "max_uses": max_web_search_uses,
        }],
    )
    elapsed = round(time.monotonic() - t0, 2)
    text, citations, web_err = _flatten_response(resp)
    parsed = _extract_json(text)
    result = {
        "vin_masked": mask_vin(vin),
        "year": year, "make": make, "model": model, "trim": trim, "engine": engine,
        "model_name": MODEL,
        "elapsed_sec": elapsed,
        "stop_reason": getattr(resp, "stop_reason", None),
        "web_search_error": web_err,
        "cited_urls": citations[:10],
        "parsed": parsed,
        "raw_text": text,
        "error": None if parsed else "parse_failure",
    }
    out_path.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
    return result


def available() -> bool:
    return bool(os.environ.get("ANTHROPIC_KEY"))


def unavailable_reason() -> str:
    return "ANTHROPIC_KEY not loaded from web/.env.local"
