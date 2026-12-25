# Automatic tests: what each one protects

One command runs them, on any computer with Node 22 and Python 3.12:

    python tools/checks/run.py quick          about 1 minute: figures and privacy
    python tools/checks/run.py unit server    calculations, drawings, server
    python tools/checks/run.py browser        the app in a real browser, about 20 minutes
    python tools/checks/run.py all

The report is `output/checks/report.md`. On GitHub the same tests run on every change to `main` and `stage-1`
(`.github/workflows/tests.yml`); the report stands on the page of the run. They never deploy anything.

## The important ones

| Test | What must not go wrong |
|---|---|
| `tests/reference-results.mjs` | Plot area, gross and net area, FAR, coverage, height, number of homes, parking bays, cost, sales, profit, land value and IRR of six fixed sample designs. Each is **worked out a second time** in the test, without the app's own functions, and compared with the stored figures. |
| `tests/design-fingerprints.mjs` | The plan generator: every home, corridor, core, room and door on eight plots, to a millimetre. |
| `tests/appraisal.mjs`, `cash-schedule.mjs` | Money, by cases worked out by hand. |
| `tests/code-rules.mjs`, `escape-walk.mjs`, `escape-cores.mjs`, `unit-access.mjs` | Limits of the rule sets, walking distance, stairs, and every home reachable. |
| `tests/real-roads.mjs`, `browser_site_start_playwright.js` | A new project: place, plot, real roads with names, neighbours, street map, sloping ground; no made-up road beside real ones. |
| `tests/validation.mjs` | The comparison with approved projects. |
| `tests/test_hosted.py`, `test_teamwork.py`, `test_confidential.py`, `test_serving.py` | Everybody sees only their own projects; credits; confidential projects never go to an AI; private files are never served. |
| `tests/browser_*.js` | Each tool as a user works with it, with undo, on a computer screen and a phone. |
| `tools/checks/privacy.py` | No model files, databases, keys or names of private projects in the repository. |
| `tools/checks/deliberate_errors.py` | The tests themselves: twelve deliberate mistakes, one at a time in a copy; every one must be noticed. |

## Before a push

GitHub's tests start after the files have arrived there. For private files that is too late, so the same check also runs on
your computer **before** anything is sent. Switch it on once: `git config core.hooksPath tools/checks`. It needs the names of the
private projects in `output/private-words.txt`, one per line; that file is never sent. For GitHub, put the same lines in a secret
called `PRIVATE_WORDS`.

## When a figure changes on purpose

Check the new figures by hand, then write the reference file again (the command is at the top of the test) and say why in the
commit. Never change the stored figures to make a test pass.

## What the tests do not prove

- That the figures match a **real approved project**. The stored figures were made by this app; the second calculation proves the
  arithmetic, not the assumptions. For that the validation sheet with real projects is needed.
- That a design meets the building code. The rules are a screening; an engineer or the authority decides.
- Tests in `tests/only-on-owners-pc.txt` need private drawings or another program. Elsewhere they are listed as "not possible here".

The owner's own copy holds names of private projects on purpose and is never pushed as it is. There, `output/private-copy.txt`
tells the test command so; the guard before a push does not look at that file and still stops everything private.
