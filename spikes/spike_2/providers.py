"""Thin wrappers around the free NHTSA and EPA endpoints we rely on, plus a
one-shot call to the Next.js dev server's /api/intake so we also capture
what our current pipeline extracts for each link.
"""
from __future__ import annotations

import json
import time
from typing import Any

import requests

from .common import USER_AGENT

NHTSA_VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles"
NHTSA_RECALLS = "https://api.nhtsa.gov/recalls/recallsByVehicle"
NHTSA_SAFETY = "https://api.nhtsa.gov/SafetyRatings"
NHTSA_COMPLAINTS = "https://api.nhtsa.gov/complaints/complaintsByVehicle"
EPA_BASE = "https://www.fueleconomy.gov/ws/rest/vehicle"

DEV_INTAKE = "http://localhost:3000/api/intake"

HEADERS = {"User-Agent": USER_AGENT, "Accept": "application/json"}
HTML_HEADERS = {"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"}

TIMEOUT = 20


def fetch_html(url: str) -> dict[str, Any]:
    """Direct GET of a listing page, preserving final URL after redirects."""
    r = requests.get(url, headers=HTML_HEADERS, timeout=TIMEOUT, allow_redirects=True)
    return {
        "status": r.status_code,
        "final_url": r.url,
        "html": r.text,
        "redirects": len(r.history),
    }


def call_intake(url: str) -> dict[str, Any] | None:
    """Our current pipeline's view of the same listing. Returns None when the
    dev server isn't running."""
    try:
        r = requests.post(DEV_INTAKE, json={"input": url}, timeout=60)
    except requests.exceptions.ConnectionError:
        return None
    try:
        return r.json()
    except Exception:
        return {"status": r.status_code, "raw": r.text[:2000]}


def vpic_decode_extended(vin: str) -> dict[str, Any]:
    url = f"{NHTSA_VPIC}/DecodeVinValuesExtended/{vin}?format=json"
    r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    return r.json()


def vpic_recalls(make: str, model: str, year: int) -> dict[str, Any]:
    r = requests.get(NHTSA_RECALLS, headers=HEADERS, timeout=TIMEOUT,
                     params={"make": make, "model": model, "modelYear": year})
    return r.json()


def nhtsa_safety(year: int, make: str, model: str) -> dict[str, Any]:
    """Two-step: list vehicles by year+make+model, then fetch each VehicleId's
    ratings. Returns the best (highest-overall) record or an empty dict."""
    r = requests.get(f"{NHTSA_SAFETY}/modelyear/{year}/make/{make}/model/{model}",
                     headers=HEADERS, timeout=TIMEOUT)
    j = r.json()
    results = j.get("Results") or []
    if not results:
        return {"found": False}
    best: dict[str, Any] = {}
    best_score = -1
    details: list[dict[str, Any]] = []
    for row in results[:6]:  # cap to be polite
        vid = row.get("VehicleId")
        if not vid:
            continue
        rr = requests.get(f"{NHTSA_SAFETY}/VehicleId/{vid}", headers=HEADERS, timeout=TIMEOUT)
        jj = rr.json()
        rec = (jj.get("Results") or [{}])[0]
        details.append(rec)
        try:
            score = int(rec.get("OverallRating", "-1"))
        except (TypeError, ValueError):
            score = -1
        if score > best_score:
            best_score = score
            best = rec
        time.sleep(0.5)
    return {"found": True, "best": best, "all": details, "count": len(results)}


def nhtsa_complaints(make: str, model: str, year: int) -> dict[str, Any]:
    r = requests.get(NHTSA_COMPLAINTS, headers=HEADERS, timeout=TIMEOUT,
                     params={"make": make, "model": model, "modelYear": year})
    return r.json()


def epa_options(year: int, make: str, model: str) -> dict[str, Any]:
    r = requests.get(f"{EPA_BASE}/menu/options", headers=HEADERS, timeout=TIMEOUT,
                     params={"year": year, "make": make, "model": model})
    # EPA returns XML text by default; our existing EPA code parses it. For the
    # inventory we just stash the raw text — we only need counts and VClass for
    # the chosen record, which we get via a separate call once we pick one id.
    return {"status": r.status_code, "xml": r.text}


def epa_vehicle(epa_id: int) -> dict[str, Any]:
    r = requests.get(f"{EPA_BASE}/{epa_id}", headers=HEADERS, timeout=TIMEOUT)
    return {"status": r.status_code, "xml": r.text}
