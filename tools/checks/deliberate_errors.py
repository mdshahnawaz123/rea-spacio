#!/usr/bin/env python3
"""Do the tests notice a mistake? Puts one deliberate mistake at a time in a COPY of the app and runs the figures test on it.
Every one must be noticed. The app itself is not touched.     python tools/checks/deliberate_errors.py"""
import pathlib
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
NODE = ["node", "--no-warnings", "--experimental-default-type=module", "--loader", "./tests/vendor-loader.mjs"]
REF = "tests/reference-results.mjs"
# what goes wrong, file, the right text, the wrong text, the test that must notice it
ERRORS = [
    ("every area 0.1% too large", "web/js/poly.js", "t + shapeArea(s), 0)", "t + shapeArea(s) * 1.001, 0)", REF),
    ("one floor missing in the gross area", "web/js/metrics.js", "gfa:sum('gfa')", "gfa:sum('gfa')-area", REF),
    ("FAR uses the gross area with walls taken off", "web/js/metrics.js", "far: A ? gfa / A : 0", "far: A ? gia / A : 0", REF),
    ("plot coverage forgets the upper building", "web/js/metrics.js", "coverage: A ? (100 * footprint) / A", "coverage: A ? (99 * footprint) / A", REF),
    ("one home too many", "web/js/metrics.js", "let units = 0, keys = 0;", "let units = 1, keys = 0;", REF),
    ("net area counts a wall allowance twice", "web/js/metrics.js", "const nia = per.reduce((t, x) => t + x.nia, 0);", "const nia = per.reduce((t, x) => t + x.nia, 0) * 0.97;", REF),
    ("visitor parking forgotten", "web/js/metrics.js", "const vis = 1 + pk.visitor_pct / 100;", "const vis = 1;", REF),
    ("contingency left out of the monthly payments", "web/js/appraisal.js", "build: (x.construction + cont) * s.build[m]", "build: x.construction * s.build[m]", REF),
    ("IRR of 11 months called a year", "web/js/appraisal.js", "100 * ((1 + r) ** 12 - 1)", "100 * ((1 + r) ** 11 - 1)", REF),
    ("IRR from flows with interest counted in", "web/js/appraisal.js", "nets = cf.months.map((r) => r.net);", "nets = cf.months.map((r) => r.net - r.interest);", REF),
    ("land value for the wrong profit", "web/js/appraisal.js", "target = (income * a.target_margin_pct) / 100;", "target = (income * a.target_margin_pct) / 110;", REF),
    ("escape limit of the UAE rules changed", "web/js/code-rules.js", "max_travel: { value: 61,", "max_travel: { value: 66,", "tests/code-rules.mjs"),
]


def main():
    missed = 0
    with tempfile.TemporaryDirectory() as tmp:
        copy = pathlib.Path(tmp) / "app"
        shutil.copytree(ROOT / "web", copy / "web")
        shutil.copytree(ROOT / "tests", copy / "tests", ignore=shutil.ignore_patterns("*.png"))
        for test in sorted({e[4] for e in ERRORS}):
            if subprocess.run([*NODE, test], cwd=copy, capture_output=True).returncode:
                print(f"{test} fails without any deliberate mistake: put that right first")
                return 1
        for what, file, right, wrong, test in ERRORS:
            path = copy / file
            text = path.read_bytes().decode("utf-8")
            if text.count(right) != 1:
                print(f"UNCLEAR  {what}: the line to change was not found once in {file}; update this list")
                missed += 1
                continue
            path.write_bytes(text.replace(right, wrong).encode("utf-8"))
            r = subprocess.run([*NODE, test], cwd=copy, capture_output=True, text=True, encoding="utf-8", errors="replace")
            path.write_bytes(text.encode("utf-8"))
            why = next((s.strip() for s in r.stderr.splitlines() if "AssertionError" in s), "")
            said = why.split(":", 1)[-1].strip()[:140] or next((s.strip() for s in r.stderr.splitlines() if ", " in s and "was" in s), "")[:140]
            print(f"{'noticed ' if r.returncode else 'MISSED  '} {what}  ->  {said}" if r.returncode else f"MISSED   {what}")
            missed += r.returncode == 0
    print(f"\n{len(ERRORS) - missed} of {len(ERRORS)} deliberate mistakes noticed")
    return 1 if missed else 0


if __name__ == "__main__":
    sys.exit(main())
