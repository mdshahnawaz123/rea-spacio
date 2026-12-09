# Codebase audit and fixes — 28 Oct 2026

Scope: the whole `rea_spacio` codebase after the latest additions (residential workflow, plot generative ribbon, Generative Studio, curved parcels, AI tabs, parking layout styles).

## How it was checked
- All 56 JS test suites, a syntax check of 152 files and the 16 backend tests.
- ESLint with an import/export cross-check, plus pyflakes and bandit on the server.
- Every one of the 24 saved projects opened in a real browser, with a JS error capture.
- Browser walk-throughs of the main workflows:
  - plot ribbon typologies, "Generate all sketches" and Design → Generate concepts
  - residential workflow: generate, compare, activate, plan, then DXF, sheet and IFC export
  - every rail panel and all analyses
  - all 7 exports (PNG, DXF, IFC, OBJ, XLSX, 3DM, BIM)
  - undo
- A live XSS probe: hostile names were put in every user text field and rendered in 12 panels.

## Errors found and fixed

| # | Problem | Effect | Fix |
|---|---------|--------|-----|
| 1 | All residential buildings went through the schematic rectangle plan generator | 0 homes for courtyard, U, L and point-tower options and for any notched footprint. Long slabs were capped at 6 homes per floor. | Only residential-workflow buildings (`layoutEngine: 'schematic'`) use the schematic plan. Others, and any shape the schematic engine can't handle, fall back to the full layout engine. (`metrics.js`, `residential-generator.js`) |
| 2 | The rectangle test compared a rounded envelope area | A plain 1127 m² tower was rejected as "not rectangular" | Uses the exact envelope area with a 0.5% tolerance. (`floor-plans.js`) |
| 3 | An invalid `parking.layout_style` in a saved project | The app crashed on open ("Choose an available parking layout style") | Saved values are sanitised when a project is opened. The server now rejects unknown layout styles. The figures calculation catches errors and shows a message instead of breaking the page. (`model.js`, `server.py`, `app.js`) |
| 4 | The figures calculation deleted saved parking stalls when a building overlapped them | Data loss: stalls stayed lost after moving the building away | Stall validity is computed without changing the saved layout. It is reported as `parking.surfaceStatus` / `surfaceStalls`. (`metrics.js`) |
| 5 | The app passed only the masses to the calculation | Residential-workflow parking stalls were ignored in the live figures, the comparison table and the board deck | The whole design is passed. (`app.js`) |
| 6 | A stray NUL byte in a label string | A corrupt "×" character | Replaced. (`residential-generator.js`) |

Tests were updated to match:
- `test_unit_geometry_recheck.mjs`: notched, slab and courtyard plans are now checked through the general engine.
- `test_release_blockers_recheck.mjs`: checks that parking stalls are restored after the overlapping building is removed.

## Results after the fixes
- JS tests: 56 of 56 pass, here and on the Windows machine. Syntax: 152 files pass.
- Backend: 15 of 16 pass. `test_expo_generative_endpoint` needs Expo Design AI running and can't run in isolation.
- Homes per generated option on the "Spacio workflow verification" plot:

  | Option | Homes |
  |---|---|
  | Point tower | 253 |
  | Courtyard | 222 |
  | U-block | 238 |
  | L-block | 243 |
  | Slabs | 252 |
  | Podium + towers | 184 |

  Before the fixes, point tower, courtyard, U and L gave 0.
- All 24 projects open with no JS errors. The workflows above run with no page or console errors, and every export downloads.
- XSS probe: 0 injected elements.

## Not changed (notes)
- 32 lint warnings, all unused variables or imports. They are harmless, but worth tidying.
- No sign-in, by design for local use. Keep the server on loopback, or use `--lan` only on a trusted network.
- "Comfort & energy" needs the site set on the map. Without it, the analysis shows a clear message.
- Earlier audit items still open: daylight ignores per-building window-to-wall ratio, IFC has no georeference, and the basemap labels overstate the modes available.

Backups of the original files: `output/_claude_audit/backup_before_fix_2026-10-28/`.
