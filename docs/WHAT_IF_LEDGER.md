# What if? Change Impact Ledger (Phase 1)

Date: 2026-11-05. Spec: [CONCEPT_PACKAGE_V0.md](CONCEPT_PACKAGE_V0.md) §2.

**Use:** open a design and press **What if?** (top right). Pick a building, then try **−2 / −1 / +1 / +2 floors** or any number, or change an assumption: sale value, construction or basement rate, land cost, bay rates, visitor %, or unit-mix share. The panel shows:
- a plain-language summary, built from the numbers only (no AI);
- **What changes:** storeys, height, GFA, GIA, NIA, efficiency, FAR, homes and homes by type;
- **What follows from it:** parking required and provided, basement levels, basement area, construction cost, total cost, sales value, profit, margin and failed checks. Hover a line to see how it's calculated.

Nothing changes until you press **Apply**. Apply adds an undo step and records the decision on the design (`alternative.decisions`, the last 50). **Discard** leaves everything as it was. A change that isn't possible says why, and has no Apply.

**Example** (test scenario, Spacio's placeholder rates): taking an 18-storey tower down to 12 removes 60 homes. Parking required falls from 638 to 425 bays, so only 1 basement level is needed instead of 2. Total cost falls by about AED 61.5 M and the margin goes from −2.4% to +9.1%.

## Rules

- **One engine.** Every figure comes from `computeDesign` / `feasibility` / `runChecks`. The ledger only compares before and after.
- **A change is data:** `{op:'floors', massId|'all', delta|value}` or `{op:'set', path, value}`, with whitelisted paths and ranges. Floors are 1–120, matching the project server's limit.
- **Validated before it's applied:**
  - shape;
  - the design must still calculate;
  - invariants: NIA ≤ GIA ≤ gross, homes ≥ 0, the home-type counts add up;
  - parking can't go from "fits" to "doesn't fit";
  - planning limits (height, storeys, FAR, coverage) are warnings, and in strict mode (meant for AI proposals) a new warning blocks the change.
- **The original design is never modified by a preview.** Apply re-validates against the design as it is at that moment.
- **Rates and rules are project assumptions,** not authority approvals.

## Files

New:
- `web/js/impact-ledger.js` (engine);
- `web/js/what-if-panel.js` (panel);
- `tests/impact-ledger.mjs`;
- `tests/browser_what_if_playwright.js`;
- `docs/CONCEPT_PACKAGE_V0.md`;
- this file.

Changed, `web/js/app.js`, 3 lines:
- importing the panel;
- `window.pushUndo = pushUndo`;
- `setupWhatIf({ toast })` in `start()`.

Backup taken before any change: `output/_claude_backups/rea_spacio_pre_ledger_2026-11-05.tar.gz` (code and data; outputs excluded).

## Tests

- **`tests/impact-ledger.mjs`:**
  - "remove two floors", where every number equals the engine's own result and the original is untouched;
  - the basement cascade;
  - 11 refused changes;
  - strict mode;
  - 300 random changes keeping the invariants;
  - determinism.
- **All JS suites:** 67 of 67 pass (66 before this work, plus this one). Python: 15 of 16, unchanged from before this work. The one failure needs the optional ExpoDesignAI engine, which isn't installed in the test copy.
- **`tests/browser_what_if_playwright.js`:**
  - a disposable project in a temporary `SPACIO_DATA_DIR`;
  - try −2 (no change made), then −6 (the basement row reads 2 → 1);
  - Apply: floors become 12, one undo step, the decision recorded, the project saved;
  - −20 refused with no Apply;
  - no page errors.
  - Run with `set PLAYWRIGHT_PATH=C:\3EH\masterplan_twin\tests\e2e` then `node tests/browser_what_if_playwright.js`.

## Not verified

- On the Windows machine. Run the JS suites and the browser check there.
- Curved, courtyard and multi-building designs in the panel. The engine handles them, but the ledger was tested on a single rectangular tower.
