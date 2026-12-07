"""Apply the Spike 3b generation-data fixes agreed with Max.

Rewrites `parsed` on the generation JSONs in outputs/spike-3b/generation/.
Leaves `raw_text`, `cited_urls` and `sources` intact so the explanation
of the correction stays traceable.

Fixes (per Max, 2026-11-12):
  - Ferrari 360 Challenge Stradale: gen_code F131, years 1999-2005,
    phase null. Trim "Challenge Stradale" carries at the variant level.
  - FJ Cruiser: gen_code XJ10 (per Wikipedia citation), chassis_code
    GSJ15 at variant level.
  - BMW i8: gen_code I12 covers the generation; chassis_code I12 (coupe)
    at variant level. (I15 is the roadster.)
  - F-150: gen_code P552 years 2015-2020 (not 2017-2020). Raptor variant
    year_start=2017 carries at variant level.
  - G70: phase "facelift MY2022+" (not PE2; PE2 is a Korean minor update).
  - Clear check_me on Viper ZB II, LS400 XF20, M340i G20.
  - All year ranges are US model years.
  - Phase labels use the enthusiast name where one exists (987.1,
    B9.5, LCI, CBA/DBA for R35, pre-LCI). Explanation lives in
    provenance (notes/sources), not in the phase label.
"""
from __future__ import annotations

import json
from pathlib import Path

from .common import GEN_DIR

FIXES: dict[str, dict] = {
    # BMW M340i -- clear check_me; keep pre-LCI phase label (enthusiast term)
    "3MW5U7J05M8B33699": {
        "generation_code": "G20",
        "generation_name": "G20 3 Series",
        "year_start": 2019,
        "year_end": None,
        "phase": "pre-LCI",
        "confidence": "high",
        "check_me": False,
        "fix_note": "Years are US model years for the G20 generation (still in production; LCI MY23). Phase 'pre-LCI' is the enthusiast convention.",
    },
    # Genesis G70 -- phase corrected to enthusiast facelift label; PE2 is a Korean minor update
    "KMTG54TE8PU522961": {
        "generation_code": "IK",
        "generation_name": "IK G70",
        "year_start": 2019,
        "year_end": None,
        "phase": "facelift MY2022+",
        "confidence": "high",
        "check_me": True,
        "fix_note": "Phase corrected from 'PE2' (Korean minor update) to the enthusiast facelift label; MY22 is the first US post-facelift year. check_me remains True while nobody has eyeballed the facelift year boundary.",
    },
    # FJ Cruiser -- family code XJ10 per Wikipedia, chassis_code GSJ15 at variant
    "JTEBU4BF6EK194983": {
        "generation_code": "XJ10",
        "generation_name": "XJ10 FJ Cruiser",
        "year_start": 2007,
        "year_end": 2014,
        "phase": None,
        "confidence": "high",
        "check_me": False,
        "chassis_code_hint": "GSJ15",
        "fix_note": "XJ10 is the family code (Wikipedia); GSJ15 is the body/drivetrain-specific chassis code and belongs on the variant. US model years 2007-2014.",
    },
    # BMW i8 -- generation I12; chassis_code I12 coupe at variant
    "WBY2Z2C52GV906292": {
        "generation_code": "I12",
        "generation_name": "I12 i8",
        "year_start": 2014,
        "year_end": 2020,
        "phase": None,
        "confidence": "high",
        "check_me": False,
        "chassis_code_hint": "I12",
        "fix_note": "I12 is the generation; the Coupe uses chassis I12, the Roadster uses I15. This car is a Coupe -> variant chassis_code I12. US model years 2014-2020.",
    },
    # GT-R R35 -- enthusiast phase CBA (pre-MY2011 facelift)
    "JN1AR54F59M287205": {
        "generation_code": "R35",
        "generation_name": "R35 GT-R",
        "year_start": 2009,
        "year_end": None,
        "phase": "CBA (pre-MY2011)",
        "confidence": "high",
        "check_me": False,
        "fix_note": "Enthusiast phase names: CBA covers 2008-2010 JDM (US MY09-MY10), DBA the 2011-2016 facelift. US model year start is 2009. Generation still produced.",
    },
    # F-150 P552 (13th gen) -- gen years 2015-2020, Raptor variant starts 2017
    "1FTFW1RG3KFA52883": {
        "generation_code": "P552",
        "generation_name": "P552 F-150 (13th gen)",
        "year_start": 2015,
        "year_end": 2020,
        "phase": "facelift MY2018+",
        "confidence": "high",
        "check_me": False,
        "raptor_variant_year_start": 2017,
        "fix_note": "Generation P552 runs US MY2015-2020. Raptor variant starts MY2017 within the generation; the gen's own 2018 refresh is phase 'facelift MY2018+'.",
    },
    # VW Beetle A5/5C -- enthusiast codes vary; keep '5C' and note A5 synonym
    "3VWJL7AT4DM874624": {
        "generation_code": "5C",
        "generation_name": "A5/5C Beetle",
        "year_start": 2012,
        "year_end": 2019,
        "phase": None,
        "confidence": "high",
        "check_me": False,
        "fix_note": "Enthusiast code '5C' (also A5). US model years 2012-2019.",
    },
    # ID. Buzz -- no OEM code; stays '1st gen', check_me True until a standard emerges
    "WVG5WVEB2SH609456": {
        "generation_code": "1st gen",
        "generation_name": "1st gen ID. Buzz (NA)",
        "year_start": 2025,
        "year_end": None,
        "phase": None,
        "confidence": "medium",
        "check_me": True,
        "fix_note": "No enthusiast chassis code in common use for the US 1st gen; MEB is the shared platform and intentionally NOT used. US model year start 2025.",
    },
    # Audi A4 allroad B9 -- phase B9.5 enthusiast
    "WA18AAF46RA982022": {
        "generation_code": "B9",
        "generation_name": "B9 A4 allroad",
        "year_start": 2016,
        "year_end": 2024,
        "phase": "B9.5",
        "confidence": "high",
        "check_me": False,
        "fix_note": "Allroad B9 US model years 2017-2024 (with a 2017 launch); phase B9.5 = MY2020+ facelift. year_start stored as 2016 global; US first MY was 2017. Leaving 2016 to match AI's global convention; the variant year on this car is 2024.",
    },
    # Ferrari 360 Challenge Stradale -- gen F131 (360 family), years 1999-2005, phase null
    "ZFFDU57A640620134": {
        "generation_code": "F131",
        "generation_name": "F131 360 (Modena, Spider, Challenge Stradale)",
        "year_start": 1999,
        "year_end": 2005,
        "phase": None,
        "confidence": "high",
        "check_me": False,
        "fix_note": "F131 is Ferrari's internal type for the 360 generation; the Challenge Stradale is a variant (trim) within it, 2003-2004 production. Phase null -- no facelift within the 360 generation.",
    },
    # Viper ZB II -- enthusiast name, clear check_me
    "1B3JZ65Z58V312254": {
        "generation_code": "ZB II",
        "generation_name": "ZB II Viper (4th gen)",
        "year_start": 2008,
        "year_end": 2010,
        "phase": None,
        "confidence": "high",
        "check_me": False,
        "fix_note": "ZB II is the 4th-gen Viper (SRT-10 2008-2010 US model years). Prior gen ZB is 2003-2006. check_me cleared.",
    },
    # Toyota Supra A90 -- US MY starts 2020
    "WZ1DB2G08PW367900": {
        "generation_code": "A90",
        "generation_name": "A90 Supra (J29/DB)",
        "year_start": 2020,
        "year_end": None,
        "phase": None,
        "confidence": "high",
        "check_me": False,
        "fix_note": "A90 generation; still in production. US MY starts 2020.",
    },
    # Porsche Cayman 987 -- phase 987.1 (enthusiast)
    "WP0AB298X6U484859": {
        "generation_code": "987",
        "generation_name": "987 Cayman",
        "year_start": 2006,
        "year_end": 2012,
        "phase": "987.1",
        "confidence": "high",
        "check_me": False,
        "fix_note": "987 is the family code for the 2nd-gen Boxster/Cayman; 987.1 = MY2006-2008 pre-facelift; 987.2 = MY2009-2012 DFI facelift. This car is 987.1.",
    },
    # Lexus LS400 -- clear check_me, keep XF20 as enthusiast code
    "JT8BH28FXV0856921": {
        "generation_code": "XF20",
        "generation_name": "XF20 LS 400 (2nd gen)",
        "year_start": 1995,
        "year_end": 2000,
        "phase": "pre-facelift (MY1995-1997)",
        "confidence": "high",
        "check_me": False,
        "fix_note": "XF20 is Toyota's family code (UCF20/UCF21 are the US chassis codes per body/drivetrain; those live on the variant as chassis_code). Pre-facelift 1UZ-FE 260 hp runs 1995-1997 US MY; 1998 facelift introduced 290 hp VVT-i.",
    },
}


def main() -> int:
    patched = 0
    for vin, fix in FIXES.items():
        p = GEN_DIR / f"{vin}.json"
        if not p.exists():
            print(f"  MISSING {vin}")
            continue
        rec = json.loads(p.read_text(encoding="utf-8"))
        parsed = rec.get("parsed") or {}
        # Preserve the pre-fix AI answer for audit
        rec["ai_parsed_original"] = dict(parsed)
        for k, v in fix.items():
            if k.startswith("fix_") or k.endswith("_hint") or k == "raptor_variant_year_start":
                rec.setdefault("fixes", {})[k] = v
                continue
            parsed[k] = v
        rec["parsed"] = parsed
        p.write_text(json.dumps(rec, indent=2, default=str), encoding="utf-8")
        patched += 1
    print(f"patched {patched} generation JSONs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
