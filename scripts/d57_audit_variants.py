"""D57 variant audit (read-only, no AI, no Marketcheck).

Lists every catalog variant whose horsepower provenance is
`ai_web_estimate` or whose `check_me` is true, then re-runs EPA
fueleconomy.gov menu/options for (year, make, model_family) and
reports the EPA candidates' displacement + cylinders. A row is
flagged `conflict=true` when none of the EPA candidates matches the
stored (cylinders, displacement) within 0.2 L.

Reads: Supabase variants + generations via SUPABASE_URL +
SUPABASE_KEY from the root `.env`; EPA fueleconomy.gov XML (free,
no key). Writes: `docs/research/d57-variant-audit.md`. No row is
changed; no live AI call is made.

Usage:
    python -m scripts.d57_audit_variants            # writes the report
    python -m scripts.d57_audit_variants --stdout   # also prints the table

Credentials are loaded via python-dotenv and NEVER logged. The HTTP
layer prints endpoint + status only; URLs with keys are masked.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit

import requests  # type: ignore

REPO_ROOT = Path(__file__).resolve().parents[1]
ROOT_ENV = REPO_ROOT / ".env"
WEB_ENV_LOCAL = REPO_ROOT / "web" / ".env.local"
REPORT_FILE = REPO_ROOT / "docs" / "research" / "d57-variant-audit.md"

USER_AGENT = "DreamGarage-audit/0.1"
EPA_BASE = "https://www.fueleconomy.gov/ws/rest"
EPA_PAUSE_SEC = 0.3
DISPL_TOLERANCE_L = 0.2


def mask_url(url: str) -> str:
    try:
        s = urlsplit(url)
        return f"{s.scheme}://{s.hostname}{s.path}"
    except Exception:
        return "<redacted-url>"


def load_env() -> dict[str, str | None]:
    try:
        from dotenv import load_dotenv  # type: ignore
    except Exception as e:
        raise SystemExit(
            "python-dotenv is required. Install it in .venv: pip install python-dotenv"
        ) from e
    # Root `.env` first (per CLAUDE.md), then `web/.env.local` as a
    # fallback (Spike 3b stored SUPABASE_URL / SUPABASE_KEY there).
    # Values are never printed; dotenv just promotes them into env.
    if ROOT_ENV.exists():
        load_dotenv(ROOT_ENV, override=False)
    if WEB_ENV_LOCAL.exists():
        load_dotenv(WEB_ENV_LOCAL, override=False)
    out: dict[str, str | None] = {}
    for name in ("SUPABASE_URL", "SUPABASE_KEY"):
        v = os.environ.get(name)
        out[name] = v if v else None
    return out


def supabase_client():
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_KEY")
    if not url or not key:
        raise SystemExit("SUPABASE_URL or SUPABASE_KEY missing (expected in root .env).")
    from supabase import create_client  # type: ignore
    return create_client(url, key)


def fetch_flagged_variants(sb) -> list[dict[str, Any]]:
    """Every variant we want to audit: hp source=ai_web_estimate OR check_me true."""
    rows: list[dict[str, Any]] = []
    cols = ("id, generation_id, year, trim, body, drivetrain, displacement_l, "
            "cylinders, horsepower, engine, transmissions_available, provenance")
    # Two queries, union by id (Supabase REST or_() on nested jsonb paths is
    # fiddly; two filtered calls + a set is simpler and keeps this read-only).
    for filt in (
        {"column": "provenance->horsepower->>source", "op": "eq", "value": "ai_web_estimate"},
        {"column": "provenance->horsepower->>check_me", "op": "eq", "value": "true"},
    ):
        resp = sb.table("variants").select(cols).filter(
            filt["column"], filt["op"], filt["value"]
        ).execute()
        rows.extend(resp.data or [])
    # De-dup by id, keep order stable.
    seen: set[int] = set()
    uniq: list[dict[str, Any]] = []
    for r in rows:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        uniq.append(r)
    return uniq


def fetch_generations(sb, gen_ids: list[int]) -> dict[int, dict[str, Any]]:
    if not gen_ids:
        return {}
    resp = sb.table("generations").select(
        "id, make, model_family, generation_code, generation_name"
    ).in_("id", gen_ids).execute()
    return {r["id"]: r for r in (resp.data or [])}


@dataclass
class EpaCandidate:
    option_id: str
    option_text: str
    cylinders: int | None
    displ: float | None
    trany: str
    source_model: str   # EPA model name this candidate came from (e.g. "Cayman S")


@dataclass
class EpaResult:
    candidates: list[EpaCandidate]
    models_tried: list[str]
    models_used: list[str]   # EPA model names that actually returned options


def _get_xml(url: str) -> ET.Element:
    print(f"  GET {mask_url(url)}", file=sys.stderr)
    r = requests.get(url, headers={"Accept": "application/xml", "User-Agent": USER_AGENT}, timeout=20)
    print(f"    -> status {r.status_code}", file=sys.stderr)
    r.raise_for_status()
    time.sleep(EPA_PAUSE_SEC)
    return ET.fromstring(r.text)


def _list_options(year: int, make: str, model: str) -> list[tuple[str, str]]:
    """GET /vehicle/menu/options -> list of (value, text)."""
    url = f"{EPA_BASE}/vehicle/menu/options?year={year}&make={quote(make)}&model={quote(model)}"
    try:
        root = _get_xml(url)
    except Exception as e:
        print(f"    ! options failed for '{model}': {e}", file=sys.stderr)
        return []
    out: list[tuple[str, str]] = []
    for item in root.findall("menuItem"):
        v = (item.findtext("value") or "").strip()
        t = (item.findtext("text") or "").strip()
        if v:
            out.append((v, t))
    return out


def _list_models(year: int, make: str) -> list[str]:
    """GET /vehicle/menu/model -> list of EPA model-name strings for the year/make."""
    url = f"{EPA_BASE}/vehicle/menu/model?year={year}&make={quote(make)}"
    try:
        root = _get_xml(url)
    except Exception as e:
        print(f"    ! model list failed: {e}", file=sys.stderr)
        return []
    out: list[str] = []
    for item in root.findall("menuItem"):
        v = (item.findtext("value") or "").strip() or (item.findtext("text") or "").strip()
        if v:
            out.append(v)
    return out


# Ports of web/src/lib/epa/fueleconomy.ts: tokenize, pickModelVariants,
# gatherOptions. Same drivetrain filter rules.
def _tokenize(s: str) -> list[str]:
    return [t for t in re.split(r"[^a-z0-9]+", s.lower()) if t]


def _drivetrain_hint_kind(s: str | None) -> str:
    if not s:
        return ""
    t = s.strip().lower()
    if re.search(r"\b(awd|4wd|4x4|4\s*wheel|all\s*wheel|part.?time)\b", t): return "awd"
    if re.search(r"\b(fwd|front|front.?wheel)\b", t): return "fwd"
    if re.search(r"\b(rwd|rear|rear.?wheel|2wd|2\s*wheel)\b", t): return "rwd"
    return ""


def _candidate_contradicts_drivetrain(words: list[str], hint: str) -> bool:
    if not hint: return False
    has = lambda t: t in words
    is2wd = has("2wd") or has("rwd") or has("fwd") or has("rear") or has("front")
    is4wd = has("4wd") or has("4x4") or has("awd") or has("all")
    if hint == "awd": return is2wd and not is4wd
    if hint == "rwd": return is4wd or has("fwd") or has("front")
    if hint == "fwd": return is4wd or has("rwd") or has("rear")
    return False


def pick_model_variants(
    decoded: str, candidates: list[str], trim: str | None, drivetrain_hint: str | None,
) -> list[str]:
    family_words = _tokenize(decoded)
    family_glued = re.sub(r"[^a-z0-9]+", "", decoded.lower())
    trim_words = _tokenize(trim) if trim else []
    if not family_words and not trim_words:
        return []
    d_hint = _drivetrain_hint_kind(drivetrain_hint)
    trim_matches: list[str] = []
    family_matches: list[str] = []
    for c in candidates:
        c_norm = c.strip().lower()
        if not c_norm or c_norm == decoded.strip().lower():
            continue
        words = _tokenize(c)
        if not words:
            continue
        if _candidate_contradicts_drivetrain(words, d_hint):
            continue
        if trim_words and all(w in words for w in trim_words):
            trim_matches.append(c)
            continue
        if family_words and (
            all(w in words for w in family_words)
            or (family_glued and family_glued in words)
        ):
            family_matches.append(c)
    return trim_matches if trim_matches else family_matches


MODEL_VARIANT_CAP = 8


def gather_options(
    year: int, make: str, model: str, trim: str | None, drivetrain_hint: str | None,
) -> tuple[list[tuple[str, str, str]], list[str], list[str]]:
    """Return (options, models_tried, models_used). Each option tuple is
    (value, text, source_model) so the audit can tag each EPA candidate
    with the model name it came from. Mirrors gatherOptions in TS."""
    models_tried = [model]
    direct = _list_options(year, make, model)
    if direct:
        return [(v, t, model) for v, t in direct], models_tried, [model]
    variants = pick_model_variants(model, _list_models(year, make), trim, drivetrain_hint)[:MODEL_VARIANT_CAP]
    merged: list[tuple[str, str, str]] = []
    seen: set[str] = set()
    models_used: list[str] = []
    for v in variants:
        models_tried.append(v)
        opts = _list_options(year, make, v)
        if not opts:
            continue
        for value, text in opts:
            if value not in seen:
                seen.add(value)
                merged.append((value, text, v))
        models_used.append(v)
    return merged, models_tried, models_used


def epa_lookup(year: int, make: str, model_family: str, trim: str | None, drivetrain: str | None) -> EpaResult:
    opts, models_tried, models_used = gather_options(year, make, model_family, trim, drivetrain)
    cands: list[EpaCandidate] = []
    for value, text, src_model in opts:
        try:
            vroot = _get_xml(f"{EPA_BASE}/vehicle/{value}")
        except Exception as e:
            print(f"    ! skip {value}: {e}", file=sys.stderr)
            continue
        def tag(n: str) -> str | None:
            el = vroot.find(n)
            return el.text.strip() if el is not None and el.text else None
        cyl_raw = tag("cylinders")
        displ_raw = tag("displ")
        cands.append(EpaCandidate(
            option_id=value, option_text=text,
            cylinders=int(cyl_raw) if cyl_raw and cyl_raw.isdigit() else None,
            displ=float(displ_raw) if displ_raw else None,
            trany=tag("trany") or "",
            source_model=src_model,
        ))
    return EpaResult(candidates=cands, models_tried=models_tried, models_used=models_used)


def verdict(
    stored_cyl: int | None, stored_displ: float | None, cands: list[EpaCandidate]
) -> str:
    """Possible verdicts:

      - `unchecked` — EPA returned no candidates at all.
      - `no_stored_engine` — EPA has candidates but neither stored cyl nor displ
        is recorded, so there is nothing to compare against (backfill candidate
        via `variant_corrections`, later item).
      - `partial` — only one of (cyl, displ) is stored and it matches at least
        one EPA candidate (also a backfill candidate for the missing field).
      - `match` — both cyl and displ are stored and at least one EPA candidate
        matches them within 0.2 L.
      - `conflict` — both cyl and displ are stored but no EPA candidate matches.
    """
    if not cands:
        return "unchecked"
    if stored_cyl is None and stored_displ is None:
        return "no_stored_engine"

    only_cyl = stored_cyl is not None and stored_displ is None
    only_displ = stored_cyl is None and stored_displ is not None

    for c in cands:
        if c.cylinders is None and c.displ is None:
            continue
        cyl_ok = (stored_cyl is None) or (c.cylinders is not None and c.cylinders == stored_cyl)
        displ_ok = (stored_displ is None) or (
            c.displ is not None and abs(c.displ - float(stored_displ)) <= DISPL_TOLERANCE_L
        )
        if cyl_ok and displ_ok:
            return "partial" if (only_cyl or only_displ) else "match"
    return "conflict"


def format_md(variants: list[dict[str, Any]], gens: dict[int, dict[str, Any]],
              epa_by_vid: dict[int, EpaResult]) -> str:
    lines: list[str] = []
    lines.append("# D57 variant audit")
    lines.append("")
    lines.append("Read-only audit of catalog variants whose horsepower provenance is "
                 "`ai_web_estimate` or whose `check_me` is true. For each row, EPA "
                 "fueleconomy.gov is queried using the same model-name resolution as "
                 "intake (direct match first, then `/menu/model` + `pickModelVariants` "
                 "with trim and drivetrain filters). The candidates' displacement and "
                 "cylinders are compared to what the catalog stores. Verdicts:")
    lines.append("")
    lines.append("- `match` — both cyl and displ stored; at least one EPA candidate matches within 0.2 L.")
    lines.append("- `partial` — only one of (cyl, displ) stored and it matches an EPA candidate. The missing field is a backfill candidate from EPA via `variant_corrections` (later item, not this commit).")
    lines.append("- `no_stored_engine` — neither cyl nor displ stored; nothing to compare. Backfill candidate from EPA via `variant_corrections` (later item, not this commit).")
    lines.append("- `conflict` — both cyl and displ stored but no EPA candidate matches.")
    lines.append("- `unchecked` — EPA returned no candidates even after trying every matching model name.")
    lines.append("")
    counts = {k: sum(1 for v in variants if v.get("_verdict") == k)
              for k in ("match", "partial", "no_stored_engine", "conflict", "unchecked")}
    lines.append(f"- Variants scanned: {len(variants)}")
    for k in ("match", "partial", "no_stored_engine", "conflict", "unchecked"):
        lines.append(f"- `{k}`: {counts[k]}")
    lines.append("")
    lines.append("Written by `scripts/d57_audit_variants.py`. No row was changed; no "
                 "live AI call was made.")
    lines.append("")
    lines.append("## Flagged variants")
    lines.append("")
    lines.append("| id | gen | year | make | family | stored trim | stored engine | cyl | displ L | hp | hp src | verdict | EPA model used |")
    lines.append("|----|-----|------|------|--------|-------------|---------------|-----|---------|----|--------|---------|----------------|")
    for v in variants:
        g = gens.get(v["generation_id"], {})
        hp_src = (((v.get("provenance") or {}).get("horsepower") or {}).get("source") or "-")
        res = epa_by_vid.get(v["id"])
        used = ", ".join(res.models_used) if res and res.models_used else "-"
        lines.append(
            f"| {v['id']} | {v['generation_id']} | {v['year']} | {g.get('make','-')} | "
            f"{g.get('model_family','-')} | {v.get('trim') or '-'} | "
            f"{(v.get('engine') or '-')} | {v.get('cylinders') if v.get('cylinders') is not None else '-'} | "
            f"{v.get('displacement_l') if v.get('displacement_l') is not None else '-'} | "
            f"{v.get('horsepower') if v.get('horsepower') is not None else '-'} | "
            f"{hp_src} | {v.get('_verdict','-')} | {used} |"
        )
    lines.append("")
    lines.append("## EPA candidates per variant")
    lines.append("")
    for v in variants:
        g = gens.get(v["generation_id"], {})
        res = epa_by_vid.get(v["id"])
        header = (f"### variant {v['id']} — {g.get('make','-')} {g.get('model_family','-')} "
                  f"{v['year']} (stored: cyl {v.get('cylinders','-')}, "
                  f"displ {v.get('displacement_l','-')}L, hp {v.get('horsepower','-')})")
        lines.append(header)
        lines.append("")
        if res is None:
            lines.append("_No generation row._")
            lines.append("")
            continue
        lines.append(f"- EPA model names tried: {', '.join(f'`{n}`' for n in res.models_tried) if res.models_tried else '-'}")
        lines.append(f"- EPA model names that returned options: {', '.join(f'`{n}`' for n in res.models_used) if res.models_used else '-'}")
        lines.append("")
        if not res.candidates:
            lines.append("_Still no EPA candidates after trying every matched variant._")
            lines.append("")
            continue
        lines.append("| epa id | option text | cyl | displ L | trany |")
        lines.append("|--------|-------------|-----|---------|-------|")
        for c in res.candidates:
            lines.append(f"| {c.option_id} | {c.option_text} | "
                         f"{c.cylinders if c.cylinders is not None else '-'} | "
                         f"{c.displ if c.displ is not None else '-'} | {c.trany or '-'} |")
        lines.append("")

    lines.append("## Backfill candidates — REFERENCE ONLY\n")
    lines.append(
        "Reference only: we're pivoting to a seeded catalog, so this backfill "
        "is not going to run. Kept in the report so the EPA-sourced answers we "
        "already looked up stay visible. Each row below lists EPA candidates "
        "whose source EPA model name is in the same family as the catalog row "
        "(a `Cayman` row is not listed against `Boxster S` candidates even "
        "though `pickModelVariants` pulled them into the probe pool).\n"
    )
    lines.append("| id | year | make | family | missing field(s) | EPA source | notes |")
    lines.append("|----|------|------|--------|------------------|-----------|-------|")
    for v in variants:
        g = gens.get(v["generation_id"], {})
        res = epa_by_vid.get(v["id"])
        if res is None or not res.candidates:
            continue

        # Same-family filter: an EPA candidate is relevant to this
        # catalog row only when its source EPA model name tokenises to
        # include the catalog family's tokens (or the family glued).
        family = g.get("model_family") or ""
        fam_words = _tokenize(family)
        fam_glued = re.sub(r"[^a-z0-9]+", "", family.lower())
        def in_family(cand: EpaCandidate) -> bool:
            words = _tokenize(cand.source_model)
            if fam_words and all(w in words for w in fam_words): return True
            if fam_glued and fam_glued in words: return True
            return False
        fam_cands = [c for c in res.candidates if in_family(c)]
        if not fam_cands:
            continue

        missing: list[str] = []
        if v.get("cylinders") is None:
            missing.append("cylinders")
        if v.get("displacement_l") is None:
            missing.append("displacement_l")
        prov = v.get("provenance") or {}
        trans_prov = prov.get("transmissions_available") or {}
        trans_source = trans_prov.get("source")
        if (not v.get("transmissions_available")) and any(c.trany for c in fam_cands) and trans_source != "epa":
            missing.append("transmissions_available")
        if not missing:
            continue
        epa_ids = ", ".join(c.option_id for c in fam_cands[:4])
        note = ""
        if v["id"] == 59:
            note = "transmissions only (engine already corrected in migration 0007)"
        lines.append(
            f"| {v['id']} | {v['year']} | {g.get('make','-')} | {family or '-'} | "
            f"{', '.join(missing)} | EPA ids {epa_ids} | {note} |"
        )
    lines.append("")

    lines.append(APPENDIX_CAYMAN_S)
    return "\n".join(lines) + "\n"


APPENDIX_CAYMAN_S = """## Appendix: `pickModelVariants` trim-match behaviour (2006 Cayman S)

Report only, no fix.

### What intake would do for a 2006 Porsche Cayman S paste

Call site: `web/src/lib/pipeline/intake.ts` -> `collectTransmissions` / `pickBestVehicle` -> `gatherOptions` in `web/src/lib/epa/fueleconomy.ts:290`.

For (year=2006, make=`PORSCHE`, model=`Cayman`, trim=`S`, drivetrainHint=`rwd`):

1. Direct probe: `listOptions(2006, "PORSCHE", "Cayman")` returns `[]` (EPA files 2006 Caymans under `Cayman S`, not `Cayman`).
2. Fallback: `listModels(2006, "PORSCHE")` returns EPA's full 2006 Porsche catalog. The 2006 Cayman audit showed these candidates survive the drivetrain filter: `Boxster S`, `Carrera 2 S Cabriolet`, `Carrera 2 S Coupe`, `Carrera 4 S Cabriolet`, `Carrera 4 S Coupe`, `Cayenne S`, `Cayman S`.
3. `pickModelVariants("Cayman", candidates, "S", "rwd")` runs (fueleconomy.ts:260).

### The exact code path

Inside `pickModelVariants`, the loop at `fueleconomy.ts:271-286`:

```ts
const trimMatch = trimWords.length > 0 && trimWords.every((w) => words.includes(w));
if (trimMatch) { trimMatches.push(c); continue; }

const familyMatch = familyWords.length > 0 && (
  familyWords.every((w) => words.includes(w)) ||
  (familyGlued.length > 0 && words.includes(familyGlued))
);
if (familyMatch) familyMatches.push(c);
```

Then at `fueleconomy.ts:287`:

```ts
return trimMatches.length > 0 ? trimMatches : familyMatches;
```

With `trim="S"`, `trimWords=["s"]`. Every candidate above tokenises to a list that contains `"s"` (`Boxster S` -> `["boxster","s"]`, `Cayenne S` -> `["cayenne","s"]`, etc.). Every single one is pushed into `trimMatches` **before** the family check runs. Because `trimMatches` is non-empty, the family-match branch is discarded entirely.

**Model family is NOT required when a trim match is found.** For a single-letter / common-letter trim like `S`, `R`, or `GT`, every `Boxster S` / `Carrera S` / `Cayenne S` beats the family filter and goes into the merged option pool.

### Can a non-Cayman win the final pick?

`pickBestVehicle` scores each candidate by displacement (within 0.05 L: +4, 0.15 L: +3, 0.3 L: +1), cylinders exact (+3), transmission kind (+2), drive kind (+2). The Cayman pick needs to clear two bars: `MIN_CONFIDENT_SCORE = 4` and `top.score > second.score`; otherwise `uncertain=true`.

With real stored engine hints for a 2006 Cayman S (`cyl=6, displ=3.4L`, EPA ids `22673/22674`):
- `Cayman S` 3.4L 6cyl -> +4 (displ-exact) +3 (cyl-match) = **7**
- `Boxster S` 3.2L 6cyl -> +1 (displ-near 0.2L) +3 (cyl-match) = **4**
- `Carrera 2 S Coupe` 3.8L 6cyl -> +3 (cyl-match) = **3**
- `Cayenne S` 4.5L V8 -> **0**

Cayman S wins, `tie=false`, `uncertain=false`. Good outcome when engine hints are present.

**With engine hints missing** (vPIC decoded blank cyl/displ, which is the common failure mode for older European cars): every candidate scores 0 on the engine, and any transmission/drive points produce the same score across sibling S-trims in the same drivetrain class. `top.score < MIN_CONFIDENT_SCORE` and probably `top.score === second.score`, so `uncertain=true`. The first option in iteration order becomes `best`, which may well be `Boxster S` 3.2L 6cyl rather than `Cayman S` 3.4L 6cyl. The card renders with an uncertain badge, but the stored displacement / cylinders are still EPA-sourced from a Boxster, not a Cayman.

### Summary

- `pickModelVariants` lets a non-Cayman win the model-name filter stage whenever the trim tokens appear in the non-Cayman name (`"S"` is the worst case).
- The engine scorer in `pickBestVehicle` recovers the correct Cayman S when vPIC supplied cyl + displ.
- The engine scorer CANNOT recover it when vPIC did not supply cyl + displ. A `Boxster S` option can then become `best` with `uncertain=true`.

A fix is out of scope for this commit; options to consider later:
- require a family-token match AND a trim-token match (intersection, not union),
- or give the family match a +2 scoring bonus in `scoreOption`.
"""


def main() -> int:
    ap = argparse.ArgumentParser(description="D57 variant audit (read-only).")
    ap.add_argument("--stdout", action="store_true", help="Also print the report to stdout.")
    args = ap.parse_args()

    env = load_env()
    missing = [k for k, v in env.items() if v is None]
    if missing:
        print("env: " + " ".join(f"{k}={'set' if v else 'MISSING'}" for k, v in env.items()), file=sys.stderr)
        raise SystemExit("Required env missing (see root .env).")
    print("env: " + " ".join(f"{k}={'set' if v else 'MISSING'}" for k, v in env.items()), file=sys.stderr)

    sb = supabase_client()
    print("Fetching flagged variants from Supabase (read-only)...", file=sys.stderr)
    variants = fetch_flagged_variants(sb)
    print(f"  {len(variants)} variants to audit", file=sys.stderr)
    gens = fetch_generations(sb, [v["generation_id"] for v in variants])

    epa_by_vid: dict[int, EpaResult] = {}
    for v in variants:
        g = gens.get(v["generation_id"])
        if not g:
            continue
        print(f"\nEPA replay: variant {v['id']} = {g['make']} {g['model_family']} {v['year']} "
              f"(trim={v.get('trim')!r}, drivetrain={v.get('drivetrain')!r})", file=sys.stderr)
        try:
            res = epa_lookup(v["year"], g["make"], g["model_family"],
                             v.get("trim"), v.get("drivetrain"))
        except Exception as e:
            print(f"  ! EPA failed: {e}", file=sys.stderr)
            res = EpaResult(candidates=[], models_tried=[g["model_family"]], models_used=[])
        epa_by_vid[v["id"]] = res
        v["_verdict"] = verdict(v.get("cylinders"), v.get("displacement_l"), res.candidates)

    REPORT_FILE.parent.mkdir(parents=True, exist_ok=True)
    md = format_md(variants, gens, epa_by_vid)
    REPORT_FILE.write_text(md, encoding="utf-8")
    verdicts = [v.get("_verdict") for v in variants]
    print(f"\nWrote {REPORT_FILE.relative_to(REPO_ROOT)} "
          f"({len(variants)} variants; "
          f"match={verdicts.count('match')} partial={verdicts.count('partial')} "
          f"no_stored_engine={verdicts.count('no_stored_engine')} "
          f"conflict={verdicts.count('conflict')} unchecked={verdicts.count('unchecked')}).", file=sys.stderr)
    if args.stdout:
        print(md)
    return 0


if __name__ == "__main__":
    sys.exit(main())
