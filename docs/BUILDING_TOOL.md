> This records the initial Building tool. See [PARAMETRIC_BUILDING.md](PARAMETRIC_BUILDING.md) for the implemented detailed generator and current limitations.

# Building tool — first implementation

The Building control highlighted in the Spacio reference is the first implementation priority. This increment adds a dedicated Building panel and viewport entry rather than changing the online reference project.

Implemented: named buildings; residential/office/retail/hotel/parking use; 1–250 whole storeys; 2.4–12 m floor height; dimensioned rectangle placement; rectangle drag drawing; polygon footprint drawing; existing 3D move/face/corner/height tools; rectangular Width/Depth editing preserving centre and rotation; live area/layout/parking calculations; saved project geometry; undo/redo.

Verification: geometry regressions cover valid creation, invalid storeys/footprints/dimensions, rectangle resizing with preserved centre and rotation, and known GFA/GIA. Existing CAD, geometry, drawings and autosave suites pass. Browser verified a 30 × 20 m, 6-storey building (600 m² footprint, 3,600 m² GFA), width change to 40.5 m (810 m² footprint, 4,860 m² GFA), undo back to the original, rectangle dragging to create a second test building and undo, and saved-project reload. No browser errors were observed in the tested flow.

Files changed in this increment:

- web/js/building.js — new deterministic creation/rectangular dimension helpers.
- web/js/app.js — Building panel/toolbar, creation settings, names, rectangle editing and list refresh.
- tests/geometry.mjs — building regressions.
- README.md — workflow and current scope.
- docs/BUILDING_TOOL.md — this change record.
- docs/building-tool-preview.png — verification screenshot.
- data/projects/84d39326d309.json — isolated Building tool demo created for verification; previous user projects were not edited by these tests.

Limits: ordinary masses rather than reusable linked types; no detailed facade/window/balcony generation or new roof/room editor; GIA remains the existing wall-allowance estimate. Polygon Width/Depth controls are intentionally unavailable; use face/corner editing. Placement can violate planning constraints and is reported by existing checks. New-building defaults are session-local. No AI is used.
