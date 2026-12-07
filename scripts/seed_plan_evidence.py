"""Evidence script for outputs/seed/PLAN.md. Reads
outputs/spike-4/backbone.csv and writes raw-row snippets plus
counts to outputs/seed/plan_evidence/. No network, no AI."""
from __future__ import annotations

import csv
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BB = ROOT / "outputs" / "spike-4" / "backbone.csv"
OUT = ROOT / "outputs" / "seed" / "plan_evidence"
OUT.mkdir(parents=True, exist_ok=True)


def main() -> None:
    rows = list(csv.DictReader(open(BB, encoding="utf-8")))
    r2k = [r for r in rows if int(r["year"]) >= 2000]

    # -- 1. BMW M eng_dscr rows (any year) ----------------------
    with open(OUT / "bmw_m_rows.txt", "w", encoding="utf-8") as f:
        f.write("# BMW rows with base_model='M' or model_raw contains 'M3'/'M Coupe'/'M Roadster'\n")
        f.write("# Columns: year model_raw base_model displ cyl s_charger t_charger atv_type eng_dscr\n\n")
        for r in rows:
            if r["make_raw"] != "BMW":
                continue
            mr = r.get("model_raw", "") or ""
            bm = r.get("base_model", "") or ""
            if bm == "M" or "M3" in mr or "M Coupe" in mr or "M Roadster" in mr:
                f.write(
                    f"{r['year']} {mr:22s} base={bm:8s} "
                    f"{r['displacement_l']:4s}L c={r['cylinders']} "
                    f"sC={r['s_charger']!r} tC={r['t_charger']!r} "
                    f"atv={r['atv_type']!r} eng_dscr={r['eng_dscr']!r}\n"
                )

    # -- 2. 2015 Mustang rows -----------------------------------
    with open(OUT / "mustang_2015.txt", "w", encoding="utf-8") as f:
        f.write("# 2015 Ford Mustang rows\n\n")
        for r in r2k:
            if r["year"] == "2015" and r["make_raw"] == "Ford" and "Mustang" in (r["model_raw"] or ""):
                f.write(
                    f"{r['year']} {r['model_raw']:25s} base={r['base_model']:10s} "
                    f"{r['displacement_l']:4s}L c={r['cylinders']} "
                    f"sC={r['s_charger']!r} tC={r['t_charger']!r} "
                    f"atv={r['atv_type']!r} eng_dscr={r['eng_dscr']!r}\n"
                )

    # -- 3. NSX rows --------------------------------------------
    with open(OUT / "nsx_rows.txt", "w", encoding="utf-8") as f:
        f.write("# Acura NSX rows (all years)\n\n")
        for r in rows:
            if r["make_raw"] == "Acura" and (r.get("base_model") == "NSX"):
                f.write(
                    f"{r['year']} {r['model_raw']:20s} base={r['base_model']} "
                    f"{r['displacement_l']}L c={r['cylinders']} "
                    f"sC={r['s_charger']!r} tC={r['t_charger']!r} "
                    f"atv={r['atv_type']!r} eng_dscr={r['eng_dscr']!r}\n"
                )

    # -- 4. Honda Insight rows ----------------------------------
    with open(OUT / "insight_rows.txt", "w", encoding="utf-8") as f:
        f.write("# Honda Insight rows (all years)\n\n")
        for r in rows:
            if r["make_raw"] == "Honda" and (r.get("base_model") == "Insight"):
                f.write(
                    f"{r['year']} {r['model_raw']:25s} base={r['base_model']} "
                    f"{r['displacement_l']}L c={r['cylinders']} "
                    f"sC={r['s_charger']!r} tC={r['t_charger']!r} "
                    f"atv={r['atv_type']!r} eng_dscr={r['eng_dscr']!r}\n"
                )

    # -- 5. Camaro 6.2 fingerprints across 2010-2024 ------------
    with open(OUT / "camaro_6_2.txt", "w", encoding="utf-8") as f:
        f.write("# Chevrolet Camaro 6.2 L rows 2010+\n\n")
        for r in r2k:
            if (r["make_raw"] == "Chevrolet"
                    and (r.get("base_model") == "Camaro")
                    and r.get("displacement_l") == "6.2"):
                f.write(
                    f"{r['year']} {r['model_raw']:35s} "
                    f"{r['displacement_l']}L c={r['cylinders']} "
                    f"sC={r['s_charger']!r} tC={r['t_charger']!r} "
                    f"atv={r['atv_type']!r} eng_dscr={r['eng_dscr']!r} "
                    f"trany={r['trany_raw']!r}\n"
                )
        # Also distinct fingerprints
        fps = set()
        for r in r2k:
            if (r["make_raw"] == "Chevrolet"
                    and r.get("base_model") == "Camaro"
                    and r.get("displacement_l") == "6.2"):
                fps.add((r["year"], r["s_charger"], r["t_charger"], r["atv_type"]))
        f.write("\n# Distinct (year, s_charger, t_charger, atv_type) fingerprints:\n")
        for fp in sorted(fps):
            f.write(f"  {fp}\n")

    # -- 6. Trap: Mustang S550 5.0, Boss 302, Camaro 6.2 ---------
    def fp(r):
        return (r["make_raw"], r.get("base_model", ""),
                r.get("displacement_l", ""), r.get("cylinders", ""),
                r.get("s_charger", ""), r.get("t_charger", ""),
                r.get("atv_type", ""))

    trap_fps = set()
    # S550 Mustang 5.0 (2015+)
    for r in r2k:
        if r["make_raw"] == "Ford" and r.get("base_model") == "Mustang" \
                and r.get("displacement_l") == "5.0" and int(r["year"]) >= 2015:
            trap_fps.add(("S550 Mustang 5.0",) + fp(r))
    # S197 Mustang 5.0 (2011-2014)
    for r in r2k:
        if r["make_raw"] == "Ford" and r.get("base_model") == "Mustang" \
                and r.get("displacement_l") == "5.0" and 2011 <= int(r["year"]) <= 2014:
            trap_fps.add(("S197 Mustang 5.0",) + fp(r))
    # Camaro 6.2 5th+6th gen
    for r in r2k:
        if r["make_raw"] == "Chevrolet" and r.get("base_model") == "Camaro" \
                and r.get("displacement_l") == "6.2":
            trap_fps.add(("Camaro 6.2",) + fp(r))
    # GTI 2.0T and Golf R 2.0T across model_raw
    for r in r2k:
        if r["make_raw"] == "Volkswagen" and r.get("base_model") == "Golf/GTI" \
                and r.get("displacement_l") == "2.0" and r.get("cylinders") == "4" \
                and r.get("t_charger") == "T":
            trap_fps.add(("VW 2.0T Golf/GTI",) + fp(r))
    # Subaru WRX 2.5T + STI (both base_model = WRX from 2015, Impreza/Outback Sport before)
    for r in r2k:
        if r["make_raw"] == "Subaru" and r.get("displacement_l") == "2.5" \
                and r.get("cylinders") == "4" and r.get("t_charger") == "T":
            trap_fps.add(("Subaru 2.5T",) + fp(r))

    with open(OUT / "trap_fingerprints.txt", "w", encoding="utf-8") as f:
        f.write("# Distinct engine fingerprints (pre-generation) in each trap set\n\n")
        current = None
        for item in sorted(trap_fps):
            name = item[0]
            key = item[1:]
            if name != current:
                f.write(f"\n## {name}\n")
                current = name
            f.write(f"  {key}\n")
        # Summary counts
        from collections import Counter as _C
        c = _C(item[0] for item in trap_fps)
        f.write("\n## Counts\n")
        for k, v in sorted(c.items()):
            f.write(f"  {k}: {v} distinct fingerprint(s)\n")

    # -- 7. eng_dscr token distribution + identity-looking ------
    tok_count = Counter()
    for r in r2k:
        ed = (r.get("eng_dscr") or "").strip()
        if not ed:
            continue
        for t in ed.replace(",", " ").split():
            tok_count[t.upper()] += 1
    with open(OUT / "eng_dscr_tokens.txt", "w", encoding="utf-8") as f:
        f.write("# eng_dscr tokens 2000+, sorted by count (desc)\n\n")
        for tok, n in tok_count.most_common():
            f.write(f"{n:6d}  {tok}\n")

    # Identity-looking: tokens that are not well-known tax/injection/valve tags
    known_noise = {
        "GUZZLER", "FFS", "SIDI", "VTEC", "VTECE", "VTEC-E", "DOHC",
        "SOHC", "DOHC-VTEC", "HEV", "PHEV", "MHEV", "MH", "BEV",
        "TURBO", "SUPERCHARGED", "SIDI,16V", "SIDI,SUV", "MULTIAIR",
        "ECOBOOST", "ECOBST", "DIESEL", "GDI", "FSI", "TSI", "TFSI",
        "CRD", "CRDI", "MOTORSPORT", "ADVANCED", "RWDTECH", "4X4",
        "4WD", "AWD", "FWD", "RWD", "FLEX", "E85", "ETHANOL", "CNG",
        "LPG", "NATURAL", "GAS", "DIRECT", "INJECTION", "VARIABLE",
        "CYL", "CYLINDER", "ENGINE", "TWIN", "TURBOCHARGED", "T",
    }
    identity_like = [(t, n) for t, n in tok_count.items() if t not in known_noise]
    identity_like.sort(key=lambda x: -x[1])
    with open(OUT / "eng_dscr_identity_like.txt", "w", encoding="utf-8") as f:
        f.write("# eng_dscr tokens that are NOT common noise, sorted by count desc\n")
        f.write("# (candidate 'trim or engine identity' tokens)\n\n")
        for tok, n in identity_like[:150]:
            f.write(f"{n:6d}  {tok}\n")

    # -- 8. Distinct family count ------------------------------
    fams = set((r["make_raw"], r.get("base_model", "")) for r in r2k)
    fams_nonblank = set((r["make_raw"], r.get("base_model", "")) for r in r2k if r.get("base_model"))
    with open(OUT / "family_counts.txt", "w", encoding="utf-8") as f:
        f.write(f"2000+ rows: {len(r2k)}\n")
        f.write(f"distinct (make, base_model) incl blank: {len(fams)}\n")
        f.write(f"distinct (make, base_model) nonblank: {len(fams_nonblank)}\n")

    # -- 9. Truth families count -------------------------------
    truth = list(csv.DictReader(open(ROOT / "data" / "spike4" / "truth.csv", encoding="utf-8")))
    truth_fams = set()
    unmatched = []
    for t in truth:
        if int(t["year"]) < 2000:
            continue
        yr, mk = int(t["year"]), t["make"]
        mdl = (t["model"] or "").upper()
        cands = [r for r in r2k
                 if r["year"] == str(yr) and r["make_raw"].upper() == mk.upper()]
        hit = None
        for r in cands:
            first_tok = mdl.split()[0] if mdl else ""
            if first_tok and (
                    first_tok in (r["model_raw"] or "").upper()
                    or first_tok in (r["base_model"] or "").upper()):
                hit = (r["make_raw"], r["base_model"])
                break
        if hit:
            truth_fams.add(hit)
        else:
            unmatched.append(t)
    with open(OUT / "truth_families.txt", "w", encoding="utf-8") as f:
        f.write(f"# Distinct EPA families covered by 2000+ truth rows: {len(truth_fams)}\n\n")
        for fam in sorted(truth_fams):
            f.write(f"{fam}\n")
        f.write(f"\n# Truth rows that did not map: {len(unmatched)}\n")
        for t in unmatched:
            f.write(f"{t['id']} {t['year']} {t['make']} {t['model']}\n")

    # -- 10. 2022 Golf R rows ----------------------------------
    with open(OUT / "golf_r_2022.txt", "w", encoding="utf-8") as f:
        f.write("# 2022 VW rows in Golf/GTI family with 'Golf R' in model_raw\n\n")
        hit = False
        for r in r2k:
            if r["year"] == "2022" and r["make_raw"] == "Volkswagen" \
                    and "Golf R" in (r["model_raw"] or ""):
                hit = True
                f.write(
                    f"{r['year']} {r['model_raw']:25s} base={r['base_model']} "
                    f"{r['displacement_l']}L c={r['cylinders']} "
                    f"tC={r['t_charger']!r} eng_dscr={r['eng_dscr']!r}\n"
                )
        if not hit:
            f.write("(no Golf R row for 2022 in backbone)\n")


if __name__ == "__main__":
    main()
    print("wrote evidence to", OUT)
