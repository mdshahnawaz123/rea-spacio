# REA Spacio - Showcase Mode for Design Reviews (2026-11-15)

App: `C:\3EH\rea_spacio`. Backup before the change: `output/_claude_backups/rea_spacio_pre_showcase_2026-11-15.tar.gz`.

## Why this feature
A check of 2026 surveys (RIBA AI Report 2026; Chaos + Architizer survey of about 800 architects; tool reviews) showed architects want reliable figures, options side by side and work they can present, not a tool that designs for them. Showcase mode presents the options with the app's own measured figures.

## What it does
Start with **▶ Showcase** in the top bar. The interface is hidden and the browser goes full screen.
For each design option:
1. The building rises from the ground floor by floor (3.6 s).
2. The camera circles it slowly.
3. The sun moves from morning to evening on the project's analysis date, with real shadows.
4. A card shows the option name and its figures counting up: GFA, FAR, homes, storeys, height, site coverage, open plot area, and how many design checks pass.
Then the next option is shown. "Concept design · not for approval" stays on screen.

Controls: ← → previous / next option, Space pause, Esc exit (also on-screen buttons).

## Rules it keeps
- Every figure is the one the design panels show (`computeDesign`); nothing is estimated for the presentation.
- Checks counted are only those decided pass or fail; not-applicable and unverified checks are left out of the count.
- Nothing in the project is changed. The active option is not switched, undo history is kept, and on exit the camera, floor cut and sun are put back.
- Motion is switched off when the operating system asks for reduced motion.

## Limits
- It presents massing options; landscape and floor plans are shown as they are in the scene, without their own cards.
- No video export yet; use screen recording.
- If an autosave happens during the showcase, the saved thumbnail may show the showcase view until the next save.

## Code
- `web/js/showcase.js`: `setupShowcase(api)`, `showcaseFigures(D)`, `SHOWCASE_TIMING`.
- `web/js/app.js`: `startShowcase`, `window.__showcase`; `web/app.html`: `#btn-showcase`.

## Tests (2026-11-15)
- `node tests/run_all_mjs.js`: 81 of 81 suites pass (new: `showcase.mjs`, 10 checks).
- Browser: `browser_showcase_playwright.js` passes (interface hidden, building rising, figures equal the design, camera and sun move, option switch, pause, exit restores everything, project unchanged).
- Screenshots: `docs/screens_massing/showcase_sun.png`, `showcase_rising.png`.
