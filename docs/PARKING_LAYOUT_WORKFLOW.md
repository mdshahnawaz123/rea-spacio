# Parking layout workflow — 26 October 2026

## Spacio inspection and REA evidence

Inspected the authenticated Spacio sketch through its visible UI. Its bottom toolbar Parking command exposes Surface and Underground modes, rectangle/polygon controls and drawing-plane alignment guidance. The inspection establishes those controls, not its hidden packing algorithm or detailed routing behavior. Creating a live parking test was blocked by automatic approval review because it would modify the user's private Spacio project. No attempt was made to bypass that rejection; drawing mode was cancelled.

The cached [morluto/rea](https://github.com/morluto/rea) 6.7.0 CLI analyzed the local `web/js/parking.js` as inert JavaScript, with one selected source file. Evidence: `docs/verification/rea-parking.json`. This is local static analysis, not a REA/CDP capture of the authenticated Spacio app. Other inventoried modules are outside that evidence's scope.

Investigated [ParkSolver](https://github.com/ucalyptus/ParkSolver), which describes an MIT-licensed deterministic polygon parking generator, and [ParkingLotTool](https://github.com/KruemelGames/ParkingLotTool), a GPL-licensed game mod. Neither codebase was installed, executed or copied. This implementation extends REA's existing Clipper geometry; no new dependencies or AI were installed.

## Implemented in REA

- Dedicated Parking sidebar panel with Surface and Underground modes.
- Rectangle drag and polygon drawing using the existing ground-plane drawing tools, plus coordinate boundary editing.
- One persisted boundary per mode, clipped to the plot. Empty boundary means use the plot; surface parking can be disabled.
- Editable bay width/length, aisle width, boundary inset and row orientation. Blank orientation retains automatic minimum-rectangle alignment.
- Surface layouts exclude building footprints with the existing 0.5 m obstacle clearance. Underground layouts retain ground core obstacles and the existing concept ramp reservation.
- Bays in custom layouts require an immediately adjacent clear aisle-frontage strip. This is a local fit check, not whole-network connectivity.
- Surface bay counts feed required/provided totals and reduce basement demand without changing building GFA/GIA.
- Surface bay/aisle markings in the 2D/3D viewport. They are flat platform markings, not draped terrain geometry.
- A-102 surface parking drawing, retaining A-101 basement drawing. Existing drawing SVG/DXF/print exports apply.
- Feasibility includes an editable surface paving allowance (default 250 AED/m², an unsourced concept assumption) for the union of generated surface bay/aisle areas. Find it in Brief.
- Undo/Redo and project persistence cover parking edits; parking changes invalidate analysis hashes.

## Verification

All 28 JavaScript suites and source syntax checks passed after the parking implementation. After the paving allowance and sidebar icon were added, the affected parking-area and geometry/feasibility suites and app/feasibility syntax checks passed again. Backend code is unchanged.

New tests cover exact rectangular packing, row-angle changes, building obstacle exclusion, boundary containment, invalid polygons, surface totals, unchanged building areas, custom basement boundaries, drawing generation, hash invalidation, persistence and the paving-cost formula.

Browser checks in demo `4c37ce046af2`:
- A 35 × 65 m surface boundary yields 50 bays against 37 required, reducing estimated basements from one to zero.
- A 30° row-angle change yielded 79 bays; Undo restored 50.
- A larger viewport-drawn rectangle generated 192 bays; Undo restored the saved 50-bay boundary.
- A separate underground boundary yielded 128 bays per typical level.
- A-102 displayed the surface layout; boundaries and counts persisted after reload.
- Original user project was untouched. The existing roof-lights demo now retains this parking example; its building geometry remains unchanged.

Screenshots: [parking panel and model](parking-area-demo.png), [surface drawing](parking-area-drawing.png).

## Modified files

- `web/js/parking.js`: validated boundaries, explicit orientation/inset, surface mode and clear frontage test.
- `web/js/model.js`: backward-compatible parking fields.
- `web/js/metrics.js`: custom boundaries, surface counts, basement demand and analysis hash.
- `web/js/feasibility.js`: surface paving area/cost assumption.
- `web/js/app.js`: Parking panel, drawing dispatch, settings validation and parking Undo.
- `web/js/scene.js`: surface parking line markings.
- `web/js/drawings.js`: A-102 and reusable parking plan primitives.
- New `tests/parking-areas.mjs`.
- This document, README link, two screenshots and REA evidence; demo JSON `data/projects/4c37ce046af2.json` stores the example.

## Remaining limitations

This is a first implementation of the observed parking-area workflow, not a complete Spacio clone. One zone per mode, perpendicular double-loaded rows, uniform dimensions and a shared orientation are supported. Multiple lots, angled stalls, single-loaded optimization, accessible/EV/compact allocation, columns, connecting cross aisles, entry/exit placement, ramp gradients, swept turning paths, terrain slopes and certified drive/pedestrian connectivity remain pending. Clipped ramp geometry is a reservation only. Bay counts can include locally valid but globally inaccessible rows. Above-ground parking floors still use the existing separate floor generator. Surface markings are not exported as separate IFC parking-space products. Paving allowance excludes landscaping, drainage, lighting and detailed ramp works. Configurable dimensions do not establish Dubai approval.

## Subsequent authorized live test

The user later authorized temporary Spacio creation and confirmed cleanup. [Live observations and implemented parking styles](PARKING_STYLES_AND_LIVE_TEST.md) supersede the earlier read-only limitation and fixed-row-only status above. Exact algorithm/count parity remains unverified.
