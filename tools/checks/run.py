#!/usr/bin/env python3
"""All automatic tests with one command, and one report.

    python tools/checks/run.py quick              the figures and the privacy scan (about 1 minute)
    python tools/checks/run.py unit server        calculations and drawings; the server
    python tools/checks/run.py browser            the app in a real browser (about 20 minutes; needs Playwright)
    python tools/checks/run.py all
    --part 2/4      only every fourth test, starting at the second (GitHub runs the parts side by side)
    --jobs 4        so many at the same time (unit tests only)

The report goes to output/checks/report.md (never into the repository). The exit code is 0 only when nothing failed.
A test that cannot run on this computer (tests/only-on-owners-pc.txt) is listed as such, not as passed.
"""
import argparse
import concurrent.futures as cf
import datetime
import os
import pathlib
import re
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[2]
NODE = ["node", "--no-warnings", "--experimental-default-type=module", "--loader", "./tests/vendor-loader.mjs"]
QUICK = ["tests/reference-results.mjs", "tests/geometry.mjs", "tests/appraisal.mjs", "tests/code-rules.mjs", "tests/unit-access.mjs", "tests/escape-walk.mjs", "tests/validation.mjs"]


def special():
    out = {}
    for line in (ROOT / "tests/only-on-owners-pc.txt").read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            test, need, why = (p.strip() for p in line.split("|"))
            here = bool(os.environ.get(need[1:])) if need.startswith("$") else (ROOT / need).exists()
            out[test] = (here, why)
    return out


def call(cmd, limit, env=None):
    t = time.time()
    try:
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=limit, env={**os.environ, **(env or {})})
        code, text = r.returncode, r.stdout + r.stderr
    except subprocess.TimeoutExpired as e:
        code, text = 124, f"{(e.stdout or b'')[-1500:]!r}\nstopped after {limit} s"
    except FileNotFoundError as e:
        code, text = 127, f"{e.filename} is not installed"
    return code, text, time.time() - t


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("groups", nargs="+", choices=["quick", "unit", "server", "browser", "all"])
    ap.add_argument("--part", default="1/1")
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 2)))
    a = ap.parse_args()
    groups = {"unit", "server", "browser", "privacy"} if "all" in a.groups else set(a.groups) | {"privacy"}
    k, n = (int(v) for v in a.part.split("/"))
    away, results = special(), []        # (group, name, state, seconds, text)

    def add(group, name, code, text, secs):
        results.append((group, name, "passed" if code == 0 else "FAILED", secs, text))
        print(f"{'ok    ' if code == 0 else 'FAILED'} {name}  {secs:.0f} s", flush=True)
        if code:
            print("\n".join("       " + s for s in text.strip().splitlines()[-25:]), flush=True)
            if os.environ.get("GITHUB_ACTIONS"):       # a note on the page of the run, readable without opening the log
                short = "\n".join(v for v in text.strip().splitlines() if v.strip() and "    at " not in v)[-1800:]
                print(f"::error title=Failed {name}::" + short.replace("%", "%25").replace("\r", "").replace("\n", "%0A"), flush=True)

    def skip(group, name, why):
        results.append((group, name, "not possible here", 0, why))
        print(f"-      {name}: not possible here ({why})", flush=True)

    if (ROOT / "output/private-copy.txt").exists():      # the owner's own copy holds private names on purpose; the guard before a push still stops it
        skip("privacy", "no private files, names or keys", "this is the owner's private copy, which is never pushed as it is")
    elif k == 1:
        add("privacy", "no private files, names or keys", *call([sys.executable, "tools/checks/privacy.py"], 120))
    if groups & {"quick", "unit"}:
        files = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "tests").glob("*.mjs") if p.name != "vendor-loader.mjs") if "unit" in groups else QUICK
        todo = []
        for f in files[k - 1::n]:
            if f in away and not away[f][0]:
                skip("unit", f, away[f][1])
            else:
                todo.append(f)
        with cf.ThreadPoolExecutor(a.jobs) as pool:
            for f, r in zip(todo, pool.map(lambda f: call([*NODE, f], 900), todo)):
                add("unit", f, *r)
    if "server" in groups:
        files = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "tests").glob("test_*.py"))
        for f in files[k - 1::n]:
            leave = [t for t, (here, _) in away.items() if t.startswith(f + "::") and not here]
            for t in leave:
                skip("server", t, away[t][1])
            add("server", f, *call([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", f, *[v for t in leave for v in ("--deselect", t)]], 600))
    if "browser" in groups:
        files = [*(ROOT / "tests").glob("browser_*_playwright.js"), ROOT / "tests/test_browser_beta_regressions.js", ROOT / "tests/test_browser_startup.js"]
        for f in sorted(p.relative_to(ROOT).as_posix() for p in files)[k - 1::n]:
            code, text, secs = call(["node", f], 900, {"PYTHON": sys.executable})
            if code:       # once more: a slow computer can miss a moment; a real error fails twice, and the report says it
                first = text
                code, text, more = call(["node", f], 900, {"PYTHON": sys.executable})
                secs += more
                text = f"FAILED THE FIRST TIME, passed the second:\n{first}" if code == 0 else text
                if code == 0:
                    print(f"       {f} passed only the second time", flush=True)
            add("browser", f, code, text, secs)

    def how_many(s):
        return sum(r[2] == s for r in results)

    head = subprocess.run(["git", "log", "-1", "--format=%h %s"], cwd=ROOT, capture_output=True, text=True, encoding="utf-8").stdout.strip() or "?"
    again = [r[1] for r in results if r[2] == "passed" and r[4].startswith("FAILED THE FIRST")]
    lines = [f"# Automatic tests, {datetime.datetime.now():%Y-%m-%d %H:%M}", "", f"Version: {head}", f"Groups: {', '.join(sorted(groups))}, part {a.part}", "",
             f"**{how_many('passed')} passed, {how_many('FAILED')} failed, {how_many('not possible here')} not possible on this computer**", ""]
    for r in results:
        if r[2] == "FAILED":
            lines += [f"## Failed: {r[1]}", "", "```", *[re.sub("`{3}", "'''", s)[:400] for s in r[4].strip().splitlines()[-30:]], "```", ""]
    if again:
        lines += ["Passed only the second time (look at these when it happens often): " + ", ".join(again), ""]
    lines += ["| Test | Result | Seconds |", "|---|---|---|"] + [f"| {r[1]} | {r[2]}{': ' + r[4] if r[2].startswith('not') else ''} | {r[3]:.0f} |" for r in results]
    out = ROOT / "output/checks"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
    print(f"\n{how_many('passed')} passed, {how_many('FAILED')} failed, {how_many('not possible here')} not possible here. Report: output/checks/report.md")
    return 1 if how_many("FAILED") or not how_many("passed") else 0


if __name__ == "__main__":
    sys.exit(main())
