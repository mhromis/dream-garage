"""Spike 4, Step B: parse backbone + every TCL year into two CSVs
under outputs/spike-4/.

Outputs (gitignored):
  outputs/spike-4/backbone.csv
  outputs/spike-4/tcl.csv

Nothing is renamed from memory: the per-era column maps live in
tcl_columns.py and come from EPA's field-definition PDFs plus the
actual headers of the downloaded files (verified in Step A).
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

from .tcl_columns import (
    COLS_1998_1999,
    COLS_2000_2009,
    COLS_2010_PLUS,
    FIXED_WIDTH_FIELDS,
    cid_to_liters,
    era_for,
)

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw" / "epa"
TCL_DIR = RAW_DIR / "tcl"
OUT_DIR = ROOT / "outputs" / "spike-4"

BACKBONE_FIELDS = [
    "epa_id", "year", "make_raw", "model_raw", "base_model",
    "cylinders", "displacement_l",
    "drive_raw", "trany_raw", "trans_dscr",
    "eng_dscr", "atv_type", "s_charger", "t_charger",
    "v_class", "mfr_code",
    "make_norm", "model_norm",
]

TCL_FIELDS = [
    "source_file", "source_row",
    "year", "make_raw", "model_raw",
    "make_norm", "model_norm",
    "mfr_code",
    "rated_hp", "cylinders",
    "displacement_l", "displacement_cid", "displ_source",
    "trans_code", "drive_code", "etw_lbs",
    "engine_code", "ef_id", "ef_id_displ_l",
    "body_type_raw",
]


# --------------------------------------------------------------------
# Name normalization (kept minimal; no alias dictionary per Step B plan)
# --------------------------------------------------------------------
_WS = re.compile(r"\s+")
_NON_ALNUM_SPACE = re.compile(r"[^A-Z0-9 ]")


def norm_name(s: str | None) -> str:
    """Normalize a make or model string. Hyphens are stripped entirely
    (not replaced with space) so 'F-150' and 'F150' collapse; other
    punctuation becomes a space."""
    if not s:
        return ""
    up = s.upper().replace("-", "")
    t = _NON_ALNUM_SPACE.sub(" ", up)
    return _WS.sub(" ", t).strip()


# EF_ID NN.N parse (verified in the Step A probe).
EF_RE = re.compile(r"^.{4}[A-Z](\d{2}\.\d)", re.IGNORECASE)


def parse_ef_displ(ef: str | None) -> float | None:
    if not ef:
        return None
    m = EF_RE.match(ef.strip())
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


# --------------------------------------------------------------------
# Backbone
# --------------------------------------------------------------------
def write_backbone() -> dict:
    zpath = RAW_DIR / "vehicles.csv.zip"
    with zipfile.ZipFile(zpath) as zf:
        inner = max(zf.infolist(), key=lambda i: i.file_size)
        blob = zf.open(inner).read()
    text = blob.decode("utf-8", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    out_path = OUT_DIR / "backbone.csv"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    n = 0
    with out_path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=BACKBONE_FIELDS)
        w.writeheader()
        for row in reader:
            make = row.get("make") or ""
            model = row.get("model") or ""
            displ = row.get("displ") or ""
            try:
                displ_l = round(float(displ), 1) if displ else None
            except ValueError:
                displ_l = None
            try:
                cyl = int(row.get("cylinders") or "") or None
            except ValueError:
                cyl = None
            w.writerow({
                "epa_id": row.get("id", ""),
                "year": row.get("year", ""),
                "make_raw": make,
                "model_raw": model,
                "base_model": row.get("baseModel", ""),
                "cylinders": cyl if cyl is not None else "",
                "displacement_l": displ_l if displ_l is not None else "",
                "drive_raw": row.get("drive", ""),
                "trany_raw": row.get("trany", ""),
                "trans_dscr": row.get("trans_dscr", ""),
                "eng_dscr": row.get("eng_dscr", ""),
                "atv_type": row.get("atvType", ""),
                "s_charger": row.get("sCharger", ""),
                "t_charger": row.get("tCharger", ""),
                "v_class": row.get("VClass", ""),
                "mfr_code": row.get("mfrCode", ""),
                "make_norm": norm_name(make),
                "model_norm": norm_name(model),
            })
            n += 1
    print(f"[backbone] wrote {n:,} rows -> {out_path}")
    return {"rows": n, "path": out_path}


# --------------------------------------------------------------------
# TCL parsing: fixed-width (1984-1997), CSV 1998-2009, CSV/XLSX 2010+
# --------------------------------------------------------------------
def _decode(blob: bytes) -> str:
    for enc in ("utf-8", "cp1252", "latin-1"):
        try:
            return blob.decode(enc)
        except UnicodeDecodeError:
            continue
    return blob.decode("latin-1", errors="replace")


def _extract_zip(path: Path) -> bytes:
    with zipfile.ZipFile(path) as zf:
        picked = max(zf.infolist(), key=lambda i: i.file_size)
        try:
            return zf.open(picked).read()
        except NotImplementedError:
            pass
    unzip = shutil.which("unzip")
    with tempfile.TemporaryDirectory() as td:
        subprocess.run([unzip, "-o", "-d", td, str(path)],
                       check=True, capture_output=True)
        extracted = max(Path(td).rglob("*"),
                        key=lambda p: p.stat().st_size if p.is_file() else 0)
        return extracted.read_bytes()


def parse_fixed_width(path: Path, year: int) -> list[dict]:
    """1984-1997 fixed-width per EPA PDF positions."""
    blob = _extract_zip(path)
    text = _decode(blob)
    out: list[dict] = []
    for i, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        rec: dict[str, str] = {}
        for name, start, width in FIXED_WIDTH_FIELDS:
            rec[name] = line[start - 1: start - 1 + width].strip()
        # Keep act_yr as parsed; some files include records for other years
        try:
            rec_year = int(rec["act_yr"]) if rec["act_yr"].isdigit() else year
        except ValueError:
            rec_year = year
        cid = rec.get("disp_cid", "")
        displ_l = cid_to_liters(cid)
        # Cylinders: not in the fixed-width schema; leave empty (a finding).
        eng_desc = " ".join(
            s for s in (
                rec.get("bas_eng_des1", ""),
                rec.get("bas_eng_des2", ""),
                rec.get("bas_eng_des3", ""),
            ) if s
        )
        # The fixed-width files store 'abbr_mfr_name' (5 chars, e.g.
        # 'CHRYS', 'HONDA'); we keep it as make_raw. No name expansion.
        make_raw = rec.get("abbr_mfr_name", "")
        model_raw = rec.get("carline_name", "")
        out.append({
            "source_file": path.name,
            "source_row": i,
            "year": rec_year,
            "make_raw": make_raw,
            "model_raw": model_raw,
            "make_norm": norm_name(make_raw),
            "model_norm": norm_name(model_raw),
            "mfr_code": rec.get("vi_mfr_code", ""),
            "rated_hp": rec.get("rated_hp", ""),
            "cylinders": "",
            "displacement_l": displ_l if displ_l is not None else "",
            "displacement_cid": cid,
            "displ_source": "cid_fixed_width" if displ_l is not None else "",
            "trans_code": rec.get("trans_code", ""),
            "drive_code": rec.get("drv_sys", ""),
            "etw_lbs": rec.get("etw_lbs", ""),
            "engine_code": "",
            "ef_id": "",
            "ef_id_displ_l": "",
            "body_type_raw": rec.get("vehicle_type", ""),
        })
    return out


def parse_csv_1998_1999(path: Path) -> list[dict]:
    blob = _extract_zip(path)
    text = _decode(blob)
    reader = csv.DictReader(io.StringIO(text))
    out: list[dict] = []
    for i, row in enumerate(reader, 1):
        cid = row.get(COLS_1998_1999["displacement_cid"], "")
        displ_l = cid_to_liters(cid)
        make_raw = row.get(COLS_1998_1999["make_raw"], "")
        model_raw = row.get(COLS_1998_1999["model_raw"], "")
        ef = row.get(COLS_1998_1999["ef_id"], "")
        ef_displ = parse_ef_displ(ef)
        # 1998-1999 has 'valves/cyl'; cylinders not directly present.
        out.append({
            "source_file": path.name,
            "source_row": i,
            "year": row.get(COLS_1998_1999["year"], ""),
            "make_raw": make_raw,
            "model_raw": model_raw,
            "make_norm": norm_name(make_raw),
            "model_norm": norm_name(model_raw),
            "mfr_code": row.get(COLS_1998_1999["mfr_code"], ""),
            "rated_hp": row.get(COLS_1998_1999["rated_hp"], ""),
            "cylinders": "",
            "displacement_l": displ_l if displ_l is not None else "",
            "displacement_cid": cid,
            "displ_source": "cid" if displ_l is not None else "",
            "trans_code": row.get(COLS_1998_1999["trans_code"], ""),
            "drive_code": row.get(COLS_1998_1999["drive_code"], ""),
            "etw_lbs": row.get(COLS_1998_1999["etw_lbs"], ""),
            "engine_code": row.get(COLS_1998_1999["engine_code"], ""),
            "ef_id": ef,
            "ef_id_displ_l": ef_displ if ef_displ is not None else "",
            "body_type_raw": row.get(COLS_1998_1999["body_type_raw"], ""),
        })
    return out


def parse_csv_2000_2009(path: Path) -> list[dict]:
    text = _decode(path.read_bytes())
    reader = csv.DictReader(io.StringIO(text))
    out: list[dict] = []
    for i, row in enumerate(reader, 1):
        cid = row.get(COLS_2000_2009["displacement_cid"], "")
        displ_l = cid_to_liters(cid)
        make_raw = row.get(COLS_2000_2009["make_raw"], "")
        model_raw = row.get(COLS_2000_2009["model_raw"], "")
        ef = row.get(COLS_2000_2009["ef_id"], "")
        ef_displ = parse_ef_displ(ef)
        out.append({
            "source_file": path.name,
            "source_row": i,
            "year": row.get(COLS_2000_2009["year"], ""),
            "make_raw": make_raw,
            "model_raw": model_raw,
            "make_norm": norm_name(make_raw),
            "model_norm": norm_name(model_raw),
            "mfr_code": row.get(COLS_2000_2009["mfr_code"], ""),
            "rated_hp": row.get(COLS_2000_2009["rated_hp"], ""),
            "cylinders": row.get(COLS_2000_2009["cylinders"], ""),
            "displacement_l": displ_l if displ_l is not None else "",
            "displacement_cid": cid,
            "displ_source": "cid" if displ_l is not None else "",
            "trans_code": row.get(COLS_2000_2009["trans_code"], ""),
            "drive_code": row.get(COLS_2000_2009["drive_code"], ""),
            "etw_lbs": row.get(COLS_2000_2009["etw_lbs"], ""),
            "engine_code": row.get(COLS_2000_2009["engine_code"], ""),
            "ef_id": ef,
            "ef_id_displ_l": ef_displ if ef_displ is not None else "",
            "body_type_raw": row.get(COLS_2000_2009["body_type_raw"], ""),
        })
    return out


def _parse_2010_plus(rows_iter, path_name: str) -> list[dict]:
    out: list[dict] = []
    for i, row in enumerate(rows_iter, 1):
        try:
            displ_raw = row.get(COLS_2010_PLUS["displacement_l"], "")
            displ_l = round(float(displ_raw), 1) if displ_raw not in ("", None) else None
        except (TypeError, ValueError):
            displ_l = None
        make_raw = row.get(COLS_2010_PLUS["make_raw"], "") or ""
        model_raw = row.get(COLS_2010_PLUS["model_raw"], "") or ""
        ef = row.get(COLS_2010_PLUS["ef_id"], "") or ""
        ef_displ = parse_ef_displ(ef)
        out.append({
            "source_file": path_name,
            "source_row": i,
            "year": row.get(COLS_2010_PLUS["year"], ""),
            "make_raw": make_raw,
            "model_raw": model_raw,
            "make_norm": norm_name(make_raw),
            "model_norm": norm_name(model_raw),
            "mfr_code": row.get(COLS_2010_PLUS["mfr_code"], ""),
            "rated_hp": row.get(COLS_2010_PLUS["rated_hp"], ""),
            "cylinders": row.get(COLS_2010_PLUS["cylinders"], ""),
            "displacement_l": displ_l if displ_l is not None else "",
            "displacement_cid": "",
            "displ_source": "explicit_l" if displ_l is not None else "",
            "trans_code": row.get(COLS_2010_PLUS["trans_code"], ""),
            "drive_code": row.get(COLS_2010_PLUS["drive_code"], ""),
            "etw_lbs": row.get(COLS_2010_PLUS["etw_lbs"], ""),
            "engine_code": row.get(COLS_2010_PLUS["engine_code"], ""),
            "ef_id": ef,
            "ef_id_displ_l": ef_displ if ef_displ is not None else "",
            "body_type_raw": row.get(COLS_2010_PLUS["vehicle_type"], ""),
        })
    return out


def parse_csv_2010_plus(path: Path) -> list[dict]:
    text = _decode(path.read_bytes())
    reader = csv.DictReader(io.StringIO(text))
    return _parse_2010_plus(reader, path.name)


def parse_xlsx_2010_plus(path: Path) -> list[dict]:
    from openpyxl import load_workbook
    wb = load_workbook(filename=str(path), read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    header_row = next(rows_iter, None) or ()
    header = [str(c) if c is not None else "" for c in header_row]
    dicts = ({h: ("" if v is None else str(v)) for h, v in zip(header, r)}
             for r in rows_iter if r)
    return _parse_2010_plus(dicts, path.name)


def write_tcl() -> dict:
    out_path = OUT_DIR / "tcl.csv"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    totals: dict[int, int] = {}
    with out_path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=TCL_FIELDS)
        w.writeheader()
        for path in sorted(TCL_DIR.iterdir()):
            try:
                year = int(path.stem)
            except ValueError:
                continue
            era = era_for(year)
            if era == "fixed_width":
                rows = parse_fixed_width(path, year)
            elif era == "csv_1998_1999":
                rows = parse_csv_1998_1999(path)
            elif era == "csv_2000_2009":
                rows = parse_csv_2000_2009(path)
            elif era == "csv_2010_plus":
                rows = parse_csv_2010_plus(path)
            elif era == "xlsx_2010_plus":
                rows = parse_xlsx_2010_plus(path)
            else:
                print(f"[tcl] skip {path.name}: unknown era")
                continue
            for r in rows:
                w.writerow(r)
            totals[year] = len(rows)
            print(f"[tcl {year}] {era}: {len(rows):,} rows")
    print(f"[tcl] wrote {sum(totals.values()):,} rows -> {out_path}")
    return {"rows_per_year": totals, "path": out_path}


if __name__ == "__main__":
    bb = write_backbone()
    tc = write_tcl()
    print(f"[done] backbone {bb['rows']:,} rows; tcl {sum(tc['rows_per_year'].values()):,} rows")
