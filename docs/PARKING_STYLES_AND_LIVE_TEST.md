# Parking styles and authorized live comparison — 26 October 2026

## Live Spacio test

The user explicitly authorized creating a temporary parking area and cleaning it up. In the supplied authenticated sketch, switched to plan view and created a surface parking rectangle. Spacio generated an area labelled **413 spots**. Its SurfaceParking property panel exposed:

- Width: 2.50 m.
- Depth: 5.00 m.
- Drive width: 6.00 m.
- Surface parking style: **Optimized / Island / Grid**.

The observed initial selected style was Island. Switching Grid visibly rearranged the parking groups. Optimized was exposed and selected during inspection, but asynchronous regeneration prevented a reliable separate Optimized count from being recorded. No exact packing algorithm was extracted. The rectangle's world-coordinate dimensions were not recovered, so 413 is not a matching-boundary benchmark for REA.

Evidence: [Spacio properties](spacio-parking-styles.png), [additional live view](spacio-parking-optimized-test.png). Spacio usage increased during the authorized test (observed from 1/120 to 7/120 before final cleanup).

Cleanup via broad Undo became uncertain; automatic review blocked further broad Undo to protect earlier edits. The user subsequently confirmed **“I removed the temporary parking area.”** No further Spacio writes were made after that confirmation. Existing GFA/GIA displays were unchanged during the inspection. Complete recovery of hidden application history is not independently certified.

## Implemented in REA

- **Grid:** perpendicular rows with cross aisles repeated after eight bay widths.
- **Island:** a cross aisle and 2 m planting strips at row ends, with planting removed from driving aisles.
- **Optimized:** deterministic comparison of Island arrangements using two automatic orientations and two bay offsets; explicit row angle is respected.
- **Existing rows:** preserved for backward compatibility; saved older layouts are not silently converted.
- Connected styles retain the largest aisle polygon region and exclude bays whose full frontage does not reach it. Cross aisles take space away from parking; counts now reflect those reservations.
- Planting and cross aisles appear in the viewport and A-102 drawing. Surface paving costs continue to use actual bay/aisle union area.
- Fixed stale Parking panel settings/counts after Undo: the panel now refreshes with the underlying restored state.

These are clean-room deterministic implementations of the observed style workflow, **not an assertion of Spacio's exact style algorithms or equal bay counts**. REA retains its 5.5 m default bay length; it is editable to the observed Spacio value of 5.0 m. Applicable project rules remain separate.

## Verification

All **29 JavaScript suites** passed and frontend/simulation syntax checks passed. After adding the planting visualization and fixing Parking-panel refresh, scene/app syntax checks passed again. Backend code was unchanged.

New `tests/parking-styles.mjs` verifies:
- Cross-aisle union connectivity in unobstructed fixtures.
- Bays do not overlap aisles, planting or boundaries.
- Planting does not overlap driving areas.
- A barrier fixture produces disconnected aisle components and excludes unserved bays.
- Optimized result is no worse than its tested Island baseline.
- Deterministic results, explicit rotated orientation, invalid style/angle rejection.

Browser checks on the same REA 35 × 65 m test boundary gave Grid **30 bays**, Island **42**, Optimized **60**. Undo after switching to Grid restored both Optimized and 60 bays in the panel. The Optimized layout persisted through reload and A-102 showed 60 bays. The existing demo `4c37ce046af2` retains this parking example; original user-project geometry was untouched.

[REA layout screenshot](parking-styles-demo.png), [drawing](parking-styles-drawing.png).

## REA tool execution

Ran cached morluto/rea 6.7.0 static analysis of the updated parking.js: 89 graph nodes, 90 edges, no integrity contradictions, partial coverage with 42 unselected inventoried files, no retained-graph truncation. Evidence: `docs/verification/rea-parking-styles.json` and progress log. This is local source analysis, not a capture of Spacio internals.

## Modified files

- `web/js/parking.js`: styles, cross-aisle/planting reservations, connected-region bay filtering, optimization, input and workload limits.
- `web/js/metrics.js`: passes style to both parking modes.
- `web/js/model.js`: backward-compatible layout style default.
- `web/js/app.js`: style selector, explanations, saving and Undo panel-refresh repair.
- `web/js/scene.js`: planting visualization.
- `web/js/drawings.js`: planting in parking plans.
- New `tests/parking-styles.mjs`.
- This report, README/parking-report links, four screenshots, two REA evidence files and demo parking JSON changes.

## Remaining limitations

Full Spacio parity is not established. The generated aisle polygon can contain narrow pinches; polygon connectivity alone is not vehicle clearance or swept-path validation. There is no validated road entrance, ramp gradient, turning-radius solver, accessible/EV allocation, angled bay geometry, multi-lot collection or per-object arbitrary drawing plane. One boundary per mode and shared dimensions/style remain. Island and Grid spacings are fixed concept definitions. Optimized searches only its bounded candidate set; it is not a global optimum. Generated bays are concept capacity, not authority-approved or certified accessible spaces.
