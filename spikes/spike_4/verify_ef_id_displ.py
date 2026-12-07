"""Verify: does EF_ID character positions 5-8 ("NN.N") equal the
explicit displacement column on 2010+ TCL files?

If yes, the same parse can stand in for displacement on 1998-2009.
"""
from __future__ import annotations

import csv
import io
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TCL_DIR = ROOT / "data" / "raw" / "epa" / "tcl"

# Years with both a displacement column AND EF_ID (CSV era, 2010-2016)
YEARS = [2010, 2013, 2016]

EF_RE = re.compile(r"^.{4}([VTNRAFC])(\d{2}\.\d)", re.IGNORECASE)
# Strict: first char = year digit, next 3 = manufacturer, then an aspiration
# character, then NN.N. EPA 40 CFR 86.1803-01 defines the format roughly.


def _decode(blob: bytes) -> str:
    for enc in ("utf-8", "cp1252", "latin-1"):
        try:
            return blob.decode(enc)
        except UnicodeDecodeError:
            continue
    return blob.decode("latin-1", errors="replace")


def _read(path: Path) -> tuple[list[str], list[list[str]]]:
    text = _decode(path.read_bytes())
    reader = csv.reader(io.StringIO(text))
    header = next(reader)
    rows = [r for r in reader if r]
    return header, rows


def _find(header: list[str], *needles: str) -> int:
    for i, h in enumerate(header):
        low = h.lower()
        if all(n in low for n in needles):
            return i
    return -1


def main() -> None:
    for year in YEARS:
        path = TCL_DIR / f"{year}.csv"
        header, rows = _read(path)
        # Locate columns
        i_disp = _find(header, "test veh displacement") or _find(header, "displ")
        if i_disp < 0:
            # try the explicit 2016 label
            for cand in ("Test Veh Displacement (L)", "Test Veh Displacement"):
                if cand in header:
                    i_disp = header.index(cand)
                    break
        i_ef = -1
        for cand in ("EF_ID", "Actual Tested Testgroup", "Test Group", "Engine Family", "ENG_FAM"):
            for i, h in enumerate(header):
                if cand.lower() in h.lower():
                    i_ef = i
                    break
            if i_ef >= 0:
                break
        print(f"\n== {year} ({path.name}) ==")
        print(f"displacement col idx={i_disp} name=`{header[i_disp] if i_disp>=0 else '-'}`")
        print(f"EF_ID col idx={i_ef} name=`{header[i_ef] if i_ef>=0 else '-'}`")
        if i_disp < 0 or i_ef < 0:
            print("  skipping; missing column")
            continue
        total = 0
        parsed = 0
        matched = 0
        off_examples: list[str] = []
        for r in rows:
            if i_disp >= len(r) or i_ef >= len(r):
                continue
            total += 1
            disp_raw = (r[i_disp] or "").strip()
            ef_raw = (r[i_ef] or "").strip()
            if not disp_raw or not ef_raw:
                continue
            m = EF_RE.match(ef_raw)
            if not m:
                continue
            parsed += 1
            try:
                ef_disp = float(m.group(2))
                col_disp = float(disp_raw)
            except ValueError:
                continue
            if abs(ef_disp - col_disp) <= 0.05:
                matched += 1
            elif len(off_examples) < 5:
                off_examples.append(f"EF_ID=`{ef_raw}` -> {ef_disp}L  vs displacement col {col_disp}L")
        print(f"  total rows: {total}")
        print(f"  EF_ID parsed to NN.N: {parsed}")
        print(f"  matched explicit displacement (<=0.05 L): {matched}")
        print(f"  miss-match examples:")
        for e in off_examples:
            print(f"    - {e}")


if __name__ == "__main__":
    main()
