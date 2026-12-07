"""Spike 4, Step B probe: for 1998-2009 TCL (which lacks a displacement
column), find which existing fields could stand in for displacement.

Candidates to check:
  - engine code / engine family / test group columns (these often embed
    liters as a substring like "28L", "3.0L", or EPA test-group IDs
    like "1ABCX04.0VK5", "9ABCX02.4L")
  - turbo/supercharger indicators (separate column, or embedded in an
    engine descriptor)
  - any other numeric field that looks like liters

Output: for each TCL file 1998-2009, list the full column header, flag
candidate columns, and print 10 example non-null raw values per
candidate so I can see what they actually contain before proposing a
join key. Written to spikes/spike_4/probe_1998_2009_report.md.
"""
from __future__ import annotations

import csv
import io
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TCL_DIR = ROOT / "data" / "raw" / "epa" / "tcl"
OUT = ROOT / "spikes" / "spike_4" / "probe_1998_2009_report.md"

YEARS = list(range(1998, 2010))

CANDIDATE_KEYWORDS = (
    "eng", "engine", "test group", "test_group", "testgroup", "tstgrp",
    "family", "famcd", "efid", "ef_id", "ef id",
    "turbo", "super", "charger", "sc", "tc",
    "cyl", "aspiration",
    "disp", "liter",  # in case any file has one despite our earlier scan
)


def _decode(blob: bytes) -> tuple[str, str]:
    for enc in ("utf-8", "cp1252", "latin-1"):
        try:
            return blob.decode(enc), enc
        except UnicodeDecodeError:
            continue
    return blob.decode("latin-1", errors="replace"), "latin-1-replace"


def _read_tcl(path: Path) -> tuple[list[str], list[list[str]]]:
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as zf:
            infos = zf.infolist()
            picked = max(infos, key=lambda i: i.file_size)
            try:
                with zf.open(picked) as fh:
                    blob = fh.read()
            except NotImplementedError:
                unzip = shutil.which("unzip")
                with tempfile.TemporaryDirectory() as td:
                    subprocess.run([unzip, "-o", "-d", td, str(path)],
                                   check=True, capture_output=True)
                    extracted = max(Path(td).rglob("*"),
                                    key=lambda p: p.stat().st_size if p.is_file() else 0)
                    blob = extracted.read_bytes()
    else:
        blob = path.read_bytes()
    text, _ = _decode(blob)
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        return [], []
    rows = [r for r in reader if r]
    return header, rows


def pick_candidates(header: list[str]) -> list[int]:
    idxs = []
    for i, name in enumerate(header):
        low = name.lower()
        if any(kw in low for kw in CANDIDATE_KEYWORDS):
            idxs.append(i)
    return idxs


DIGIT_LITER_RE = re.compile(r"\b\d\.\d\b|\b\d\dL\b|\b\d\.\dL\b|\b\d{3}L?\b")


def likely_displacement(samples: list[str]) -> bool:
    """A rough heuristic: do the sample values contain digit-liter patterns?"""
    if not samples:
        return False
    hits = sum(1 for s in samples if DIGIT_LITER_RE.search(s or ""))
    return hits >= max(1, len(samples) // 3)


def main() -> None:
    lines: list[str] = []
    lines.append("# TCL 1998-2009: probe for displacement-equivalent fields")
    lines.append("")
    lines.append("Each file has no explicit displacement column. For each file")
    lines.append("this report lists candidate columns (name contains eng, test group,")
    lines.append("family, turbo, cyl, aspir, disp, liter or similar) with up to 10")
    lines.append("example non-null raw values, and a heuristic flag for whether the")
    lines.append("values appear to contain digit-liter patterns (e.g. `3.0`, `30L`).")
    lines.append("")
    for year in YEARS:
        # Find the actual file: .csv or .zip
        candidates = list(TCL_DIR.glob(f"{year}.*"))
        if not candidates:
            lines.append(f"## {year}\n\n_file missing_\n")
            continue
        path = candidates[0]
        header, rows = _read_tcl(path)
        lines.append(f"## {year}  (`{path.name}`, {len(header)} columns, {len(rows)} rows)")
        lines.append("")
        lines.append(f"Header: `{', '.join(header)}`")
        lines.append("")
        cand_idxs = pick_candidates(header)
        if not cand_idxs:
            lines.append("_no candidate columns found in header_")
            lines.append("")
            continue
        lines.append("| column | example values (first 10 non-null, deduped) | may encode liters |")
        lines.append("|---|---|---|")
        for i in cand_idxs:
            name = header[i]
            seen: list[str] = []
            for r in rows:
                if i >= len(r):
                    continue
                v = (r[i] or "").strip()
                if not v or v in seen:
                    continue
                seen.append(v)
                if len(seen) >= 10:
                    break
            flag = "yes" if likely_displacement(seen) else ""
            # pipe-escape for markdown
            sample_cell = " / ".join(s.replace("|", "\\|") for s in seen) or "_none_"
            lines.append(f"| `{name}` | {sample_cell} | {flag} |")
        lines.append("")
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"[probe] wrote {OUT}")


if __name__ == "__main__":
    main()
