# run.py
# CLI entrypoint for the provider coverage spike. In the current commit only
# NHTSA runs for real; paid providers print a not-implemented stub (they land
# in commit 3). --dry-run applies the same dedup as a real run and prints the
# exact calls that would be made, without any HTTP.
#
# NHTSA quirks worth knowing:
#  - The recalls endpoint returns HTTP 400 with body {"Count":0,...} when a
#    known model has no recalls. The body is authoritative, not the status.
#  - vPIC, the model-list endpoint, and the recalls endpoint can each use a
#    DIFFERENT model-name vocabulary for the same (year, make). Example: 2002
#    Mazda recalls are filed under "MIATA", but model-list returns "MIATA MX-5"
#    and vPIC decodes to "MX-5". So the fallback pool mixes model-list entries
#    with tokens pulled from the sample model name itself, and tries them in
#    priority order (capped at 5 attempts) until one returns Count>0.

import argparse
import csv
import json
import logging
import re
from pathlib import Path
from typing import Any

from .clients import autodev, marketcheck, nhtsa, visor
from .config import get_key, have_key
from .sample import SAMPLE_CSV, load_sample, Listing


def _secret_scan() -> None:
    """Grep outputs/ for each provider key's exact value. Prints match counts only.
    Key values are read from env and never printed. Runs after every provider.
    """
    import os
    hits: list[str] = []
    for name in ("VISOR_API_KEY", "AUTODEV_API_KEY", "MARKETCHECK_API_KEY"):
        val = os.environ.get(name, "")
        if not val.strip():
            hits.append(f"{name}: (not set)")
            continue
        count = 0
        if _OUT.exists():
            for p in _OUT.rglob("*"):
                if p.is_file():
                    try:
                        count += p.read_bytes().count(val.encode())
                    except Exception:
                        pass
        marker = " LEAK" if count > 0 else ""
        hits.append(f"{name}: {count} match(es){marker}")
    print("secret scan:", "; ".join(hits))

_REPO_ROOT = Path(__file__).resolve().parents[2]
_OUT = _REPO_ROOT / "outputs"
_RAW = _OUT / "raw"
_RESULTS = _OUT / "results"

_PROVIDERS = ("nhtsa", "autodev", "marketcheck", "visor")
_PAID_KEYS = {
    "autodev": "AUTODEV_API_KEY",
    "marketcheck": "MARKETCHECK_API_KEY",
    "visor": "VISOR_API_KEY",
}

_NHTSA_FIELDS = [
    "vin",
    "sample_year", "sample_make", "sample_model",
    "nhtsa_year", "nhtsa_make", "nhtsa_model", "nhtsa_trim", "nhtsa_body_class",
    "nhtsa_decode_ok", "nhtsa_error_code", "nhtsa_error_text",
    "recall_query_year", "recall_query_make", "recall_query_model",
    "recall_query_source",
    "recall_http_status", "recall_body_count",
    "model_year_recall_count", "model_year_recall_latest_date",
    "recall_outcome",
    "fallback_from_model", "fallback_attempts",
]
_MAX_FALLBACK_ATTEMPTS = 5

_AUTODEV_FIELDS = [
    "vin", "found", "status", "price", "miles", "seller_type", "dealer_name",
    "listing_city", "listing_state", "listing_url",
    "first_seen", "last_seen", "http_status", "latency_ms",
]
_MARKETCHECK_FIELDS = [
    "vin", "found", "status", "history_count", "distinct_sources",
    "price", "miles", "seller_type", "data_source", "seller_name",
    "listing_city", "listing_state", "listing_url",
    "first_seen", "last_seen", "http_status", "latency_ms",
]
_VISOR_FIELDS = [
    "vin", "found", "status", "price", "miles",
    "dealer_name", "dealer_type", "inventory_type",
    "listing_url", "first_seen", "last_seen",
    "http_status", "latency_ms",
]
_RATE_SLEEP = {"autodev": 0.25, "marketcheck": 0.25, "visor": 1.1}

# Outcomes
_OUT_RECALLS = "recalls_found"
_OUT_NO_RECALLS_VALID = "no_recalls_decoded_name_valid"
_OUT_NO_RECALLS_UNMATCHED = "no_recalls_decoded_name_not_in_list"
_OUT_FALLBACK_HIT = "fallback_recalls_found"
_OUT_FALLBACK_ZERO = "fallback_still_zero"


def _mkdirs() -> None:
    (_RAW / "nhtsa").mkdir(parents=True, exist_ok=True)
    _RESULTS.mkdir(parents=True, exist_ok=True)


def _slug(year: str, make: str, model: str) -> str:
    return f"{year}_{make}_{model}".replace("/", "-").replace(" ", "-")


def _plan_recall_calls(decoded: list[dict]) -> list[tuple[str, str, str]]:
    seen: set[tuple[str, str, str]] = set()
    plan: list[tuple[str, str, str]] = []
    for row in decoded:
        key = (row["year"], row["make"], row["model"])
        if "" in key or key in seen:
            continue
        seen.add(key)
        plan.append(key)
    return plan


def _tokens(s: str) -> list[str]:
    """Alphanumeric/hyphen tokens, uppercased, length >= 2."""
    return [t for t in re.split(r"[^A-Z0-9-]+", (s or "").upper()) if len(t) >= 2]


def _candidate_names(decoded_model: str, sample_model: str, trim: str,
                     nhtsa_models: list[str]) -> list[str]:
    """Prioritized list of alternative model names to try, excluding the
    exact decoded model. Shorter list entries first (least elaborate), then
    raw tokens from sample/trim that aren't already covered.
    """
    dm = decoded_model.strip().upper()
    sample_tokens = set(_tokens(sample_model)) | set(_tokens(trim))
    sample_tokens.discard(dm)

    list_hits: list[str] = []
    for m in nhtsa_models:
        mu = m.upper()
        if mu == dm:
            continue
        if (dm and dm in mu) or (dm and mu in dm) or any(t in mu for t in sample_tokens):
            list_hits.append(m)

    list_sorted = sorted(set(list_hits), key=lambda m: (len(m), m))
    seen_upper = {m.upper() for m in list_sorted}
    token_queries = [t for t in sorted(sample_tokens) if t not in seen_upper]
    return list_sorted + token_queries


def _dry_run_nhtsa(sample: list[Listing]) -> None:
    print("DRY RUN - NHTSA")
    vins = [s.vin for s in sample]
    print(f"POST /vehicles/DecodeVinValuesBatch VINS={len(vins)}")
    print("  (recall dedup applies to vPIC-decoded make/model/year, known only")
    print("   after the decode runs. A real run makes one recall call per unique")
    print("   decoded (year, make, model), plus a model-list call + retry when a")
    print("   decoded model returns zero and the name is not in NHTSA's list.)")
    unique_sample = {(s.year, s.make, s.model) for s in sample}
    print(f"  upper bound on unique sample (year, make, model) tuples: {len(unique_sample)}")
    for s in sample:
        print(f"  would decode VIN={s.vin}  (sample: {s.year} {s.make} {s.model})")


def _run_nhtsa(sample: list[Listing]) -> None:
    _mkdirs()
    vins = [s.vin for s in sample]
    decoded, raw_decode, _st, _lat = nhtsa.decode_vins_batch(vins)
    (_RAW / "nhtsa" / "batch_decode.json").write_text(
        json.dumps(raw_decode, indent=2), encoding="utf-8"
    )
    by_vin = {row["vin"]: row for row in decoded}
    trim_by_key: dict[tuple[str, str, str], str] = {}
    sample_model_by_key: dict[tuple[str, str, str], str] = {}
    for row in decoded:
        key = (row["year"], row["make"], row["model"])
        trim_by_key.setdefault(key, row.get("trim", ""))
    # map decoded key back to the sample's user-visible model name (first match wins)
    for s in sample:
        d = by_vin.get(s.vin, {})
        k = (d.get("year", ""), d.get("make", ""), d.get("model", ""))
        sample_model_by_key.setdefault(k, s.model)

    recall_plan = _plan_recall_calls(decoded)
    results: dict[tuple[str, str, str], dict] = {}
    for key in recall_plan:
        year, make, model = key
        summary, raw, status, _lat = nhtsa.recalls_by_vehicle(year, make, model)
        (_RAW / "nhtsa" / f"recalls_{_slug(year, make, model)}.json").write_text(
            json.dumps({"status": status, "params": {"year": year, "make": make, "model": model}, "body": raw},
                       indent=2), encoding="utf-8",
        )
        rec = {
            "query_year": year, "query_make": make, "query_model": model,
            "query_source": "decoded",
            "http_status": status,
            "body_count": summary["count"],
            "count": summary["count"], "latest_date": summary["latest_date"],
            "outcome": _OUT_RECALLS if summary["count"] > 0 else "",
            "fallback_from_model": "", "fallback_attempts": "",
        }
        if summary["count"] == 0:
            try:
                models, _calls, _lat2 = nhtsa.list_models(year, make)
                (_RAW / "nhtsa" / f"models_{year}_{make}.json".replace(" ", "-")).write_text(
                    json.dumps({"models": models}, indent=2), encoding="utf-8"
                )
            except Exception as e:
                logging.warning("list_models failed for %s %s: %s", year, make, e)
                models = []
            trim = trim_by_key.get(key, "")
            sample_model = sample_model_by_key.get(key, "")
            candidates = _candidate_names(model, sample_model, trim, models)[:_MAX_FALLBACK_ATTEMPTS]
            attempts: list[str] = []  # "NAME:count" per try
            hit = None
            for cand in candidates:
                s2, raw2, st2, _lat3 = nhtsa.recalls_by_vehicle(year, make, cand)
                (_RAW / "nhtsa" / f"recalls_{_slug(year, make, cand)}.json").write_text(
                    json.dumps({"status": st2, "params": {"year": year, "make": make, "model": cand}, "body": raw2},
                               indent=2), encoding="utf-8",
                )
                attempts.append(f"{cand}:{s2['count']}")
                if s2["count"] > 0:
                    hit = (cand, s2, st2)
                    break

            rec["fallback_attempts"] = "; ".join(attempts)
            if hit is not None:
                cand, s2, st2 = hit
                rec["fallback_from_model"] = model
                rec["query_source"] = "fallback"
                rec["query_model"] = cand
                rec["http_status"] = st2
                rec["body_count"] = s2["count"]
                rec["count"] = s2["count"]
                rec["latest_date"] = s2["latest_date"]
                rec["outcome"] = _OUT_FALLBACK_HIT
            elif not candidates:
                upper_models = {m.upper() for m in models}
                if model.strip().upper() in upper_models:
                    rec["outcome"] = _OUT_NO_RECALLS_VALID
                else:
                    rec["outcome"] = _OUT_NO_RECALLS_UNMATCHED
            else:
                # tried candidates, none hit; still categorize by whether decoded was itself valid
                upper_models = {m.upper() for m in models}
                rec["outcome"] = (
                    _OUT_NO_RECALLS_VALID
                    if model.strip().upper() in upper_models
                    else _OUT_FALLBACK_ZERO
                )
        results[key] = rec

    out_csv = _RESULTS / "nhtsa.csv"
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=_NHTSA_FIELDS)
        w.writeheader()
        for s in sample:
            d = by_vin.get(s.vin, {})
            dkey = (d.get("year", ""), d.get("make", ""), d.get("model", ""))
            r = results.get(dkey, {})
            w.writerow({
                "vin": s.vin,
                "sample_year": s.year, "sample_make": s.make, "sample_model": s.model,
                "nhtsa_year": d.get("year", ""),
                "nhtsa_make": d.get("make", ""),
                "nhtsa_model": d.get("model", ""),
                "nhtsa_trim": d.get("trim", ""),
                "nhtsa_body_class": d.get("body_class", ""),
                "nhtsa_decode_ok": "true" if d.get("error_code", "").startswith("0") else "false",
                "nhtsa_error_code": d.get("error_code", ""),
                "nhtsa_error_text": d.get("error_text", ""),
                "recall_query_year": r.get("query_year", ""),
                "recall_query_make": r.get("query_make", ""),
                "recall_query_model": r.get("query_model", ""),
                "recall_query_source": r.get("query_source", ""),
                "recall_http_status": r.get("http_status", ""),
                "recall_body_count": r.get("body_count", ""),
                "model_year_recall_count": r.get("count", ""),
                "model_year_recall_latest_date": r.get("latest_date", ""),
                "recall_outcome": r.get("outcome", ""),
                "fallback_from_model": r.get("fallback_from_model", ""),
                "fallback_attempts": r.get("fallback_attempts", ""),
            })

    counts = {k: 0 for k in [_OUT_RECALLS, _OUT_NO_RECALLS_VALID, _OUT_NO_RECALLS_UNMATCHED,
                             _OUT_FALLBACK_HIT, _OUT_FALLBACK_ZERO]}
    for r in results.values():
        counts[r["outcome"]] = counts.get(r["outcome"], 0) + 1
    print(f"wrote {out_csv.relative_to(_REPO_ROOT)}")
    print(f"unique (year,make,model) tuples: {len(results)}")
    for k, v in counts.items():
        print(f"  {k}: {v}")
    _secret_scan()


def _run_autodev(sample: list[Listing], dry_run: bool) -> None:
    key_name = _PAID_KEYS["autodev"]
    if not have_key(key_name):
        print(f"autodev: {key_name} not set in .env; skipping")
        return
    if dry_run:
        print("DRY RUN - autodev")
        for s in sample:
            print(f"  would GET /listings/{s.vin}")
        return

    import time as _time
    _mkdirs()
    (_RAW / "autodev").mkdir(parents=True, exist_ok=True)
    key = get_key(key_name)
    out_rows: list[dict[str, Any]] = []
    for i, s in enumerate(sample):
        n, raw, status, latency = autodev.lookup_vin(s.vin, key)
        if status != 404:
            (_RAW / "autodev" / f"{s.vin}.json").write_text(
                json.dumps({"status": status, "body": raw}, indent=2), encoding="utf-8"
            )
        row = {"vin": s.vin, **n, "http_status": status, "latency_ms": latency}
        out_rows.append(row)
        if i < len(sample) - 1:
            _time.sleep(_RATE_SLEEP["autodev"])

    out_csv = _RESULTS / "autodev.csv"
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=_AUTODEV_FIELDS)
        w.writeheader()
        for r in out_rows:
            w.writerow({k: r.get(k, "") for k in _AUTODEV_FIELDS})

    found = sum(1 for r in out_rows if r["found"])
    not_found = sum(1 for r in out_rows if r["status"] == "not_found")
    errors = sum(1 for r in out_rows if r["status"] == "error")
    print(f"wrote {out_csv.relative_to(_REPO_ROOT)}")
    print(f"autodev: {len(sample)} calls, {found} found, {not_found} not_found, {errors} error")
    _secret_scan()


def _run_marketcheck(sample: list[Listing], dry_run: bool) -> None:
    key_name = _PAID_KEYS["marketcheck"]
    if not have_key(key_name):
        print(f"marketcheck: {key_name} not set in .env; skipping")
        return
    if dry_run:
        print("DRY RUN - marketcheck")
        for s in sample:
            print(f"  would GET /v2/history/car/{s.vin}  (api_key via query, not logged)")
        return

    import time as _time
    _mkdirs()
    (_RAW / "marketcheck").mkdir(parents=True, exist_ok=True)
    key = get_key(key_name)
    out_rows: list[dict[str, Any]] = []
    for i, s in enumerate(sample):
        n, raw, status, latency = marketcheck.lookup_vin(s.vin, key)
        if status != 200 or n["history_count"] > 0:
            # Only persist non-empty bodies; empty history is 200 with [].
            (_RAW / "marketcheck" / f"{s.vin}.json").write_text(
                json.dumps({"status": status, "body": raw}, indent=2), encoding="utf-8"
            )
        row = {"vin": s.vin, **n, "http_status": status, "latency_ms": latency}
        out_rows.append(row)
        if i < len(sample) - 1:
            _time.sleep(_RATE_SLEEP["marketcheck"])

    out_csv = _RESULTS / "marketcheck.csv"
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=_MARKETCHECK_FIELDS)
        w.writeheader()
        for r in out_rows:
            w.writerow({k: r.get(k, "") for k in _MARKETCHECK_FIELDS})

    found = sum(1 for r in out_rows if r["found"])
    empty = sum(1 for r in out_rows if r["status"] == "no_history")
    errors = sum(1 for r in out_rows if r["status"] == "error")
    print(f"wrote {out_csv.relative_to(_REPO_ROOT)}")
    print(f"marketcheck: {len(sample)} calls, {found} found, {empty} no_history, {errors} error")
    _secret_scan()


def _run_visor(sample: list[Listing], dry_run: bool, max_calls: int) -> None:
    key_name = _PAID_KEYS["visor"]
    if not have_key(key_name):
        print(f"visor: {key_name} not set in .env; skipping")
        return
    if dry_run:
        print("DRY RUN - visor")
        for s in sample[:max_calls]:
            print(f"  would GET /v1/vins/{s.vin}  (auth via Authorization: Bearer, not logged)")
        return

    import time as _time
    _mkdirs()
    (_RAW / "visor").mkdir(parents=True, exist_ok=True)
    key = get_key(key_name)
    out_rows: list[dict[str, Any]] = []
    calls_made = 0
    for i, s in enumerate(sample):
        if calls_made >= max_calls:
            print(f"visor: hit --max-calls={max_calls}; stopping")
            break
        n, raw, status, latency = visor.lookup_vin(s.vin, key)
        calls_made += 1
        if status != 404:
            (_RAW / "visor" / f"{s.vin}.json").write_text(
                json.dumps({"status": status, "body": raw}, indent=2), encoding="utf-8"
            )
        row = {"vin": s.vin, **n, "http_status": status, "latency_ms": latency}
        out_rows.append(row)
        if i < len(sample) - 1:
            _time.sleep(_RATE_SLEEP["visor"])

    out_csv = _RESULTS / "visor.csv"
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=_VISOR_FIELDS)
        w.writeheader()
        for r in out_rows:
            w.writerow({k: r.get(k, "") for k in _VISOR_FIELDS})

    found = sum(1 for r in out_rows if r["found"])
    nf = sum(1 for r in out_rows if r["status"] == "not_found")
    err = sum(1 for r in out_rows if r["status"] == "error")
    paid = sum(1 for r in out_rows if r["http_status"] != 404)
    print(f"wrote {out_csv.relative_to(_REPO_ROOT)}")
    print(f"visor: {calls_made} calls ({paid} paid at $0.003 = ${paid*0.003:.3f}), {found} found, {nf} not_found, {err} error")
    _secret_scan()


def _paid_stub(provider: str, dry_run: bool, sample: list[Listing]) -> None:
    key_name = _PAID_KEYS[provider]
    if not have_key(key_name):
        print(f"{provider}: {key_name} not set in .env; skipping")
        return
    if dry_run:
        print(f"DRY RUN - {provider}")
        for s in sample:
            print(f"  would call /{provider}/<endpoint> VIN={s.vin}")
    print(f"{provider}: real calls not implemented yet; coming later in commit 3")


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    p = argparse.ArgumentParser(description="Spike 0 provider coverage runner")
    p.add_argument("--provider", choices=_PROVIDERS, required=True)
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--max-calls", type=int, default=20,
                   help="hard cap per paid provider (ignored for nhtsa)")
    p.add_argument("--sample", type=Path, default=SAMPLE_CSV)
    args = p.parse_args()

    sample = load_sample(args.sample)

    if args.provider == "nhtsa":
        if args.dry_run:
            _dry_run_nhtsa(sample)
        else:
            _run_nhtsa(sample)
    elif args.provider == "autodev":
        _run_autodev(sample[: args.max_calls], args.dry_run)
    elif args.provider == "marketcheck":
        _run_marketcheck(sample[: args.max_calls], args.dry_run)
    elif args.provider == "visor":
        _run_visor(sample, args.dry_run, args.max_calls)
    else:
        _paid_stub(args.provider, args.dry_run, sample[: args.max_calls])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
