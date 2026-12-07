"""Tests for scripts.seed.normal_form (Stage 2 D62 rules)."""
from scripts.seed.normal_form import normalize_code, normalize_phase


def test_trim_and_collapse():
    assert normalize_code("  E46  ") == "E46"
    assert normalize_code("E 46") == "E46"


def test_chassis_codes_keep_shape_uppercase_letters():
    for raw, exp in [
        ("E46", "E46"), ("e46", "E46"),
        ("S197", "S197"), ("s197", "S197"),
        ("FL5", "FL5"), ("fl5", "FL5"),
        ("F30", "F30"), ("G20", "G20"), ("A90", "A90"),
        ("J300", "J300"), ("S550", "S550"),
        ("987", "987"),       # pure digits kept
        ("997.2", "997.2"),   # decimal kept as phase-ish
    ]:
        assert normalize_code(raw) == exp, (raw, exp)


def test_mk_spellings_collapse():
    for raw in ["Mk7", "MK7", "mk7", "Mk 7", "MK 7", "Mark 7",
                "mark 7", "MkVII"]:
        assert normalize_code(raw) == "Mk7", raw


def test_ordinal_spellings_collapse():
    for raw in ["1st gen", "1ST GEN", "first gen", "First Gen",
                "Gen 1", "Generation 1", "1 gen", "1st generation",
                "1 Generation"]:
        assert normalize_code(raw) == "1st gen", raw
    assert normalize_code("2nd gen") == "2nd gen"
    assert normalize_code("3rd gen") == "3rd gen"
    assert normalize_code("fourth gen") == "4th gen"
    assert normalize_code("gen 11") == "11th gen"


def test_leaves_unknown_codes_alone():
    assert normalize_code("W204") == "W204"
    assert normalize_code("A80") == "A80"
    assert normalize_code("") == ""


def test_phase_rules():
    assert normalize_phase(None) is None
    assert normalize_phase("") is None
    assert normalize_phase("987.1") == "987.1"
    assert normalize_phase("987.2") == "987.2"
    assert normalize_phase("LCI") == "LCI"
    assert normalize_phase("lci") == "LCI"
    assert normalize_phase("pre-LCI") == "pre-LCI"
    assert normalize_phase("pre LCI") == "pre-LCI"
    assert normalize_phase("PRE-LCI") == "pre-LCI"
