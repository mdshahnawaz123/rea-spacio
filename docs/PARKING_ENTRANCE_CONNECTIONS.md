# Parking entrance connections

## Implemented

The Vehicle entrance section in Parking now accepts a drawn polyline or 2–16 coordinate points, independently for Surface and Underground modes. Start on the selected parking boundary and continue into an aisle. The route reserves the full configured aisle width before bay packing.

Validation checks that the start lies within 0.35 m of the parking boundary, the full route width fits inside the raw parking boundary, and it does not overlap building/core clearances or the existing ramp reservation. Polygon operations use a small area tolerance. The boundary inset can be crossed by the entry route, but the route cannot extend beyond the raw boundary. Input rejects invalid coordinates, tiny segments and crossing paths.

With an entrance defined, counted bays must have their complete tested frontage attached to an aisle region that intersects the entrance. This replaces the largest-component fallback for that layout. Invalid or unserved entry routes count zero bays and create a failed Parking check. Without an entrance, previous layout-capacity behavior remains available and is explicitly marked as lacking entrance validation.

Routes are shown in the model (green valid, red invalid) and labelled ENTRY or ENTRY — REVIEW in parking drawings. Apply, Remove, viewport drawing, Undo/Redo and saving use the existing parking state. The entrance section stays expanded during edits.

## Verification

All **30 JavaScript suites** passed. All frontend/simulation JavaScript files passed syntax checks. Backend code was unchanged.

New `tests/parking-entry.mjs` covers boundary starts, full-width containment, obstacle rejection, disconnected regions, unserved route handling, translated geometry, invalid points/crossings, checks and ENTRY drawing annotation.

Browser verification in demo `4c37ce046af2`:
- Entry points (36, 5) → (36, 30) connect to the Optimized surface layout with 60 bays.
- Changing the start to (36, 8) fails the boundary-start check and gives zero surface bays.
- Undo restores a connected entrance and 60 bays.
- The connected entrance persists after reload.
- Drawing the same route in the viewport and finishing with Enter retains the connection and correct saved coordinates.
- A-102 contains the ENTRY annotation.

Evidence: [model and entrance settings](parking-entry-demo.png), [parking drawing](parking-entry-drawing.png). Only the existing demo parking settings were changed; no Spacio or original user-project changes were made in this increment.

Cached REA 6.7.0 static analysis completed on the updated parking.js, with evidence in `docs/verification/rea-parking-entry.json` and its progress log. As in the earlier analyses, this is local source evidence, not runtime proof or a Spacio capture.

## Modified files

- `web/js/parking.js`: entrance input validation, width/obstacle fit, entry-connected component selection and invalid-entry capacity handling.
- `web/js/metrics.js`: per-mode entrance settings passed to parking generation.
- `web/js/model.js`: backward-compatible per-mode route defaults.
- `web/js/checks.js`: entrance connection status.
- `web/js/app.js`: entrance controls, route-drawing dispatch, open-section state and validation messages.
- `web/js/scene.js`: valid/invalid entry route visualization.
- `web/js/drawings.js`: entry polyline and annotation.
- New `tests/parking-entry.mjs`.
- This report, README link, two screenshots, two REA evidence files and demo JSON parking settings.

## Remaining limitations

This establishes a **concept plan connection**, not certified vehicle access. The entry is on the parking-area boundary, which may be internal to the plot; connection from that boundary to a public road is not designed or checked. Polygon connectivity does not establish turning radius, aisle pinch clearance or vehicle swept paths. Sharp bends remain possible. There is one entry route per parking mode, shared across alternatives, without independent exit or one-way routing.

Underground entrance routing is planar and excludes the existing ramp reservation; it does not create a sloped ramp or connect road and basement elevations. Road permission, grade, ramp slope/transitions, queuing, visibility, accessible routes and professional Dubai compliance remain pending. Exact Spacio algorithm parity is not claimed.
