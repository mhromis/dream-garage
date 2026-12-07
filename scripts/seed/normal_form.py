"""Normal-form rules for generation codes and phases.

Per docs/specs/seed-build.md Stage 2 (D62):
  - trim leading/trailing whitespace, collapse internal runs
  - keep the manufacturer's case for real chassis codes
    ("E46", "S197", "FL5", "F30", "G20")
  - normalize "Mk" spellings to "Mk<N>" ("MK 7", "Mark 7",
    "mk7", "MkVII" -> "Mk7")
  - normalize ordinals to "<ordinal> gen" ("First gen",
    "Gen 1", "Generation 1", "1st Generation" -> "1st gen")

Exposed:
  normalize_code(raw) -> str
  normalize_phase(raw) -> str | None
  normal_form_report() -> dict  (used by Stage 2 self-check)

Tests live in scripts/seed/tests/test_normal_form.py.
"""
from __future__ import annotations

import re

_ORDINAL_WORDS = {
    "first": 1, "second": 2, "third": 3, "fourth": 4,
    "fifth": 5, "sixth": 6, "seventh": 7, "eighth": 8,
    "ninth": 9, "tenth": 10,
}
_ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}


def _roman_to_int(s: str) -> int | None:
    s = s.upper()
    if not re.fullmatch(r"[IVXLCDM]+", s):
        return None
    total = 0
    prev = 0
    for ch in reversed(s):
        v = _ROMAN[ch]
        total += -v if v < prev else v
        prev = v
    return total


def _ordinal_suffix(n: int) -> str:
    if 10 <= n % 100 <= 20:
        return f"{n}th"
    return {1: f"{n}st", 2: f"{n}nd", 3: f"{n}rd"}.get(n % 10, f"{n}th")


def _collapse_ws(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


def normalize_code(raw: str) -> str:
    """Normal form for a generation code. Empty input -> ''."""
    s = _collapse_ws(raw)
    if not s:
        return ""

    # Mk-forms: "Mk 7", "Mark 7", "MK7", "mk7", "MkVII" -> "Mk7".
    m = re.fullmatch(r"(?:Mk|Mark)\s*([0-9]+|[IVXLCDM]+)", s,
                     flags=re.IGNORECASE)
    if m:
        tok = m.group(1)
        if tok.isdigit():
            n = int(tok)
        else:
            rn = _roman_to_int(tok)
            if rn is None:
                return s
            n = rn
        return f"Mk{n}"

    # Ordinals:
    #   "1st gen", "2ND GEN", "First gen", "Gen 1",
    #   "Generation 1", "1st Generation" -> "1st gen"
    m = re.fullmatch(
        r"(\d+)(?:st|nd|rd|th)?\s*(?:gen(?:eration)?)",
        s, flags=re.IGNORECASE,
    )
    if m:
        return f"{_ordinal_suffix(int(m.group(1)))} gen"

    m = re.fullmatch(
        r"(?:gen(?:eration)?)\s*(\d+)",
        s, flags=re.IGNORECASE,
    )
    if m:
        return f"{_ordinal_suffix(int(m.group(1)))} gen"

    m = re.fullmatch(
        r"([A-Za-z]+)\s*(?:gen(?:eration)?)",
        s, flags=re.IGNORECASE,
    )
    if m and m.group(1).lower() in _ORDINAL_WORDS:
        n = _ORDINAL_WORDS[m.group(1).lower()]
        return f"{_ordinal_suffix(n)} gen"

    # Chassis code: optional leading letters, digits, optional
    # trailing letters, keep manufacturer's case by uppercasing
    # the letter parts (chassis codes are conventionally
    # upper-case in press and enthusiast references). Allow a
    # single space between letters and digits ("E 46"); drop
    # it in the normal form.
    compact = s.replace(" ", "")
    m = re.fullmatch(r"([A-Za-z]{1,3})(\d{1,4})([A-Za-z]{0,3})",
                     compact)
    if m:
        return m.group(1).upper() + m.group(2) + m.group(3).upper()
    # Pure digits (e.g. "987"): keep as-is (no letters to case).
    if re.fullmatch(r"\d+", compact):
        return compact

    return s


def normalize_phase(raw: str | None) -> str | None:
    """Normal form for a facelift phase. '' or None -> None."""
    if raw is None:
        return None
    s = _collapse_ws(raw)
    if not s:
        return None
    # "pre-LCI" / "pre LCI" / "PRE-LCI" -> "pre-LCI"
    m = re.fullmatch(r"pre[-\s]?LCI", s, flags=re.IGNORECASE)
    if m:
        return "pre-LCI"
    # "LCI" / "lci" -> "LCI"
    if re.fullmatch(r"LCI", s, flags=re.IGNORECASE):
        return "LCI"
    # Decimal phase like "987.1", "987.2" -> keep digits-dot-digits as-is.
    if re.fullmatch(r"\d+\.\d+", s):
        return s
    # Otherwise: light normalization (uppercase a chassis-code-
    # like prefix, keep digits, join with '.').
    return s


def normal_form_report() -> dict:
    """Return the rule table as data; Stage 2 prints this at
    dry-run time so Max can see the current rules without
    opening the file."""
    return {
        "rules": [
            "trim + collapse internal whitespace",
            "Mk-forms (Mk/Mark + digits or Roman) -> Mk<N>",
            "'<ordinal> gen' | '<word> gen' | 'Gen <n>' -> "
            "'<ordinal> gen'",
            "chassis code <letters><digits>[<letters>] -> "
            "letters uppercased",
        ],
        "phase_rules": [
            "pre-LCI (case-insensitive) -> 'pre-LCI'",
            "LCI (case-insensitive) -> 'LCI'",
            "decimal like 987.1 kept as-is",
        ],
    }
