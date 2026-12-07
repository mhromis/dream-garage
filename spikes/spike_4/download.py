"""Spike 4, Step A: download EPA bulk data + inventory.

Fetches:
  1. The fueleconomy.gov vehicle file (all model years, 1984 to current).
  2. Every EPA Test Car List file 1984-present, in whatever format EPA
     publishes (.zip for 1984-1999, .csv for 2000-2016, .xlsx for 2017+).
     The file URLs are scraped from the EPA TCL HTML page so a new year
     appears here the day EPA posts it, rather than being typed from memory.
  3. The two TCL field-definition PDFs.

Writes raw bytes under data/raw/epa/ (gitignored) and a committed manifest
at data/raw/epa/MANIFEST.md with URL, download date, size, SHA-256.

Standing rules enforced here: honest User-Agent, no auth, 1 s spacing
between requests, no key in code, no live provider calls (these are
public static files, no key, no account).
"""
from __future__ import annotations

import hashlib
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw" / "epa"
TCL_DIR = RAW_DIR / "tcl"
DOCS_DIR = RAW_DIR / "docs"
MANIFEST = RAW_DIR / "MANIFEST.md"

USER_AGENT = "DreamGarage-Spike4/0.1 (research; contact via project repo)"
REQUEST_SPACING_S = 1.0

BACKBONE_URL = "https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip"
TCL_PAGE_URL = "https://www.epa.gov/compliance-and-fuel-economy-data/data-cars-used-testing-fuel-economy"

FIELD_DEF_PDFS = [
    "https://www.epa.gov/system/files/documents/2026-08/fuel-economy-test-car-list-field-definitions-for-model-years-2000-2009_1.pdf",
    "https://www.epa.gov/system/files/documents/2026-08/fuel-economy-test-car-list-field-definitions-model-years-1999-and-earlier.pdf",
]


def _fetch(url: str, timeout: float = 120.0) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write_if_new(path: Path, data: bytes) -> bool:
    if path.exists() and path.stat().st_size == len(data):
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return True


def scrape_tcl_urls(html: str) -> dict[int, str]:
    """Return {year: url} by scanning the TCL page HTML.

    EPA's page uses hrefs like:
      /sites/default/files/2016-07/97mftcl.zip         (pre-2000 zips)
      /sites/default/files/2016-07/08tstcar.csv        (CSV era)
      /system/files/documents/2024-05/23-testcar-....xlsx  (XLSX era)
    The filename pattern across all three eras starts with a 2-digit year.
    """
    pat = re.compile(
        r'href="(?P<url>https?://www\.epa\.gov/'
        r'(?:sites/default/files|system/files/documents)/[^"]*?/'
        r'(?P<name>\d{2}[^"/]*\.(?:zip|csv|xlsx|xls)))"',
        re.IGNORECASE,
    )
    found: dict[int, str] = {}
    for m in pat.finditer(html):
        name = m.group("name")
        if "laterelease" in name.lower():
            continue  # supplementary file for 2009; not the primary year file
        yr2 = int(name[:2])
        year = 1900 + yr2 if yr2 >= 80 else 2000 + yr2
        # Prefer the first match per year (EPA's table lists the current file first).
        found.setdefault(year, m.group("url"))
    return found


def download_all() -> list[dict]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    TCL_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    records: list[dict] = []

    # 1) Backbone
    print(f"[backbone] GET {BACKBONE_URL}")
    data = _fetch(BACKBONE_URL)
    dest = RAW_DIR / "vehicles.csv.zip"
    wrote = _write_if_new(dest, data)
    records.append({
        "kind": "backbone",
        "year": "",
        "path": dest.relative_to(ROOT).as_posix(),
        "url": BACKBONE_URL,
        "size": len(data),
        "sha256": _sha256(data),
        "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "note": "wrote" if wrote else "cached",
    })
    time.sleep(REQUEST_SPACING_S)

    # 2) TCL page -> enumerate per-year files
    print(f"[tcl-index] GET {TCL_PAGE_URL}")
    page_html = _fetch(TCL_PAGE_URL).decode("utf-8", errors="replace")
    time.sleep(REQUEST_SPACING_S)
    tcl_urls = scrape_tcl_urls(page_html)
    print(f"[tcl-index] discovered {len(tcl_urls)} year files: "
          f"{min(tcl_urls)}..{max(tcl_urls)}")

    for year in sorted(tcl_urls):
        url = tcl_urls[year]
        suffix = Path(url.split("?")[0]).suffix.lower()
        dest = TCL_DIR / f"{year}{suffix}"
        print(f"[tcl {year}] GET {url}")
        try:
            data = _fetch(url)
        except Exception as e:  # noqa: BLE001 - we want to log the EPA failure
            records.append({
                "kind": "tcl", "year": year, "path": "", "url": url,
                "size": 0, "sha256": "",
                "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "note": f"ERROR {type(e).__name__}: {e}",
            })
            time.sleep(REQUEST_SPACING_S)
            continue
        wrote = _write_if_new(dest, data)
        records.append({
            "kind": "tcl",
            "year": year,
            "path": dest.relative_to(ROOT).as_posix(),
            "url": url,
            "size": len(data),
            "sha256": _sha256(data),
            "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "note": "wrote" if wrote else "cached",
        })
        time.sleep(REQUEST_SPACING_S)

    # 3) Field-definition PDFs
    for url in FIELD_DEF_PDFS:
        name = url.rsplit("/", 1)[-1]
        print(f"[docs] GET {url}")
        data = _fetch(url)
        dest = DOCS_DIR / name
        wrote = _write_if_new(dest, data)
        records.append({
            "kind": "docs",
            "year": "",
            "path": dest.relative_to(ROOT).as_posix(),
            "url": url,
            "size": len(data),
            "sha256": _sha256(data),
            "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "note": "wrote" if wrote else "cached",
        })
        time.sleep(REQUEST_SPACING_S)

    return records


def write_manifest(records: list[dict]) -> None:
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    lines.append("# Spike 4 raw EPA downloads")
    lines.append("")
    lines.append("Written by `spikes/spike_4/download.py`. Raw bytes stay local")
    lines.append("(gitignored); this manifest is the only committed record.")
    lines.append("")
    lines.append("## License")
    lines.append("")
    lines.append("Neither fueleconomy.gov nor the EPA TCL page states an explicit")
    lines.append("license. EPA is a US federal agency and its works are generally")
    lines.append("not subject to copyright in the US (17 USC 105). No usage terms")
    lines.append("observed as of the download date below. Kept local per Spike 4 spec.")
    lines.append("")
    lines.append("## Sources")
    lines.append("")
    lines.append(f"- Backbone: `{BACKBONE_URL}`")
    lines.append(f"- TCL index page: `{TCL_PAGE_URL}`")
    lines.append("- Field definitions (2000-2009), (1999 and earlier): links in rows below")
    lines.append("")
    lines.append("## Files")
    lines.append("")
    lines.append("| kind | year | path | url | size (bytes) | sha256 | downloaded (UTC) | note |")
    lines.append("|---|---|---|---|---|---|---|---|")
    for r in records:
        lines.append(
            f"| {r['kind']} | {r['year']} | `{r['path']}` | <{r['url']}> | "
            f"{r['size']} | `{r['sha256']}` | {r['downloaded_at']} | {r['note']} |"
        )
    lines.append("")
    MANIFEST.write_text("\n".join(lines), encoding="utf-8")
    print(f"[manifest] wrote {MANIFEST}")


if __name__ == "__main__":
    recs = download_all()
    write_manifest(recs)
    print(f"[done] {len(recs)} files")
