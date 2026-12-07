"""Stage 1d Marketcheck vocabulary runner (D61, after preflight).

For each EPA make with families, fetch Marketcheck's model
vocabulary once via the Taxonomy Facets endpoint confirmed in
the preflight commit (1023aaf):

  GET https://api.marketcheck.com/v2/specs/car/terms
  query: api_key, field=model, make=<slug>
  response: {"model": [name, ...]}

Soft cap: --max-calls (default 20) stops the run early so a
daily batch stays inside the 20/day pace. The shared
Marketcheck budget counter at outputs/budget/marketcheck.json
(25/day, 400/month) is the hard stop; a cache hit never
reserves.

Per-make raw response saves to
outputs/seed/marketcheck/terms_<slug>.json (gitignored). URL
is never logged (api_key is a query parameter); only
endpoint path, slug and status print.

Classification per family (writes
outputs/seed/review/family_marketcheck.csv):
  - exact      : family's base_model norm equals a Marketcheck
                 model norm for the same make
  - aliased    : a vpic_alias Max recorded for the family
                 equals a Marketcheck model norm
  - unmatched  : neither hit

Run (after Max's go-ahead in the session):
  .venv/Scripts/python.exe -m scripts.seed.marketcheck_vocab --live
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from spikes.spike_3.budget import status, try_reserve  # type: ignore
from spikes.spike_3.common import load_web_env  # type: ignore

HOST = "api.marketcheck.com"
PATH = "/v2/specs/car/terms"
USER_AGENT = "DreamGarage-seed-marketcheck/0.1"

MC_DIR = ROOT / "outputs" / "seed" / "marketcheck"
MAKES_PROBE = MC_DIR / "makes.json"
FAMILIES_CSV = ROOT / "outputs" / "seed" / "families_final.csv"
ALIASES_CSV = ROOT / "outputs" / "seed" / "review" / "vpic_family_aliases.csv"
OUT_CSV = ROOT / "outputs" / "seed" / "review" / "family_marketcheck.csv"
OUT_SUMMARY = ROOT / "outputs" / "seed" / "review" / "family_marketcheck_summary.md"

# Suffixes to strip from an EPA make_display before trying to
# match the Marketcheck taxonomy, so "McLaren Automotive" and
# "INEOS Automotive" resolve to MC's shorter "McLaren" and
# "INEOS" entries.
_EPA_SUFFIX_STRIPS = (
    " Automotive", " Automobile", " LLC", " Ltd",
    " Performance", " Motors",
)

_NON_ALNUM = re.compile(r"[^A-Z0-9]+")


def norm(s: str) -> str:
    return _NON_ALNUM.sub("", (s or "").upper())


def slug(make_display: str) -> str:
    """URL-safe filename slug for a Marketcheck make name. Case
    is preserved in the filter value itself (see
    `resolve_make()`); this is only for `terms_<slug>.json`."""
    s = (make_display or "").strip().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s)
    return re.sub(r"_+", "_", s).strip("_")


def _norm_name(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def load_marketcheck_makes() -> list[str]:
    """Return the canonical Marketcheck make names (from the
    one-shot probe). Empty list if the probe hasn't run."""
    if not MAKES_PROBE.exists():
        return []
    try:
        d = json.loads(MAKES_PROBE.read_text(encoding="utf-8"))
    except Exception:
        return []
    if isinstance(d, dict) and isinstance(d.get("make"), list):
        return [str(x) for x in d["make"]]
    return []


def resolve_make(
    make_display: str, mc_makes: list[str],
) -> str | None:
    """Return Marketcheck's canonical make string (to be used
    verbatim in `make=<string>`) matching this EPA display
    name, or None if Marketcheck's taxonomy doesn't carry this
    make. Normalized compare; falls back to a suffix-stripped
    EPA name so 'McLaren Automotive' -> 'McLaren', 'INEOS
    Automotive' -> 'INEOS'."""
    mc_idx = {_norm_name(m): m for m in mc_makes}
    norm = _norm_name(make_display)
    if norm in mc_idx:
        return mc_idx[norm]
    for suf in _EPA_SUFFIX_STRIPS:
        if (make_display or "").lower().endswith(suf.lower()):
            trimmed = make_display[: -len(suf)].strip()
            n = _norm_name(trimmed)
            if n in mc_idx:
                return mc_idx[n]
    return None


def masked_log(slug_: str, status_: int | str, extra: str = "") -> None:
    print(f"[marketcheck] {PATH} make={slug_} status={status_}"
          + (" " + extra if extra else ""))


# Taxonomy Facets pagination: `field=model|0|1000` asks for the
# first 1000 unique model names. The preflight commit used the
# bare `field=model` form and the response capped at 20 (the
# facet's default page size), which falsely marked many
# families unmatched for mega-makes (BMW, Chevrolet, MB, etc.).
# A cache that returned exactly 20 names is treated as stale
# in load-cache below and re-fetched on the next --live run.
MODEL_FIELD_SPEC = "model|0|1000"


def build_url(api_key: str, make_value: str) -> str:
    """`make_value` is Marketcheck's canonical make string
    (e.g. 'Alfa Romeo', 'Mercedes-Benz', 'INEOS') and is
    URL-encoded by `urlencode`."""
    q = urllib.parse.urlencode({
        "api_key": api_key, "field": MODEL_FIELD_SPEC,
        "make": make_value,
    })
    return f"https://{HOST}{PATH}?{q}"


def cache_path(make_slug: str) -> Path:
    return MC_DIR / f"terms_{make_slug}.json"


def fetch_one(api_key: str, make_slug: str) -> tuple[int, dict | list | None]:
    req = urllib.request.Request(
        build_url(api_key, make_slug),
        headers={"Accept": "application/json",
                 "User-Agent": USER_AGENT},
    )
    attempt = 0
    while True:
        attempt += 1
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = resp.read()
                try:
                    data = json.loads(body.decode("utf-8")) if body else None
                except Exception:
                    data = None
                return resp.status, data
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt == 1:
                retry = int(dict(e.headers or {}).get("Retry-After") or "5")
                masked_log(make_slug, 429, f"retry in {retry}s")
                time.sleep(min(retry, 30))
                continue
            return e.code, None
        except Exception as ex:
            masked_log(make_slug, "fetch_error",
                       f"class={type(ex).__name__}")
            return -1, None


def load_make_list() -> list[tuple[str, str]]:
    """Return [(make_norm, make_display), ...] sorted by make_norm
    from families_final.csv."""
    out: dict[str, str] = {}
    with open(FAMILIES_CSV, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            out.setdefault(r["make_norm"], r["make_display"])
    return sorted(out.items())


def load_aliases_by_fam() -> dict[tuple[str, str], list[str]]:
    out: dict[tuple[str, str], list[str]] = {}
    if not ALIASES_CSV.exists():
        return out
    with open(ALIASES_CSV, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            key = (r["make_norm"], r["base_model"])
            a = (r.get("vpic_alias") or "").strip()
            if a:
                out.setdefault(key, []).append(a)
    return out


def extract_models(data) -> list[str]:
    """Taxonomy Facets response is {model: [name, ...]}; be
    tolerant of either a dict with key 'model' or a bare list."""
    if isinstance(data, dict):
        v = data.get("model")
        if isinstance(v, list):
            return [str(x) for x in v]
    if isinstance(data, list):
        return [str(x) for x in data]
    return []


def classify_families(
    make_norm: str, make_slug: str, mc_models: list[str],
    fams_for_make: list[dict],
    aliases_by_fam: dict[tuple[str, str], list[str]],
) -> list[dict]:
    mc_norm = {norm(m): m for m in mc_models}
    rows: list[dict] = []
    for f in fams_for_make:
        key = (f["make_norm"], f["base_model"])
        bm_norm = norm(f["base_model"])
        als = aliases_by_fam.get(key, [])
        matched_mc = None
        status_ = "unmatched"
        if bm_norm and bm_norm in mc_norm:
            matched_mc = mc_norm[bm_norm]
            status_ = "exact"
        else:
            for a in als:
                an = norm(a)
                if an and an in mc_norm:
                    matched_mc = mc_norm[an]
                    status_ = "aliased"
                    break
        rows.append({
            "make_norm": make_norm,
            "make_slug_marketcheck": make_slug,
            "family": f["base_model"],
            "row_count": f["row_count"],
            "year_min": f["year_min"],
            "year_max": f["year_max"],
            "mc_models_count": len(mc_models),
            "status": status_,
            "mc_match_name": matched_mc or "",
            "aliases_tried": "; ".join(als),
        })
    return rows


def write_csv(rows: list[dict]) -> None:
    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_CSV, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "make_norm", "make_slug_marketcheck", "family",
            "row_count", "year_min", "year_max",
            "mc_models_count", "status", "mc_match_name",
            "aliases_tried",
        ])
        w.writeheader()
        for r in rows:
            w.writerow(r)


def write_summary(
    rows: list[dict], processed: list[str], skipped: list[str],
    fetched_now: list[str], from_cache: list[str],
    http_errors: list[tuple[str, int]],
    not_in_mc: list[str] | None = None,
) -> None:
    not_in_mc = not_in_mc or []
    OUT_SUMMARY.parent.mkdir(parents=True, exist_ok=True)
    per_make_status: dict[str, dict[str, int]] = {}
    not_in_mc_set = set(not_in_mc)
    for r in rows:
        d = per_make_status.setdefault(r["make_norm"], {
            "exact": 0, "aliased": 0, "unmatched": 0,
            "total": 0, "mc_models": 0, "truncated": False,
            "not_in_mc": False,
            "mc_name": r["make_slug_marketcheck"],
        })
        d[r["status"]] += 1
        d["total"] += 1
        d["mc_models"] = r["mc_models_count"]
        if r["make_norm"] in not_in_mc_set:
            d["not_in_mc"] = True
        if r["mc_models_count"] == 20 and not d["not_in_mc"]:
            d["truncated"] = True
    lines: list[str] = []
    lines.append("# Family vs. Marketcheck vocabulary (Stage 1d)")
    lines.append("")
    lines.append(
        "Classifies each family under a processed make against "
        "Marketcheck's Taxonomy Facets (`field=model`, filtered "
        "by that make). Not all makes processed yet; this file "
        "updates as more batches run."
    )
    lines.append("")
    lines.append(
        f"Processed makes this session: **{len(processed)}** "
        f"(fetched now: {len(fetched_now)}; "
        f"from cache: {len(from_cache)}). "
        f"Not yet processed: **{len(skipped)}**. "
        f"Confirmed not in Marketcheck (no call fired): "
        f"**{len(not_in_mc)}**."
    )
    lines.append("")
    if not_in_mc:
        lines.append(
            "**Not in Marketcheck's taxonomy** (from the "
            "authoritative make list fetched via "
            "`field=make|0|1000` and cached at "
            "`outputs/seed/marketcheck/makes.json`; the 66 "
            "canonical make names do not include these): "
            + ", ".join(not_in_mc) + "."
        )
        lines.append("")
    if http_errors:
        lines.append("HTTP errors this session:")
        for sl, code in http_errors:
            lines.append(f"- {sl}: HTTP {code}")
        lines.append("")
    truncated_makes = sorted(
        mk for mk, d in per_make_status.items() if d["truncated"]
    )
    if truncated_makes:
        lines.append(
            f"Truncated caches (facet returned exactly 20 "
            f"model names; refetched next --live run with "
            f"`field={MODEL_FIELD_SPEC}`): "
            f"**{', '.join(truncated_makes)}**."
        )
        lines.append("")
    lines.append("| make | mc name | mc models | exact | aliased | unmatched | total families | note |")
    lines.append("|---|---|---|---|---|---|---|---|")
    for mk in sorted(per_make_status):
        d = per_make_status[mk]
        if d["not_in_mc"]:
            note = "not in Marketcheck"
        elif d["truncated"]:
            note = "truncated; refetch"
        else:
            note = ""
        mc_name = d.get("mc_name", "") or ""
        if d["not_in_mc"]:
            mc_name = "-"
        lines.append(
            f"| {mk} | {mc_name} | {d['mc_models']} | {d['exact']} | "
            f"{d['aliased']} | {d['unmatched']} | {d['total']} | "
            f"{note} |"
        )
    lines.append("")
    lines.append(
        "Not-yet-processed makes (next batch): "
        + (", ".join(skipped) if skipped else "none") + "."
    )
    OUT_SUMMARY.write_text("\n".join(lines) + "\n",
                            encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true",
                    help="fire live calls; counts against the "
                         "Marketcheck budget")
    ap.add_argument("--max-calls", type=int, default=20,
                    help="soft cap on calls this run "
                         "(default 20, matches the Stage 1d "
                         "daily pace)")
    args = ap.parse_args()

    env = load_web_env()
    key = env.get("MARKETCHECK_API_KEY")

    print(f"budget (before): {status('marketcheck')}")

    makes = load_make_list()
    all_fams = []
    with open(FAMILIES_CSV, encoding="utf-8", newline="") as f:
        all_fams = list(csv.DictReader(f))
    fams_by_make: dict[str, list[dict]] = {}
    for f in all_fams:
        fams_by_make.setdefault(f["make_norm"], []).append(f)
    aliases = load_aliases_by_fam()

    MC_DIR.mkdir(parents=True, exist_ok=True)
    mc_makes = load_marketcheck_makes()
    if not mc_makes:
        print("outputs/seed/marketcheck/makes.json not found; "
              "run scripts.seed.marketcheck_make_probe first.",
              file=sys.stderr)
        return 1

    all_rows: list[dict] = []
    processed: list[str] = []
    skipped: list[str] = []
    not_in_mc: list[str] = []
    fetched_now: list[str] = []
    from_cache: list[str] = []
    http_errors: list[tuple[str, int]] = []
    calls_made = 0

    for make_norm, make_disp in makes:
        mc_make = resolve_make(make_disp, mc_makes)
        if mc_make is None:
            not_in_mc.append(make_norm)
            # Record a vocabulary of [] so every family under
            # this make lands as unmatched with a clear reason.
            all_rows.extend(classify_families(
                make_norm, "<not-in-marketcheck>", [],
                fams_by_make.get(make_norm, []), aliases,
            ))
            continue

        make_slug_ = slug(mc_make)
        p = cache_path(make_slug_)
        mc_models: list[str] | None = None

        if p.exists():
            try:
                mc_models = extract_models(
                    json.loads(p.read_text(encoding="utf-8"))
                )
                # Treat an exactly-20 response as stale (the
                # preflight-era bare `field=model` capped at
                # 20).
                if len(mc_models) == 20:
                    if args.live:
                        mc_models = None
                if mc_models is not None:
                    from_cache.append(make_norm)
            except Exception:
                mc_models = None

        if mc_models is None:
            if not args.live:
                skipped.append(make_norm)
                continue
            if calls_made >= args.max_calls:
                skipped.append(make_norm)
                continue
            if not key:
                print("MARKETCHECK_API_KEY missing; stopping.",
                      file=sys.stderr)
                break
            ok, msg = try_reserve("marketcheck")
            if not ok:
                print(f"budget refused: {msg}; stopping batch.",
                      file=sys.stderr)
                break
            http_status, data = fetch_one(key, mc_make)
            calls_made += 1
            masked_log(mc_make, http_status)
            if http_status != 200 or data is None:
                http_errors.append((mc_make, http_status))
                p.write_text(json.dumps({"model": [],
                                          "_http": http_status}),
                             encoding="utf-8")
                mc_models = []
            else:
                p.write_text(json.dumps(data, indent=2),
                             encoding="utf-8")
                mc_models = extract_models(data)
            fetched_now.append(make_norm)
            time.sleep(1.0)

        processed.append(make_norm)
        all_rows.extend(classify_families(
            make_norm, mc_make, mc_models,
            fams_by_make.get(make_norm, []),
            aliases,
        ))

    # Build family-row output restricted to processed makes.
    write_csv(all_rows)
    write_summary(all_rows, processed, skipped, fetched_now,
                  from_cache, http_errors, not_in_mc)

    print(f"makes processed: {len(processed)} "
          f"(fetched now: {len(fetched_now)}, "
          f"from cache: {len(from_cache)})")
    print(f"not in Marketcheck (no call fired): "
          f"{len(not_in_mc)}")
    print(f"makes left for later batches: {len(skipped)}")
    print(f"calls made this run: {calls_made}")
    print(f"budget (after):  {status('marketcheck')}")
    print(f"wrote {OUT_CSV.relative_to(ROOT)}")
    print(f"wrote {OUT_SUMMARY.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
