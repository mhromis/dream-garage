"""D57 CORR-B: apply the approved correction to variants.id=59.

Three phases:

  python -m scripts.d57_correct_variant_59 precheck
    - Reads variant 59, prints current state, runs the collision check
      on the resolved identity key (displacement_l=6.0), and writes
      the one-transaction SQL to outputs/d57_correct_variant_59.sql
      for paste into the Supabase SQL editor.

  python -m scripts.d57_correct_variant_59 verify
    - Reads variant 59 back and the latest variant_corrections row for
      variant_id=59; prints both so the write can be audited after the
      paste.

The generated SQL lives at supabase/migrations/0007_correct_variant_59.sql,
alongside 0005/0006 — it's a committed artifact of a DB-state change,
pasted via the Supabase SQL editor like every other migration here.

All corrected values come from sources, never typed by hand:
  - displacement_l 4.6 -> 6.0        : EPA fueleconomy.gov vehicle id 25112
  - cylinders       8  -> 8          : EPA fueleconomy.gov vehicle id 25112 (unchanged)
  - engine          "LD8 V-Shaped"
                   -> "6.0L V8"      : buildEngineLabel(displ=6.0 + cyl=8 + cfg="v")
  - horsepower     256 -> 361        : ai_web_estimate (D57 prompt, 2026-11-16 run)
  - curb_weight_lb 3885 -> 3995      : same ai_web_estimate call
  - trim            "Base" (unchanged, identity key)
  - provenance.trim.ai_trim_for_engine = "GT"      : same AI call
  - provenance.trim.vpic_engine                     : variants.id=59 pre-correction
  - provenance.trim.epa_engine                      : EPA fueleconomy.gov id 25112
  - provenance.trim.engine_source = "epa_override"  : D57 resolveEngine()
  - provenance.horsepower.ai_self_confidence = "high": same AI call
  - provenance.horsepower.citations                 : same AI call

Uses only SUPABASE_URL + SUPABASE_KEY (REST). The write itself happens
as ONE Postgres transaction via the SQL file pasted into Supabase.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
ROOT_ENV = REPO_ROOT / ".env"
WEB_ENV_LOCAL = REPO_ROOT / "web" / ".env.local"
# Lives in supabase/migrations/ alongside 0005 and 0006: it changes DB
# state and is pasted via the Supabase SQL editor like every other
# migration here, so the applied-SQL history stays in one place.
MIGRATIONS_DIR = REPO_ROOT / "supabase" / "migrations"
SQL_FILE = MIGRATIONS_DIR / "0007_correct_variant_59.sql"

VARIANT_ID = 59
EPA_VEHICLE_ID = "25112"
AI_CALL_DATE = "2026-11-16"

# Values from the approved dry-run. Sourced, not hand-typed:
#   - displ/cyl from EPA id 25112
#   - engine label from buildEngineLabel(6.0, 8, "v")
#   - hp + curb + ai_trim from the one approved AI call
NEW = {
    "displacement_l": 6.0,
    "cylinders": 8,
    "engine": "6.0L V8",
    "horsepower": 361,
    "curb_weight_lb": 3995,
    "ai_trim_for_engine": "GT",
    "ai_self_confidence": "high",
    "ai_citations": [
        "https://www.cars.com/research/pontiac-g8-2008/specs/293265/",
        "https://www.velocityjournal.com/models/16827/configuration/30435",
        "https://fastestlaps.com/models/pontiac-g8-gt",
        "https://consumerguide.com/used/2008-09-pontiac-g8/",
    ],
    "ai_notes": (
        "The 6.0L V8 (L76/LS2, SAE net 361 hp) is GT-only; the base G8 uses a 3.6L V6. "
        "The vPIC 4.6L LD8 decode conflicts with the EPA 6.0L V8 and was disregarded. "
        "Curb weight is the 3,995 lb figure given for the GT."
    ),
}


def load_env() -> None:
    from dotenv import load_dotenv  # type: ignore
    if ROOT_ENV.exists():
        load_dotenv(ROOT_ENV, override=False)
    if WEB_ENV_LOCAL.exists():
        load_dotenv(WEB_ENV_LOCAL, override=False)
    for k in ("SUPABASE_URL", "SUPABASE_KEY"):
        if not os.environ.get(k):
            raise SystemExit(f"{k} missing (expected in root .env or web/.env.local)")


def supabase_client():
    from supabase import create_client  # type: ignore
    return create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_KEY"])


def sql_quote(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def build_new_provenance(old_prov: dict) -> dict:
    """Merge the D57 conflict fields into existing provenance, preserving
    everything else. Horsepower provenance is replaced with the new AI
    call's output."""
    prov = dict(old_prov or {})
    trim_prov = dict(prov.get("trim") or {})
    trim_prov.update({
        "check_me": True,
        "reason": "vpic_engine_conflict",
        "ai_trim_for_engine": NEW["ai_trim_for_engine"],
        "vpic_engine": {
            "cylinders": 8,
            "displacementL": 4.6,
            "engineModel": "LD8 V-Shaped",
        },
        "epa_engine": {"cylinders": 8, "displacementL": 6.0},
        "engine_source": "epa_override",
        "corrected_at": AI_CALL_DATE,
    })
    prov["trim"] = trim_prov

    prov["horsepower"] = {
        "source": "ai_web_estimate",
        "confidence": "low",
        "ai_self_confidence": NEW["ai_self_confidence"],
        "check_me": True,
        "citations": NEW["ai_citations"],
        "notes": NEW["ai_notes"],
        "corrected_at": AI_CALL_DATE,
    }
    prov["curb_weight_lb"] = {
        "source": "ai_web_estimate",
        "confidence": "low",
        "ai_self_confidence": NEW["ai_self_confidence"],
        "check_me": True,
        "citations": NEW["ai_citations"],
        "corrected_at": AI_CALL_DATE,
    }
    prov["displacement_l"] = {
        "source": f"epa_vehicle:{EPA_VEHICLE_ID}",
        "confidence": "high",
        "corrected_at": AI_CALL_DATE,
    }
    prov["engine"] = {
        "source": "built_from_resolved_fields",
        "formula": "buildEngineLabel(displacement_l, cylinders, engine_configuration)",
        "corrected_at": AI_CALL_DATE,
    }
    return prov


def build_fields_diff(v59: dict) -> dict:
    """The old/new/source diff that lands in variant_corrections.fields."""
    return {
        "displacement_l": {
            "old": v59["displacement_l"], "new": NEW["displacement_l"],
            "source": f"epa_vehicle:{EPA_VEHICLE_ID}",
        },
        "cylinders": {
            "old": v59["cylinders"], "new": NEW["cylinders"],
            "source": f"epa_vehicle:{EPA_VEHICLE_ID} (unchanged)",
        },
        "engine": {
            "old": v59["engine"], "new": NEW["engine"],
            "source": "built_from_resolved_fields (buildEngineLabel)",
        },
        "horsepower": {
            "old": v59["horsepower"], "new": NEW["horsepower"],
            "source": f"ai_web_estimate (D57 prompt, one approved call on {AI_CALL_DATE})",
        },
        "curb_weight_lb": {
            "old": v59["curb_weight_lb"], "new": NEW["curb_weight_lb"],
            "source": f"ai_web_estimate (same call on {AI_CALL_DATE})",
        },
        "trim": {
            "old": v59["trim"], "new": v59["trim"],
            "source": "unchanged (identity key)",
        },
        "provenance.trim.ai_trim_for_engine": {
            "old": None, "new": NEW["ai_trim_for_engine"],
            "source": f"ai_web_estimate (same call on {AI_CALL_DATE})",
        },
    }


def precheck() -> int:
    load_env()
    sb = supabase_client()

    # Guard: if the CORR-B correction has already been applied, the live
    # variant row now holds the "new" values, so regenerating the SQL
    # would emit a bogus old=new diff and clobber the applied migration
    # on disk. Refuse.
    existing = sb.table("variant_corrections").select("id") \
        .eq("variant_id", VARIANT_ID) \
        .eq("reason", "vpic_engine_conflict + hp re-estimate (D57 CORR-B)") \
        .execute().data
    if existing:
        print("CORR-B already applied: variant_corrections has a row for variant 59 "
              f"with the CORR-B reason (id={existing[0]['id']}).")
        print(f"The historical SQL lives at {SQL_FILE.relative_to(REPO_ROOT)} and must "
              "not be regenerated. Run `verify` to read back the applied state.")
        return 3

    v59 = sb.table("variants").select("*").eq("id", VARIANT_ID).single().execute().data
    print("--- variant 59 current state ---")
    for k in ("id", "generation_id", "year", "trim", "body", "drivetrain",
              "displacement_l", "cylinders", "horsepower", "curb_weight_lb",
              "engine", "engine_configuration"):
        print(f"  {k}: {v59.get(k)!r}")

    # Collision check on the resolved identity (NULLS NOT DISTINCT).
    q = sb.table("variants").select("id").eq("generation_id", v59["generation_id"]) \
        .eq("year", v59["year"]).eq("trim", v59["trim"])
    for col, val in (("body", v59.get("body")), ("drivetrain", v59.get("drivetrain"))):
        q = q.is_(col, "null") if val is None else q.eq(col, val)
    q = q.eq("displacement_l", NEW["displacement_l"])
    rows = q.execute().data
    collision_ok = all(r["id"] == VARIANT_ID for r in rows)
    print()
    print(f"--- collision check at resolved identity (..., displacement_l={NEW['displacement_l']}) ---")
    print(f"  rows: {rows}")
    print(f"  verdict: {'OK' if collision_ok else 'COLLISION — aborting'}")
    if not collision_ok:
        return 2

    new_prov = build_new_provenance(v59.get("provenance") or {})
    fields_diff = build_fields_diff(v59)

    sql = []
    sql.append("-- v0.2b migration 0007: variant 59 correction (D57 CORR-B).")
    sql.append("-- One transaction. No schema change -- data correction for a single")
    sql.append("-- row, and the matching variant_corrections audit insert.")
    sql.append(f"-- Generated by scripts/d57_correct_variant_59.py on {AI_CALL_DATE}.")
    sql.append("--")
    sql.append(f"-- THIS MIGRATION MUST NOT BE RE-RUN. Applied on {AI_CALL_DATE}; the")
    sql.append("-- idempotency guard below raises on a second run.")
    sql.append("--")
    sql.append("-- Every new value is sourced:")
    sql.append("--   - displacement_l, cylinders : EPA fueleconomy.gov vehicle id 25112")
    sql.append("--   - engine label              : buildEngineLabel(resolved displ+cyl+cfg)")
    sql.append(f"--   - horsepower, curb_weight_lb, ai_trim_for_engine : one approved AI call ({AI_CALL_DATE})")
    sql.append("")
    sql.append("begin;")
    sql.append("")
    sql.append("-- Idempotency guard: if a variant_corrections row already records this")
    sql.append("-- same CORR-B correction for variant 59, abort. Keeps a re-paste of")
    sql.append("-- the file from writing a duplicate correction row.")
    sql.append("do $$")
    sql.append("declare n int;")
    sql.append("begin")
    sql.append("  select count(*) into n from public.variant_corrections")
    sql.append(f"    where variant_id = {VARIANT_ID}")
    sql.append("      and reason = 'vpic_engine_conflict + hp re-estimate (D57 CORR-B)';")
    sql.append("  if n > 0 then")
    sql.append("    raise exception '0007 already applied (variant_corrections has % matching rows for variant 59)', n;")
    sql.append("  end if;")
    sql.append("end $$;")
    sql.append("")
    sql.append("-- Re-check the collision inside the transaction. Raises if any OTHER")
    sql.append("-- row would collide at the resolved identity key.")
    sql.append("do $$")
    sql.append("declare n int;")
    sql.append("begin")
    sql.append(f"  select count(*) into n from public.variants")
    sql.append(f"    where generation_id = {v59['generation_id']}")
    sql.append(f"      and year = {v59['year']}")
    sql.append(f"      and trim = {sql_quote(v59['trim'])}")
    sql.append(f"      and body = {sql_quote(v59['body'])}")
    sql.append(f"      and drivetrain = {sql_quote(v59['drivetrain'])}")
    sql.append(f"      and displacement_l = {NEW['displacement_l']}")
    sql.append(f"      and id <> {VARIANT_ID};")
    sql.append("  if n > 0 then")
    sql.append("    raise exception 'collision at resolved variant_identity_uq (expected 0 other rows, got %)', n;")
    sql.append("  end if;")
    sql.append("end $$;")
    sql.append("")
    sql.append("update public.variants set")
    sql.append(f"  displacement_l = {NEW['displacement_l']},")
    sql.append(f"  cylinders      = {NEW['cylinders']},")
    sql.append(f"  engine         = {sql_quote(NEW['engine'])},")
    sql.append(f"  horsepower     = {NEW['horsepower']},")
    sql.append(f"  curb_weight_lb = {NEW['curb_weight_lb']},")
    sql.append(f"  provenance     = {sql_quote(json.dumps(new_prov))}::jsonb")
    sql.append(f"where id = {VARIANT_ID};")
    sql.append("")
    sql.append("insert into public.variant_corrections (variant_id, reason, fields, corrected_by)")
    sql.append("values (")
    sql.append(f"  {VARIANT_ID},")
    sql.append("  'vpic_engine_conflict + hp re-estimate (D57 CORR-B)',")
    sql.append(f"  {sql_quote(json.dumps(fields_diff))}::jsonb,")
    sql.append("  'd57_correct_variant_59.py'")
    sql.append(");")
    sql.append("")
    sql.append("commit;")
    sql.append("")

    MIGRATIONS_DIR.mkdir(parents=True, exist_ok=True)
    SQL_FILE.write_text("\n".join(sql), encoding="utf-8")
    print()
    print(f"--- wrote {SQL_FILE.relative_to(REPO_ROOT)} ---")
    print("Paste that file into the Supabase SQL editor and run it, then:")
    print("  python -m scripts.d57_correct_variant_59 verify")
    return 0


def verify() -> int:
    load_env()
    sb = supabase_client()
    v59 = sb.table("variants").select("*").eq("id", VARIANT_ID).single().execute().data
    print("--- variant 59 after correction ---")
    for k in ("id", "generation_id", "year", "trim", "body", "drivetrain",
              "displacement_l", "cylinders", "horsepower", "curb_weight_lb",
              "engine", "engine_configuration"):
        print(f"  {k}: {v59.get(k)!r}")
    print("  provenance.trim:", json.dumps((v59.get("provenance") or {}).get("trim"), indent=2))
    print("  provenance.horsepower:", json.dumps((v59.get("provenance") or {}).get("horsepower"), indent=2))
    print("  provenance.curb_weight_lb:", json.dumps((v59.get("provenance") or {}).get("curb_weight_lb"), indent=2))
    print()

    corr = sb.table("variant_corrections").select("*") \
        .eq("variant_id", VARIANT_ID).order("corrected_at", desc=True).limit(1).execute().data
    print("--- latest variant_corrections row for variant 59 ---")
    if not corr:
        print("  (none)")
        return 2
    row = corr[0]
    for k in ("id", "variant_id", "reason", "corrected_by", "corrected_at"):
        print(f"  {k}: {row.get(k)!r}")
    print("  fields:")
    print(json.dumps(row.get("fields"), indent=2))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("phase", choices=("precheck", "verify"))
    args = ap.parse_args()
    return precheck() if args.phase == "precheck" else verify()


if __name__ == "__main__":
    sys.exit(main())
