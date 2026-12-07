"""Build the public review copy of this repo (D66) and check it.

Copies the include list from this repo's working tree into a sibling
folder (default ../dream-garage-public), applies the scrub edits, runs
gitleaks, a regex scan and both test suites, and writes a checks file.
It never runs git add/commit in either repo: review the result and
commit the public folder yourself.

Steps:
  1. Copy: every file git sees in this repo (tracked plus untracked
     not-ignored), filtered by INCLUDE / EXCLUDE below. The public
     folder is emptied first, keeping only its .git.
  2. Edit: README.md from docs/public-readme-draft.md; CLAUDE.md phase
     line; VINs in MASK_FILES masked to ***last6; real VINs and listing
     IDs swapped for made-up ones; literal edits.
  3. Check: gitleaks (no-git mode) and a regex scan for VINs, listing
     URLs, emails and phone numbers. Any gitleaks finding or any scan
     hit off the allowlist stops the run (exit 1) before the tests.
  4. Test: npm ci + npm run test:run in web/, and the seed tests.
  5. Write the checks file (written on failure too, marked FAILED).

Private scrub data (real VINs, real listing IDs, personal details) is
not in this file, since scripts/ is itself published. It is read from
a gitignored JSON file (--private, default
outputs/public-copy/scrub_private.json) with keys:
  vin_map         {real_vin: made_up_vin}
  listing_id_map  {real_id: fake_id}
  literal_edits   [{path, old, new, count}]
Every made-up VIN keeps positions 1-8 and 10-11 of the real one with a
new serial; its check digit is re-verified here on every run.

Usage (repo root, venv python):
  python scripts/public/sync_public.py [--dest DIR] [--private FILE]
         [--checks FILE] [--no-tests]

Stdlib only. Needs gitleaks on PATH (or GITLEAKS=path), node/npm.
"""
from __future__ import annotations

import argparse
import datetime as dt
import difflib
import fnmatch
import glob
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]

# ---------------------------------------------------------------- copy rules

ROOT_FILES = {
    "CLAUDE.md", "DEV-PROCESS.md", ".env.example", ".gitignore",
    ".gitattributes", ".pre-commit-config.yaml", "requirements.txt",
    ".claude/settings.json",
}
INCLUDE_PREFIX = (
    "web/", "scripts/", "supabase/", "spikes/",
    "docs/decisions.md", "docs/specs/", "docs/research/",
    "docs/game-design.md", "docs/design.md", "docs/design/", "docs/stack.md",
    "data/prompts/", "data/reference/", "data/seed/", "data/spike4/",
)
INCLUDE_EXACT = {
    "data/raw/epa/MANIFEST.md", "data/car-art/README.md",
    "data/car-art/manifest.json",
}
EXCLUDE = (
    "outputs/*", "data/samples/*", "data/garages/*",
    "docs/public-readme-draft.md", "docs/handoff/*",
    "spikes/*/links.txt", "spikes/spike_4/make_crosswalk*.csv",
    "spikes/spike_4/pdf_text/*",
    ".env", "*/.env", ".env.*", "*/.env.*", "*.env.local",
    "*/node_modules/*", "*/.next/*", "*__pycache__*",
    ".claude/settings.local.json",
)
SPIKE_EXTS = (".py", ".ts", ".md", ".csv")
# Paths that must never reach the public folder, checked after copying.
FORBIDDEN = re.compile(
    r"(^|/)\.env($|\.(?!example$))|^outputs/|^data/samples/|^data/garages/"
    r"|links\.txt$|make_crosswalk.*\.csv$|/pdf_text/|public-readme-draft"
    r"|settings\.local\.json$")


def allowed(p: str) -> bool:
    if p == ".env.example":
        return True
    if any(fnmatch.fnmatch(p, e) for e in EXCLUDE):
        return False
    if p.startswith("spikes/") and not p.endswith(SPIKE_EXTS):
        return False
    return (p in ROOT_FILES or p in INCLUDE_EXACT
            or p.startswith(INCLUDE_PREFIX))

# ---------------------------------------------------------------- edits

MASK_FILES = ("docs/research/spike-0-results.md",)

PHASE_OLD = (
    "**Current phase: v0.2** (`docs/specs/v0.2-catalog-and-sleeper-agents.md`):"
    " connect the app to the Supabase catalog and score the Sleeper Agents"
    " prompt per `docs/game-design.md` and D46-D53. The app lives in")
PHASE_NEW = (
    "**Current phase: seed build, Part 1** (`docs/specs/seed-build.md`):"
    " build the catalog seed offline for model years 2000+ from EPA's vehicle"
    " file (families, generations, engine ratings) per D60-D65, with a review"
    " queue for anything uncertain. v0.1, v0.2 and v0.2b are done. The app"
    " lives in")

# Comments that become false once the VINs are swapped. No real data here.
PUBLIC_LITERAL_EDITS = [
    ("CLAUDE.md", PHASE_OLD, PHASE_NEW, 1),
    ("web/src/lib/intake/__tests__/vin.test.ts",
     "// VIN format + ISO 3779 check-digit tests. Known-good VINs come from\n"
     "// Spike 0's own sample (data/samples/coverage-sample-2026-10-25.csv) and\n",
     "// VIN format + ISO 3779 check-digit tests. Known-good VINs are made-up\n"
     "// VINs with valid check digits (real model patterns, invented serials) and\n",
     1),
    ("web/src/lib/intake/__tests__/vin.test.ts",
     "// From Spike 0 sample (check digit X).", "// Made-up VIN (check digit X).", 1),
    ("web/src/lib/intake/__tests__/vin.test.ts",
     "// From Spike 0 sample.", "// Made-up VIN.", 2),
    ("web/src/lib/intake/__tests__/vin.test.ts",
     "// Spike 0 VIN with check digit flipped.",
     "// Made-up VIN with check digit flipped.", 1),
]

# ---------------------------------------------------------------- VIN helpers

_TR = {**{str(d): d for d in range(10)},
       **dict(zip("ABCDEFGH", range(1, 9))), **dict(zip("JKLMN", range(1, 6))),
       "P": 7, "R": 9, **dict(zip("STUVWXYZ", range(2, 10)))}
_W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
VIN_RE = re.compile(r"(?<![A-Za-z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Za-z0-9])", re.I)


def check_digit(v: str) -> str:
    s = sum(_TR[c] * w for c, w in zip(v.upper(), _W)) % 11
    return "X" if s == 10 else str(s)


def check_ok(v: str) -> bool:
    return v[8].upper() == check_digit(v)


def looks_like_vin(s: str) -> bool:
    return bool(re.search(r"\d", s) and re.search(r"[A-Za-z]", s))

# ---------------------------------------------------------------- scan rules

NHTSA_EXAMPLE = {"1M8GDM9AXKP042788"}
# Test VINs that were already fake: placeholders, or invented serials (some
# with an invalid check digit). None is a real vehicle.
SYNTHETIC_VINS = {
    "11111111111111111", "11111111111111112", "1111111111111111A",
    "2222222222222222B", "1M8GDM9A0KP042788", "6G2EC57Y58L999999",
    "6G2EP57W99L300001", "WP0AB29806U780123", "WP0AB29826U780123",
    "WP0AB29846U781999", "WP0AB29847U700001",
    # Dec 7, 2026 tests: invented W8 Passat serial (valid check digit) and
    # an invented CLS550 serial.
    "WVWZK63BX3E571620", "WDDLJ7DB0CA000000",
}
# Listing IDs invented for tests (the Akamai block fixture). Real IDs and
# their fakes live in the private scrub file, not here.
SYNTHETIC_LISTING_IDS = {"700000004"}
HOSTS = (r"(?:autotrader\.com|cars\.com|cargurus\.com|carvana\.com|carmax\.com"
         r"|truecar\.com|ebay\.com|facebook\.com|craigslist\.org|fb\.com)")
URL_RE = re.compile(r"(?:https?://)?(?:[\w-]+\.)*" + HOSTS
                    + r"(?:/[^\s\"'<>)`|\]]*)?", re.I)
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?<![\w.$-])(?:\+?1[-. ])?\(?[2-9]\d{2}\)?[-. ]"
                      r"[2-9]\d{2}[-. ]\d{4}(?![\w.-])")
RESEARCH_SPEC_FILES = ("data/spike4/truth.csv",
                       "supabase/migrations/0007_correct_variant_59.sql")
PLACEHOLDER_TAIL = re.compile(
    r"/(x|z|123|some-id|foo)/?$|/123\.html$|listingId=1$")


def classify_vin(rel: str, line: str, v: str, made_up: set[str]) -> str | None:
    """Return a label, or None if the hit is off the allowlist."""
    if rel == "web/package-lock.json" and "integrity" in line:
        return "false positive: npm sha512 integrity hash fragment"
    if v in NHTSA_EXAMPLE:
        return "allowed: NHTSA public example"
    if v in made_up:
        return ("allowed: made-up (check digit "
                + ("valid" if check_ok(v) else "deliberately wrong") + ")")
    if v in SYNTHETIC_VINS:
        return "allowed: pre-existing synthetic test VIN"
    if v.isdigit() and not check_ok(v):
        return "not a VIN (digits only, bad check digit)"
    return None


def classify_url(rel: str, u: str, made_up: set[str], fake_ids: set[str]) -> str | None:
    if "cars.com/research/" in u and rel in RESEARCH_SPEC_FILES:
        return "allowed: cars.com /research/ spec page"
    if rel.startswith("docs/research/") and re.search(
            r"terms|legal|conditions|policy|privacy|user-agreement", u, re.I):
        return "allowed: terms-of-service link in research doc"
    if rel.startswith("docs/research/") and re.search(
            r"(developer|edp)\.ebay\.com", u):
        return "allowed: eBay developer license/API doc in research doc"
    if re.search(r"cars\.com/(research/|carspecs|porsche)", u) \
            and "vehicledetail" not in u:
        return "allowed: cars.com spec page or truncated test URL (not a listing)"
    if rel.startswith(("web/", "spikes/", "scripts/")) and (
            any(x in u.upper() for x in NHTSA_EXAMPLE | made_up)
            or PLACEHOLDER_TAIL.search(u)
            or any(u.rstrip("/").endswith("/" + i) for i in fake_ids | SYNTHETIC_LISTING_IDS)):
        return "allowed: synthetic placeholder URL in code (fake ID or VIN)"
    return None


def scan(root: Path, made_up: set[str], fake_ids: set[str]) -> tuple[dict, int]:
    hits: dict[str, list] = {"vin": [], "url": [], "email": [], "phone": []}
    files = 0
    for f in sorted(root.rglob("*")):
        rel = f.relative_to(root).as_posix()
        if not f.is_file() or rel.startswith((".git/", "web/node_modules/",
                                              "web/.next/")):
            continue
        try:
            text = f.read_bytes().decode("utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        files += 1
        for ln, line in enumerate(text.splitlines(), 1):
            for m in VIN_RE.finditer(line):
                v = m.group(0).upper()
                if v.isalpha() or not re.search(r"\d", v):
                    continue
                if v.isdigit() and v not in SYNTHETIC_VINS and not check_ok(v):
                    continue
                hits["vin"].append((rel, ln, m.group(0),
                                    classify_vin(rel, line, v, made_up)))
            for m in URL_RE.finditer(line):
                u = m.group(0)
                if "/" not in u.split("://")[-1]:
                    continue  # bare domain mention, not a URL
                hits["url"].append((rel, ln, u,
                                    classify_url(rel, u, made_up, fake_ids)))
            for m in EMAIL_RE.finditer(line):
                hits["email"].append((rel, ln, m.group(0), None))
            for m in PHONE_RE.finditer(line):
                hits["phone"].append((rel, ln, m.group(0), None))
    return hits, files

# ---------------------------------------------------------------- helpers


def run(cmd: list[str], cwd: Path, timeout: int = 900) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=timeout)


def find_gitleaks() -> str:
    for c in (os.environ.get("GITLEAKS"), shutil.which("gitleaks")):
        if c and Path(c).exists():
            return c
    pattern = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft",
                           "WinGet", "Packages", "Gitleaks*", "gitleaks.exe")
    found = glob.glob(pattern)
    if found:
        return found[0]
    sys.exit("gitleaks not found: put it on PATH or set GITLEAKS")


def _force_remove(func, path, _exc):
    os.chmod(path, stat.S_IWRITE)
    func(path)


def empty_dest(dest: Path) -> None:
    """Delete everything in dest except .git. Refuses unsafe targets."""
    if dest.resolve() == REPO or REPO in dest.resolve().parents:
        sys.exit(f"refusing: {dest} is inside the private repo")
    if not dest.exists():
        dest.mkdir(parents=True)
        return
    entries = [e for e in dest.iterdir() if e.name != ".git"]
    if entries and not (dest / ".git").is_dir():
        sys.exit(f"refusing: {dest} is not empty and has no .git; "
                 "is it really the public copy?")
    for e in entries:
        if e.is_dir() and not e.is_symlink():
            shutil.rmtree(e, onerror=_force_remove)
        else:
            e.unlink()


def replace_exact(dest: Path, rel: str, old: str, new: str, count: int, log: list) -> None:
    p = dest / rel
    t = p.read_bytes().decode("utf-8")
    n = t.count(old)
    if n != count:
        raise SystemExit(f"edit failed: {rel}: expected {count} of "
                         f"{old[:60]!r}..., found {n}. Source changed; "
                         "update the edit and rerun.")
    p.write_bytes(t.replace(old, new).encode("utf-8"))
    log.append(f"{rel}: replaced {n}x {old[:50]!r}...")


def changed_lines(a: str, b: str) -> tuple[int, int]:
    plus = minus = 0
    for line in difflib.unified_diff(a.splitlines(), b.splitlines(), n=0, lineterm=""):
        if line.startswith("+") and not line.startswith("+++"):
            plus += 1
        elif line.startswith("-") and not line.startswith("---"):
            minus += 1
    return plus, minus


SEED_RUNNER = r"""
import importlib, pathlib, sys, traceback
root = pathlib.Path(sys.argv[1]).resolve(); sys.path.insert(0, str(root))
ok = bad = 0
for f in sorted((root / "scripts/seed/tests").glob("test_*.py")):
    mod = importlib.import_module("scripts.seed.tests." + f.stem)
    for name in sorted(n for n in dir(mod) if n.startswith("test_")):
        try:
            getattr(mod, name)(); ok += 1
        except Exception:
            bad += 1; print("FAIL", f.stem, name); traceback.print_exc()
print(f"{ok} passed, {bad} failed"); sys.exit(1 if bad or not ok else 0)
"""

# ---------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dest", type=Path, default=REPO.parent / "dream-garage-public")
    ap.add_argument("--private", type=Path,
                    default=REPO / "outputs" / "public-copy" / "scrub_private.json")
    ap.add_argument("--checks", type=Path,
                    default=REPO / "outputs" / "public-copy" / "checks.md")
    ap.add_argument("--no-tests", action="store_true",
                    help="skip npm ci + tests (checks file says so)")
    args = ap.parse_args()
    dest = args.dest.resolve()

    # Private scrub data, validated before anything is touched.
    priv = json.loads(args.private.read_text(encoding="utf-8"))
    vin_map: dict[str, str] = priv["vin_map"]
    id_map: dict[str, str] = priv["listing_id_map"]
    for real, fake in vin_map.items():
        if len(fake) != 17 or fake[:8] != real[:8] or fake[9:11] != real[9:11] \
                or fake[11:] == real[11:]:
            sys.exit(f"bad vin_map entry for ...{real[-6:]}")
        if check_ok(real) and not check_ok(fake):
            sys.exit(f"made-up VIN ...{fake[-6:]} lost its valid check digit")
        if not check_ok(real) and check_ok(fake):
            sys.exit(f"made-up VIN ...{fake[-6:]} should keep a wrong check digit")
    made_up = {v.upper() for v in vin_map.values()}
    fake_ids = set(id_map.values())

    # 1. Copy.
    ls = run(["git", "ls-files", "-co", "--exclude-standard"], REPO)
    if ls.returncode:
        sys.exit(ls.stderr)
    files = [l for l in ls.stdout.splitlines() if l]
    keep = [p for p in files if allowed(p)]
    wip = run(["git", "status", "--porcelain"], REPO).stdout.splitlines()
    wip_kept = [l for l in wip if allowed(l[3:].strip('"'))]
    empty_dest(dest)
    for p in keep:
        out = dest / p
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO / p, out)
    bad_paths = [p for p in keep if FORBIDDEN.search(p)]
    if bad_paths:
        sys.exit("forbidden paths copied: " + ", ".join(bad_paths))
    print(f"copied {len(keep)} files to {dest}")

    # 2. Edits.
    log: list[str] = []
    shutil.copyfile(REPO / "docs" / "public-readme-draft.md", dest / "README.md")
    log.append("README.md = docs/public-readme-draft.md")
    for rel in MASK_FILES:
        p = dest / rel
        t = p.read_bytes().decode("utf-8")
        n = 0

        def _mask(m: re.Match) -> str:
            nonlocal n
            if looks_like_vin(m.group(0)):
                n += 1
                return "***" + m.group(0)[-6:]
            return m.group(0)
        p.write_bytes(VIN_RE.sub(_mask, t).encode("utf-8"))
        log.append(f"{rel}: masked {n} VINs to ***last6")
    swaps: Counter = Counter()
    pairs = [(r, f) for r, f in vin_map.items()] \
        + [(r.lower(), f.lower()) for r, f in vin_map.items()]
    for f in sorted(dest.rglob("*")):
        rel = f.relative_to(dest).as_posix()
        if not f.is_file() or rel.startswith(".git/") or f.name == "package-lock.json":
            continue
        try:
            t = f.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue
        o = t
        for real, fake in pairs:
            if real in t:
                swaps[rel] += t.count(real)
                t = t.replace(real, fake)
        for real, fake in id_map.items():
            t2 = re.sub(r"(?<!\d)" + re.escape(real) + r"(?!\d)", fake, t)
            if t2 != t:
                swaps[rel] += len(re.findall(r"(?<!\d)" + re.escape(real) + r"(?!\d)", t))
                t = t2
        if t != o:
            f.write_bytes(t.encode("utf-8"))
    log.append(f"VIN and listing-ID swaps: {sum(swaps.values())} in {len(swaps)} files")
    for rel, old, new, count in PUBLIC_LITERAL_EDITS:
        replace_exact(dest, rel, old, new, count, log)
    for e in priv.get("literal_edits", []):
        replace_exact(dest, e["path"], e["old"], e["new"], e["count"], log)
    print("\n".join("  " + l for l in log))

    # 3. Checks.
    failures: list[str] = []
    gl = find_gitleaks()
    with tempfile.TemporaryDirectory() as td:
        rep = Path(td) / "gl.json"
        g = run([gl, "detect", "--no-git", "--source", str(dest), "--redact",
                 "--no-banner", "--report-format", "json", "--report-path",
                 str(rep)], dest)
        leaks = json.loads(rep.read_text() or "[]") if rep.exists() else None
    gl_ver = run([gl, "version"], dest).stdout.strip()
    if leaks is None:
        failures.append(f"gitleaks did not produce a report (exit {g.returncode})")
        leaks = []
    elif leaks:
        failures.append(f"gitleaks: {len(leaks)} findings")
    hits, scanned = scan(dest, made_up, fake_ids)
    off = [(k, h) for k, hs in hits.items() for h in hs if h[3] is None]
    if off:
        failures.append(f"scan: {len(off)} hits off the allowlist")

    # 4. Tests (only when the checks are clean).
    tests: list[str] = []
    if failures:
        tests.append("not run: checks failed")
    elif args.no_tests:
        tests.append("not run: --no-tests")
    else:
        npm = shutil.which("npm") or sys.exit("npm not found")
        ci = run([npm, "ci", "--no-audit", "--no-fund"], dest / "web")
        if ci.returncode:
            failures.append("npm ci failed")
            tests.append("npm ci failed:\n" + ci.stderr[-2000:])
        else:
            t = run([npm, "run", "test:run"], dest / "web")
            summary = [l.strip() for l in re.sub(r"\x1b\[[0-9;]*m", "", t.stdout).splitlines()
                       if l.strip().startswith(("Test Files", "Tests "))]
            tests.append("web (vitest): " + ("; ".join(summary) or "no summary")
                         + ("" if t.returncode == 0 else " FAILED"))
            if t.returncode:
                failures.append("web tests failed")
        s = run([sys.executable, "-c", SEED_RUNNER, str(dest)], dest)
        tests.append("seed tests: " + (s.stdout.strip().splitlines() or ["no output"])[-1]
                     + ("" if s.returncode == 0 else " FAILED"))
        if s.returncode:
            failures.append("seed tests failed")
        for pc in dest.rglob("__pycache__"):
            shutil.rmtree(pc, ignore_errors=True)

    # 5. Checks file.
    tree = Counter(p.split("/")[0] + ("/" if "/" in p else "") for p in keep)
    tree2 = Counter("/".join(p.split("/")[:2]) + "/" for p in keep if p.count("/") >= 2)
    diffs = []
    for p in sorted(keep + ["README.md"]):
        src = REPO / ("docs/public-readme-draft.md" if p == "README.md" else p)
        try:
            a = src.read_bytes().decode("utf-8").replace("\r\n", "\n")
            b = (dest / p).read_bytes().decode("utf-8").replace("\r\n", "\n")
        except (UnicodeDecodeError, FileNotFoundError):
            continue
        if a != b:
            pl, mi = changed_lines(a, b)
            diffs.append(f"+{pl} -{mi}  {p}")
    head = run(["git", "rev-parse", "--short", "HEAD"], REPO).stdout.strip()
    status = "FAILED: " + "; ".join(failures) if failures else "PASSED"
    L = [f"# Public copy checks: {status}", "",
         f"Source: private repo HEAD `{head}` plus working-tree changes. "
         f"Public folder: `{dest.name}` (sibling of the private repo). "
         f"Generated {dt.datetime.now():%Y-%m-%d %H:%M} by scripts/public/sync_public.py. "
         "Nothing was committed.", ""]
    if wip_kept:
        L += ["## Uncommitted private changes included in the copy", "", "```",
              *wip_kept, "```", ""]
    L += ["## 1. gitleaks", "", f"- {gl_ver}, `detect --no-git` on the folder: "
          f"**{len(leaks)} findings**"]
    for lk in leaks:
        L.append(f"  - {lk.get('RuleID')} in `{lk.get('File')}` line {lk.get('StartLine')}")
    L += ["", f"## 2. Regex scan ({scanned} text files)", "",
          f"**{len(off)} hits off the allowlist.** Summary:", "", "```"]
    labels = Counter((h[3] or "OFF ALLOWLIST") for hs in hits.values() for h in hs)
    L += [f"{n:5d}  {lab}" for lab, n in sorted(labels.items(), key=lambda x: x[0])]
    L += ["```", ""]
    for key, title in (("vin", "17-character VINs"), ("url", "Listing-site URLs"),
                       ("email", "Email addresses"), ("phone", "Phone numbers")):
        L += [f"### {title}: {len(hits[key])} hits", ""]
        if hits[key]:
            L += ["| File | Line | Match | Classification |", "|---|---:|---|---|"]
            L += [f"| `{r}` | {ln} | `{m}` | {c or '**OFF ALLOWLIST**'} |"
                  for r, ln, m, c in hits[key]]
            L.append("")
    L += ["## 3. Tests", "", *[f"- {t}" for t in tests], "",
          f"## 4. Tree ({len(keep) + 1} files incl. README.md)", "", "```"]
    tree["README.md"] += 1
    L += [f"{n:5d}  {k}" for k, n in sorted(tree.items())] + ["", "second level:"]
    L += [f"{n:5d}  {k}" for k, n in sorted(tree2.items())] + ["```", ""]
    L += ["## 5. Edits vs the private originals", "", *[f"- {l}" for l in log], "",
          "Files that differ (README.md is compared with docs/public-readme-draft.md):",
          "", "```", *diffs, "```", ""]
    args.checks.parent.mkdir(parents=True, exist_ok=True)
    args.checks.write_bytes("\n".join(L).encode("utf-8"))
    print(f"{status}\nchecks: {args.checks}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
