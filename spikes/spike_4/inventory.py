"""Spike 4, Step A inventory: for each downloaded EPA file, report
row count, column headers and format quirks. No field renaming or
normalization yet (that's Step B).
"""
from __future__ import annotations

import csv
import io
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw" / "epa"
TCL_DIR = RAW_DIR / "tcl"
REPORT_LINES: list[str] = []


def _decode(blob: bytes) -> tuple[str, str]:
    for enc in ("utf-8", "cp1252", "latin-1"):
        try:
            return blob.decode(enc), enc
        except UnicodeDecodeError:
            continue
    return blob.decode("latin-1", errors="replace"), "latin-1-replace"


def _read_csv_text(text: str) -> tuple[list[str], int]:
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        return [], 0
    n = sum(1 for _ in reader)
    return header, n


def inspect_backbone() -> dict:
    zf_path = RAW_DIR / "vehicles.csv.zip"
    with zipfile.ZipFile(zf_path) as zf:
        names = zf.namelist()
        inner = names[0] if names else None
        if not inner:
            return {"error": "empty zip"}
        with zf.open(inner) as fh:
            blob = fh.read()
    text, enc = _decode(blob)
    header, n = _read_csv_text(text)
    return {
        "zip_size": zf_path.stat().st_size,
        "inner_name": inner,
        "inner_size": len(blob),
        "encoding": enc,
        "rows": n,
        "columns": header,
    }


def _extract_zip(path: Path) -> tuple[list[str], bytes, str]:
    """Return (members, blob_of_largest_member, method_note).

    Tries Python's zipfile first; falls back to external `unzip` for
    legacy methods (implode, etc.) that Python's zipfile cannot decode.
    """
    with zipfile.ZipFile(path) as zf:
        infos = zf.infolist()
        members = [i.filename for i in infos]
        picked = max(infos, key=lambda i: i.file_size)
        method = picked.compress_type
        try:
            with zf.open(picked) as fh:
                return members, fh.read(), f"zipfile method={method}"
        except NotImplementedError:
            pass

    unzip = shutil.which("unzip")
    if not unzip:
        raise RuntimeError(f"zipfile cannot decode method={method} and no `unzip` on PATH")
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(
            [unzip, "-o", "-d", td, str(path)],
            check=True, capture_output=True,
        )
        extracted = max(Path(td).rglob("*"), key=lambda p: p.stat().st_size if p.is_file() else 0)
        blob = extracted.read_bytes()
    return members, blob, f"unzip method={method}"


def inspect_tcl_zip(path: Path) -> dict:
    members, blob, method_note = _extract_zip(path)
    text, enc = _decode(blob)
    # Detect format: comma-delimited CSV vs fixed-width DAT/ASC.
    first_line = text.splitlines()[0] if text else ""
    has_commas = first_line.count(",") >= 3
    if has_commas:
        header, n = _read_csv_text(text)
        looks_like_header = any(any(c.isalpha() for c in cell) for cell in header)
        return {
            "zip_size": path.stat().st_size,
            "zip_members": members,
            "method": method_note,
            "inner_size": len(blob),
            "encoding": enc,
            "rows": n,
            "columns": header if looks_like_header else [],
            "flag": "" if looks_like_header else "no_header_row_detected",
        }
    # Fixed-width path
    lines = [ln for ln in text.splitlines() if ln.strip()]
    line_lens = {len(ln) for ln in lines}
    return {
        "zip_size": path.stat().st_size,
        "zip_members": members,
        "method": method_note,
        "inner_size": len(blob),
        "encoding": enc,
        "rows": len(lines),
        "columns": [],
        "flag": f"fixed-width (line lengths {sorted(line_lens)}); needs field-definitions PDF",
    }


def inspect_tcl_csv(path: Path) -> dict:
    blob = path.read_bytes()
    text, enc = _decode(blob)
    header, n = _read_csv_text(text)
    return {
        "size": len(blob),
        "encoding": enc,
        "rows": n,
        "columns": header,
    }


def inspect_tcl_xlsx(path: Path) -> dict:
    try:
        from openpyxl import load_workbook  # type: ignore
    except ImportError:
        return {
            "size": path.stat().st_size,
            "error": "openpyxl not installed; run `.venv/Scripts/pip install openpyxl`",
        }
    wb = load_workbook(filename=str(path), read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    header_row = next(rows_iter, None) or ()
    header = [str(c) if c is not None else "" for c in header_row]
    n = sum(1 for _ in rows_iter)
    return {
        "size": path.stat().st_size,
        "sheet": ws.title,
        "rows": n,
        "columns": header,
    }


def inspect_all() -> None:
    print("## Backbone (fueleconomy.gov vehicle file)\n")
    bb = inspect_backbone()
    print(f"- inner file: {bb['inner_name']}  (encoding {bb['encoding']})")
    print(f"- rows: {bb['rows']:,}")
    print(f"- columns ({len(bb['columns'])}): {bb['columns']}\n")
    REPORT_LINES.append("## Backbone (fueleconomy.gov vehicle file)\n")
    REPORT_LINES.append(f"- inner file: `{bb['inner_name']}` (encoding {bb['encoding']})")
    REPORT_LINES.append(f"- rows: {bb['rows']:,}")
    REPORT_LINES.append(f"- column count: {len(bb['columns'])}")
    REPORT_LINES.append(f"- columns: `{', '.join(bb['columns'])}`")
    REPORT_LINES.append("")

    REPORT_LINES.append("## TCL files\n")
    REPORT_LINES.append("| year | format | size | encoding | rows | cols | has RHP col | has displ col | notes |")
    REPORT_LINES.append("|---|---|---|---|---|---|---|---|---|")

    # group columns to keep report tidy
    era_columns: dict[str, dict] = {}

    for path in sorted(TCL_DIR.iterdir()):
        year = int(path.stem)
        suffix = path.suffix.lower()
        if suffix == ".zip":
            info = inspect_tcl_zip(path)
            fmt = "zip"
        elif suffix == ".csv":
            info = inspect_tcl_csv(path)
            fmt = "csv"
        elif suffix == ".xlsx":
            info = inspect_tcl_xlsx(path)
            fmt = "xlsx"
        else:
            info = {"error": f"unknown suffix {suffix}"}
            fmt = suffix

        cols = info.get("columns") or []
        cols_lower = [c.lower() for c in cols]
        has_rhp = any(
            k in c for c in cols_lower for k in (
                "rated horsepower", "rated_hp", "ratedhp", "rhp", "vc_rtd_hp", "rtd_hp",
            )
        )
        has_displ = any(
            k in c for c in cols_lower for k in (
                "displ", "engine disp", "vc_eng_dspl", "liters",
            )
        )
        flag = info.get("flag", "") or info.get("error", "")
        size = info.get("size") or info.get("zip_size", 0)
        enc = info.get("encoding", "")
        rows = info.get("rows", "")

        REPORT_LINES.append(
            f"| {year} | {fmt} | {size:,} | {enc} | {rows} | {len(cols)} | "
            f"{'yes' if has_rhp else '**no**'} | {'yes' if has_displ else '**no**'} | {flag} |"
        )

        # Record column set per era key: use decade + format
        era_key = f"{year}-{fmt}"
        era_columns.setdefault(era_key, {"year": year, "fmt": fmt, "cols": cols})
        print(f"{year} {fmt}: rows={rows} cols={len(cols)} rhp={has_rhp} displ={has_displ} {flag}")

    REPORT_LINES.append("")
    REPORT_LINES.append("## TCL columns, one sample per era\n")

    # Sample eras: pre-2000 (CSV era inside zip), 2000, 2009 (verbose CSV start),
    # 2016 (last CSV), 2017 (XLSX start), 2026 (current).
    sample_years = [1997, 1999, 2000, 2008, 2009, 2016, 2017, 2021, 2026]
    for yr in sample_years:
        key_candidates = [k for k in era_columns if era_columns[k]["year"] == yr]
        if not key_candidates:
            continue
        info = era_columns[key_candidates[0]]
        REPORT_LINES.append(f"### {yr} ({info['fmt']})")
        REPORT_LINES.append("")
        if not info["cols"]:
            REPORT_LINES.append("_no header row detected_")
        else:
            for c in info["cols"]:
                REPORT_LINES.append(f"- `{c}`")
        REPORT_LINES.append("")


if __name__ == "__main__":
    inspect_all()
    out = ROOT / "spikes" / "spike_4" / "inventory_report.md"
    out.write_text("\n".join(REPORT_LINES), encoding="utf-8")
    print(f"[inventory] wrote {out}")
