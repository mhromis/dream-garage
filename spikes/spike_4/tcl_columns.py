"""TCL era column maps, built from EPA's field-definition PDFs and
the actual headers of the downloaded files. Nothing here is from memory.

Target normalized columns written to outputs/spike-4/tcl.csv:

  source_file, source_row,
  year, make_raw, model_raw, body_type_raw,
  rated_hp, cylinders, displacement_l, displacement_cid,
  trans_code, drive_code, etw_lbs,
  engine_code, ef_id, basic_eng_desc,
  mfr_code

Era mapping:
  1984-1985: fixed-width per PDF 'Database Format for 1984 and 1985'
  1986-1997: fixed-width per PDF 'Database Format for 1986-1997'
  1998-1999: ZIP wrapping CSV; header set A below
  2000-2009: CSV; header set B below (mnemonic column names)
  2010-2013: CSV; header set C below (verbose, 64 columns)
  2014-2016: CSV; header set D below (67 columns, Represented Test Veh Make/Model)
  2017-2026: XLSX; header set D (same schema as 2014-2016)
"""
from __future__ import annotations

from dataclasses import dataclass


# Fixed-width positions are 1-based starting columns per EPA's PDF.
# (name, start_1_based, width); Python slice is [start-1:start-1+width].
# Years 1984-1985 and 1986-1997 share the layout; the only divergence
# is field 2 ('SALES CLASS' 1984-85 vs 'VEHICLE TYPE' 1986-97) which
# we don't use. Both have DISP-CU-IN at col 15 width 4, RATED-HP at 121
# width 3, CARLINE-NAME at 166 width 25, DRV-SYS at 204 width 3,
# EQUIV-TST-WT at 51 width 4, TRANS-CODE at 44 width 2,
# BAS-ENG-DES1-3 at 136 width 10 each.
FIXED_WIDTH_FIELDS: list[tuple[str, int, int]] = [
    ("act_yr",            1,   4),
    ("vehicle_type",      6,   1),  # V/T (1986+); 1984-85 has SALES CLASS 2 chars at col 5
    ("vi_mfr_code",       7,   3),
    ("bas_eng_indx",     10,   5),
    ("disp_cid",         15,   4),
    ("fuel_system",      19,   2),
    ("cont_sys_1_6",     21,  23),
    ("trans_code",       44,   2),
    ("overdrive",        47,   1),
    ("etw_lbs",          51,   4),
    ("axle_ratio",       55,   4),
    ("nv_ratio",         59,   4),
    ("rel_dat",          75,   6),
    ("carline_mfr",      81,   3),
    ("abbr_mfr_name",    84,   5),
    ("veh_id",          101,  16),
    ("comp_ratio",      117,   4),
    ("rated_hp",        121,   3),
    ("bas_eng_des1",    136,  10),
    ("bas_eng_des2",    146,  10),
    ("bas_eng_des3",    156,  10),
    ("carline_name",    166,  25),
    ("drv_sys",         204,   3),
]


# 1998-1999 CSV header (actual file, verified):
#   yr, mfr, mfr name, bidx, vid, cfg, carline, car/truck, cid, police,
#   rhp, ec1..ec5, evc, trns, drv, od, etw, cmp, axle, n/v, a/c, dhp,
#   sil, prc, prp, tnum, fuel, C/H, avcd, wt, hc, co, co2, nox, pm, mpg,
#   target-a, target-b, target-c, set-a, set-b, set-c,
#   engine code, eng family, valves/cyl, mfr coastdown time
COLS_1998_1999 = {
    "year":           "yr",
    "make_raw":       "mfr name",
    "model_raw":      "carline",
    "body_type_raw":  "car/truck",
    "mfr_code":       "mfr",
    "displacement_cid": "cid",
    "rated_hp":       "rhp",
    "trans_code":     "trns",
    "drive_code":     "drv",
    "etw_lbs":        "etw",
    "engine_code":    "engine code",
    "ef_id":          "eng family",
    "valves_per_cyl": "valves/cyl",
}

# 2000-2009 CSV header (mnemonic names):
COLS_2000_2009 = {
    "year":           "MDLYR_DT",
    "make_raw":       "VI_MFR_NM",
    "model_raw":      "CL_NM",
    "body_type_raw":  "CLS_TYP_CD",
    "mfr_code":       "VI_MFR_CD",
    "displacement_cid": "GBE_CID_MSR",
    "rated_hp":       "VC_RTD_HP_MSR",
    "trans_code":     "TRNS",
    "drive_code":     "DRV_SYS_CD",
    "etw_lbs":        "VC_DSN_ETW_MSR",
    "engine_code":    "ENG_CD",
    "ef_id":          "EF_ID",
    "cylinders":      "VC_CYL_CNT",
}

# 2010-present CSV/XLSX header (verbose names). 2010-2013 has 64 cols,
# 2014+ has 67 (adds averaging method columns). The columns we care
# about are identical across both.
COLS_2010_PLUS = {
    "year":           "Model Year",
    "make_raw":       "Represented Test Veh Make",
    "model_raw":      "Represented Test Veh Model",
    "mfr_name":       "Vehicle Manufacturer Name",
    "mfr_code":       "Veh Mfr Code",
    "displacement_l": "Test Veh Displacement (L)",
    "rated_hp":       "Rated Horsepower",
    "cylinders":      "# of Cylinders and Rotors",
    "trans_code":     "Tested Transmission Type Code",
    "trans_desc":     "Tested Transmission Type",
    "gears":          "# of Gears",
    "drive_code":     "Drive System Code",
    "drive_desc":     "Drive System Description",
    "etw_lbs":        "Equivalent Test Weight (lbs.)",
    "engine_code":    "Engine Code",
    "ef_id":          "Actual Tested Testgroup",
    "vehicle_type":   "Vehicle Type",
    "test_fuel_type": "Test Fuel Type Cd",
    "aftertreatment": "Aftertreatment Device Cd",  # probe for turbo/forced induction hints
    "test_category":  "Test Category",
}


def cid_to_liters(cid: str | int | float | None) -> float | None:
    """Convert cubic inches to liters, rounded to 0.1 L. None/empty -> None."""
    if cid is None or cid == "":
        return None
    try:
        c = float(cid)
    except (TypeError, ValueError):
        return None
    if c <= 0:
        return None
    return round(c * 0.016387064, 1)


# Era -> source to use. Years inclusive.
def era_for(year: int) -> str:
    if 1984 <= year <= 1997:
        return "fixed_width"
    if 1998 <= year <= 1999:
        return "csv_1998_1999"
    if 2000 <= year <= 2009:
        return "csv_2000_2009"
    if 2010 <= year <= 2016:
        return "csv_2010_plus"
    if 2017 <= year <= 2026:
        return "xlsx_2010_plus"
    return "unknown"
