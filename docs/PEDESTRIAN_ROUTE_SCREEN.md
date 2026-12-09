# Surface parking pedestrian corridor screen

Implemented 26 October 2026. This increment extends REA Spacio deterministic parking workflows; it does not claim a fresh Spacio comparison or private algorithm extraction.

## Workflow

Parking > Surface > select an area > Pedestrian route screen. Enter 2–100 X,Y points and a clear width of 0.9–4 m, then Check route. Remove route clears it. Each area stores its own route through normal persistence and Undo. Old projects require no migration.

The corridor screen reports accessible side aisles reached by positive-area overlap, plot overflow, building intersection, parked-bay collision and driving-aisle crossing. It considers bays and driving aisles from every enabled surface area. Failed checks appear in Checks. A-102 shows the corridor and a PLAN CLEAR or REVIEW annotation. Disabled areas contribute no routes. Screening leaves bay counts and costs unchanged.

## Verification

39 JavaScript suites passed; all application JavaScript syntax checks passed. The pedestrian suite then passed with added integration coverage for saving, quantities, Checks, drawings and disabled-area isolation. Unit coverage includes a clear corridor, missing side-aisle connections, building/bay collisions, full-width plot overflow, driving crossings, invalid dimensions/points and deterministic output.

Browser demo 4c37ce046af2: a route from 5,5 to 5,25 correctly reported 0/2 side aisles reached. Save/reload preserved the report. A-102 displayed Main surface area PEDESTRIAN — REVIEW and retained 104 bays. The temporary route was removed after verification.

## Modified files

- web/js/pedestrian-route.js (new): deterministic corridor checks.
- web/js/parking-lots.js: per-area persistence input, aggregate obstacle checks and route collection.
- web/js/app.js: route coordinate/width controls and status.
- web/js/checks.js: per-area corridor diagnostics.
- web/js/drawings.js: A-102 corridor and annotations.
- tests/pedestrian-route.mjs (new): unit and integration regression coverage.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: documentation.

## Remaining limitations

Manual coordinate input, one continuous route per surface area, no automatic pathfinding or ground reservation. Side-aisle overlap is a connectivity indicator; it does not validate a full-width junction or turning space. The destination is user-declared and is not linked to an actual building door. No gradients, kerbs, level changes, headroom, crossing equipment or authority certification. Driving crossings always require review. No basement pedestrian routes or 3D route overlays. Chargers and independent per-area parking dimensions remain pending. No dependencies or local AI were installed; backend unchanged.
