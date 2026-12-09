# Ramp-to-aisle connections — 26 October 2026

## Implemented

Dimensioned first-basement ramps now attempt a full-width plan connection from the lower landing to a generated aisle. The solver tests a bounded set of straight and one-bend routes to nearby aisle-region centres, choosing the shortest fitting candidate. The configured aisle width must fit inside the inset parking boundary and avoid core clearances and the ramp body above its lower landing.

Connection space and the lower landing join the aisle network. Bays overlapping the connector are removed. Only bays whose complete tested frontage belongs to the ramp-connected aisle region are counted. If a separate basement entrance route is defined, that same region must reach both the entrance and the ramp. Missing landings, insufficient ramp width, blocked links and a disconnected layout cannot contribute basement capacity.

Ramp footprint fit and Ramp to parking aisles are separate checks. A valid footprint alone no longer establishes access. The status displays the number of aisle-connected bays. The connector appears as RAMP LINK in A-101; A-103 includes served capacity. A basement concept preview is available when a dimensioned ramp is enabled even if surface parking already satisfies demand.

Surface parking and legacy fixed-ramp mode retain their existing behavior. No new project settings are required: the connection is derived from dimensioned ramp and layout parameters.

## Verification

All 33 JavaScript suites and source syntax checks passed. A final 90-degree rotation/translation fixture was added to the new connection suite and passed again.

New tests cover full-width route containment, barrier rejection, lower/upper road-side placement, connector bay exclusion, a single served aisle region, narrow ramps, zero landing, deterministic output, transformed geometry, checks and drawing annotations.

Browser demo 4c37ce046af2: 72 ramp-connected basement bays. A width of 4 m against the 6 m aisle width fails the connection and yields zero basement bays, while the footprint-fit calculation remains separate. Undo restores 72 bays, and reload preserves it. A-101 shows RAMP LINK and 72 bays. [Status](ramp-connected-status.png), [plan](ramp-connected-plan.png).

Only the existing demo's test settings/version metadata were touched; failed test changes were undone. No original user-project or Spacio edits were made.

## Modified files

- New `web/js/ramp-connection.js`: bounded connection geometry search.
- `web/js/parking.js`: lower landing, connection reservation, served network and bay filtering.
- `web/js/checks.js`: ramp access check separate from footprint fit.
- `web/js/app.js`: served-bay status and corrected component explanation.
- `web/js/drawings.js`: RAMP LINK, capacity annotation and basement preview.
- New `tests/ramp-connection.mjs`.
- This report, current workflow ledger, prior ramp-report note, README link and two screenshots.

## Limits

This checks polygon containment and plan connectivity. It does not simulate vehicle steering, swept paths, grade changes, headroom, street access or authority requirements. Full configured strip width along the candidate route is checked, but narrow pinches elsewhere in the generated aisle network still need independent clearance validation. Landing lengths are user-defined; a geometric link is not a verified safe manoeuvre.

The search is intentionally bounded and can report no fitting route even when a more complex route might exist. Multiple ramps, curved connectors, multi-basement connections and independent exits remain pending. No 3D ramp solid or semantic IFC ramp product is included. Exact Spacio routing parity is not claimed.
