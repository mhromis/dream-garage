"""Download EPA Test Car List files and match rows to sample VINs.

File shapes by model year (from EPA's data page):
  2017-2025 .xlsx (year-specific path under /system/files/documents/YYYY-MM/)
  2000-2016 .csv  (under /sites/default/files/2016-07/YYtstcar.csv)
  1984-1999 .zip  (under /sites/default/files/2016-07/YYmftcl.zip or similar)

For our 1997 Lexus case the file is a zip; we extract it and try to read
the contained file as either CSV or fixed-width per the enclosed field-
definitions PDF ("Years 1999 and earlier"). The ZIP contents are inspected
once and the layout (CSV vs FWF) is detected at parse time.

Column alias map: headers drift between years (rhp vs rated_horsepower,
etw vs equivalent_test_weight, etc.) so we normalize by matching headers
against a small keyword table.
"""
from __future__ import annotations

import csv
import io
import re
import time
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .common import EPA_DIR, USER_AGENT, ensure_dirs

# Year -> source file URL (from the EPA data-cars page, Aug 2026 snapshot).
# When a year is missing here, the downloader will try a best-effort URL
# pattern and record the result.
EPA_FILES: dict[int, str] = {
    1997: "https://www.epa.gov/sites/default/files/2016-07/97mftcl.zip",
    2004: "https://www.epa.gov/sites/default/files/2016-07/04tstcar.csv",
    2006: "https://www.epa.gov/sites/default/files/2016-07/06tstcar.csv",
    2008: "https://www.epa.gov/sites/default/files/2016-07/08tstcar.csv",
    2009: "https://www.epa.gov/sites/default/files/2016-07/09tstcar.csv",
    2013: "https://www.epa.gov/sites/default/files/2016-07/13tstcar.csv",
    2014: "https://www.epa.gov/sites/default/files/2016-07/14tstcar.csv",
    2016: "https://www.epa.gov/sites/default/files/2016-07/16tstcar.csv",
    # xlsx era: EPA has not published a predictable filename; these are
    # the links as shown on the data-cars page in Aug 2026.
    2019: "https://www.epa.gov/sites/default/files/2020-10/19tstcar-2020-10-02.xlsx",
    2021: "https://www.epa.gov/system/files/documents/2022-04/21-tstcar-2022-04-15.xlsx",
    2023: "https://www.epa.gov/system/files/documents/2024-05/23-testcar-2024-05-17_0.xlsx",
    2024: "https://www.epa.gov/system/files/documents/2025-05/24-testcar-2025-05.xlsx",
    2025: "https://www.epa.gov/system/files/documents/2026-01/25-testcar-2026-01-21.xlsx",
}


HEADER_ALIASES: dict[str, list[str]] = {
    "make": ["mfrname", "manufacturer", "veh mfr name", "veh mfr", "mfr", "represented_test_veh_make"],
    "model": ["carline", "model", "carline name", "represented_test_veh_model"],
    "year": ["model year", "model_yr", "model yr", "modelyear"],
    "cylinders": ["cylinders", "# of cylinders", "number of cylinders"],
    "displacement_l": ["engine displacement", "displ", "engine disp", "engine_disp", "liters"],
    "drive": ["drive", "drive system", "drive_type", "drv"],
    "horsepower": ["rated horsepower", "rated_hp", "rated hp", "rated_horsepower", "ratedhp", "rhp"],
    "etw": ["equivalent test weight", "etw", "test weight", "equivalent test weight (lbs.)"],
    "transmission": ["transmission", "trans code", "tran code", "transmission_code"],
}


def _dest_path(year: int, url: str) -> Path:
    suffix = Path(url.split("?")[0]).suffix or ".bin"
    return EPA_DIR / f"{year}{suffix}"


def download_year(year: int, url: str | None = None, timeout: float = 60.0) -> dict[str, Any]:
    """Download the EPA file for a model year. No-op if already on disk."""
    ensure_dirs(EPA_DIR)
    u = url or EPA_FILES.get(year)
    if not u:
        return {"year": year, "ok": False, "reason": "no_url"}
    dest = _dest_path(year, u)
    if dest.exists() and dest.stat().st_size > 0:
        return {"year": year, "ok": True, "path": str(dest), "cached": True}
    req = urllib.request.Request(u, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read()
            dest.write_bytes(data)
        return {"year": year, "ok": True, "path": str(dest), "cached": False, "bytes": len(data)}
    except Exception as e:
        return {"year": year, "ok": False, "reason": f"{type(e).__name__}"}


def download_all(years: list[int]) -> list[dict[str, Any]]:
    out = []
    for y in years:
        out.append(download_year(y))
        time.sleep(0.5)
    return out


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

def _normalize_header(h: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", h.strip().lower()).strip("_")


def _alias_for(header: str) -> str | None:
    norm = _normalize_header(header)
    # Exact match first across all aliases, so e.g. "Model Year" maps to
    # `year` (exact) before `model` (substring).
    for std, variants in HEADER_ALIASES.items():
        for v in variants:
            if _normalize_header(v) == norm:
                return std
    # Longest-variant substring fallback, to avoid short variants like
    # "model" shadowing a longer composed header.
    best: tuple[int, str] | None = None
    for std, variants in HEADER_ALIASES.items():
        for v in variants:
            vn = _normalize_header(v)
            if vn and vn in norm:
                if best is None or len(vn) > best[0]:
                    best = (len(vn), std)
    return best[1] if best else None


def _rows_from_csv(text: str) -> list[dict[str, Any]]:
    rdr = csv.reader(io.StringIO(text))
    try:
        header = next(rdr)
    except StopIteration:
        return []
    cols = [(_alias_for(h), h) for h in header]
    rows: list[dict[str, Any]] = []
    for r in rdr:
        rec: dict[str, Any] = {"_raw": {}}
        for i, (alias, orig) in enumerate(cols):
            if i >= len(r):
                continue
            rec["_raw"][orig] = r[i]
            if alias and alias not in rec:
                rec[alias] = r[i]
        rows.append(rec)
    return rows


def _rows_from_xlsx(path: Path) -> list[dict[str, Any]]:
    from openpyxl import load_workbook
    wb = load_workbook(filename=str(path), read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    try:
        header = list(next(it))
    except StopIteration:
        return []
    header = [str(h or "") for h in header]
    cols = [(_alias_for(h), h) for h in header]
    rows: list[dict[str, Any]] = []
    for r in it:
        rec: dict[str, Any] = {"_raw": {}}
        for i, (alias, orig) in enumerate(cols):
            if i >= len(r):
                continue
            val = r[i]
            rec["_raw"][orig] = val
            if alias and alias not in rec:
                rec[alias] = val
        rows.append(rec)
    return rows


def _rows_from_zip(path: Path) -> list[dict[str, Any]]:
    """Pre-2000: typically a zip containing one CSV or a fixed-width TXT.
    Try CSV first; if headers don't resolve, fall back to a crude FWF
    heuristic that splits on 2+ spaces."""
    with zipfile.ZipFile(path) as zf:
        names = [n for n in zf.namelist() if not n.endswith("/")]
        if not names:
            return []
        candidates = [n for n in names if n.lower().endswith((".csv", ".txt", ".dat"))] or names
        inner = candidates[0]
        data = zf.read(inner).decode("latin-1", errors="replace")
    # First try CSV.
    try:
        rows = _rows_from_csv(data)
        if rows and any(any(k != "_raw" for k in r) for r in rows[:3]):
            return rows
    except Exception:
        pass
    # Fallback: treat as whitespace-separated columnar text; first non-blank
    # line is the header.
    lines = [ln for ln in data.splitlines() if ln.strip()]
    if len(lines) < 2:
        return []
    header = re.split(r"\s{2,}", lines[0].strip())
    cols = [(_alias_for(h), h) for h in header]
    out: list[dict[str, Any]] = []
    for ln in lines[1:]:
        parts = re.split(r"\s{2,}", ln.strip())
        rec: dict[str, Any] = {"_raw": {}}
        for i, (alias, orig) in enumerate(cols):
            if i >= len(parts):
                continue
            rec["_raw"][orig] = parts[i]
            if alias and alias not in rec:
                rec[alias] = parts[i]
        out.append(rec)
    return out


def load_year(year: int) -> list[dict[str, Any]]:
    """Parse the on-disk file for a year. Caller must call download_year first."""
    url = EPA_FILES.get(year, "")
    path = _dest_path(year, url) if url else None
    if not path or not path.exists():
        return []
    suf = path.suffix.lower()
    if suf == ".csv":
        return _rows_from_csv(path.read_text(encoding="latin-1", errors="replace"))
    if suf == ".xlsx":
        return _rows_from_xlsx(path)
    if suf == ".zip":
        return _rows_from_zip(path)
    return []


# ---------------------------------------------------------------------------
# Matching a sample car to EPA rows
# ---------------------------------------------------------------------------

def _soft(s: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(s or "").strip().lower())


def match_car(rows: list[dict[str, Any]], make: str, model: str,
              cylinders: int | None, displacement_l: float | None,
              drive: str | None) -> list[dict[str, Any]]:
    """Return candidate rows for a (make, model) with optional engine/drive
    tie-breakers. Keeps rows where make and model both match loosely."""
    want_make = _soft(make)
    want_model = _soft(model)
    if not want_make or not want_model:
        return []
    out: list[dict[str, Any]] = []
    for r in rows:
        rm = _soft(r.get("make"))
        rmodel = _soft(r.get("model"))
        if not rm or not rmodel:
            continue
        if want_make not in rm and rm not in want_make:
            continue
        if want_model not in rmodel and rmodel not in want_model:
            continue
        out.append(r)

    # Narrow by cylinders/displacement if we have them, but keep the full
    # set for the ambiguity report.
    narrowed = out
    if cylinders is not None:
        narrowed = [r for r in narrowed if _match_int(r.get("cylinders"), cylinders)] or narrowed
    if displacement_l is not None:
        narrowed = [r for r in narrowed if _match_float(r.get("displacement_l"), displacement_l, tol=0.2)] or narrowed
    return narrowed


def _match_int(raw: Any, want: int) -> bool:
    try:
        return int(float(str(raw).strip())) == want
    except (TypeError, ValueError):
        return False


def _match_float(raw: Any, want: float, tol: float) -> bool:
    try:
        return abs(float(str(raw).strip()) - want) <= tol
    except (TypeError, ValueError):
        return False


def summarize_match(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """From a set of candidate EPA rows, pull HP (rhp), curb weight (etw - 300)
    and the list of distinct transmission codes."""
    hps: list[float] = []
    etws: list[float] = []
    txs: set[str] = set()
    for r in rows:
        try:
            hps.append(float(str(r.get("horsepower")).strip()))
        except (TypeError, ValueError, AttributeError):
            pass
        try:
            etws.append(float(str(r.get("etw")).strip()))
        except (TypeError, ValueError, AttributeError):
            pass
        t = str(r.get("transmission") or "").strip()
        if t:
            txs.add(t)
    hp = max(hps) if hps else None
    curb = (max(etws) - 300) if etws else None
    return {
        "rhp": hp,
        "curb_weight_lb": curb,
        "transmission_codes": sorted(txs),
        "candidate_count": len(rows),
        "ambiguous": len(rows) > 1 and (len(set(round(h) for h in hps)) > 1 or
                                        len(set(round(e) for e in etws)) > 1),
    }
