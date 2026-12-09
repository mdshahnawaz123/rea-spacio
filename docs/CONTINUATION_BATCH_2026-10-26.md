# Continuation batch — 26 October 2026

## Completed and verified

1. Gabled dormers: pitched caps, valley-aligned roof cuts, rear roof intersections, deterministic roof geometry and mesh/IFC output.
2. Door-controlled entry: bind a ground-floor exterior door to automatic circulation, or explicitly reconnect a manual entry route. Invalid references stay visible. Automatic routes follow the door; manual routes need reconnecting after edits.
3. Individual-floor facade appearance: facade style, colour and cornices inherit or override the building defaults, including ranges of floors.
4. Vertical reservations: optional basement core obstacles and flat-roof core reservations with roof-slab openings; A-190 shows the roof reservation plan.
5. Precise footprint edits: split a straight edge at a measured distance; extend or recess an interior segment over the building's full height. Self-intersections are rejected before changing the model. Extensions require a flat roof.
6. Building arrays: up to 100 total placements including the original; X/Y spacing translates geometry, manual cores and corridors together. Doors and floor overrides are preserved. One Undo removes the copies. Existing shared parameter links are retained.
7. Complete building templates: save the entire building, normalised about its footprint centroid, then place an independent copy at the buildable plot centre. Preserves roof/details, geometry metadata, floors, doors, entry binding, cores, routes and base settings. Existing parameter-only types remain available separately. Template saving and placement support Undo.

## Verification

All 25 JavaScript suites passed against this batch, including the seven additions listed below; all frontend/simulation JavaScript files passed syntax checks. All five Python backend tests passed. No dependencies or local AI were installed.

Browser verification in the saved demo confirmed:
- Gabled dormers, connected entry-door status and a coloured two-floor podium (preceding continuation).
- A-190 contains ROOF ACCESS and the explicit concept-only reservation note.
- A two-building array changes GFA from 3,600 to 7,200 m²; Undo restores the original.
- A 15 m facade segment extended 2 m changes footprint 600 → 630 m² and six-floor GFA 3,600 → 3,780 m².
- A numeric edge split at 5 m produces a 5 m first edge.
- Saving and placing a complete template doubles GFA as expected. Undo restores one building, and the saved template remains available after reload.

Demo: [Vertical access and template demo](http://127.0.0.1:8779/app.html?p=ebdc5044fb0c). Test edits were undone; the complete template remains saved. The original user project was not edited. The local preview was restarted on localhost only.

Screenshots: [roof reservation drawing](vertical-access-roof-plan.png), [array](building-array-demo.png), [facade extension](face-segment-demo.png), [template placement](building-template-demo.png), [gabled dormer and facade](gabled-entry-facade-demo.png).

## Modified source files in this continuation batch

- `web/js/app.js`: inspectors, actions, numeric footprint controls, arrays, templates and template Undo snapshots.
- `web/js/parametric.js`: gabled dormer settings, floor appearance and vertical reservation helpers.
- `web/js/roof-lights.js`: gabled dormer cap/cheek geometry and matching roof cuts.
- `web/js/building-view.js`: floor-specific materials/cornices and flat-roof openings.
- `web/js/exports.js`: dormer/floor metadata and roof profile voids.
- `web/js/automatic-access.js`: door-directed entry route generation.
- `web/js/layout.js`: selected entry passed to automatic circulation.
- `web/js/metrics.js`: door-aware layout cache, door status and vertical reservation quantities.
- `web/js/checks.js`: door adjacency/reference and vertical reservation checks.
- `web/js/drawings.js`: roof access reservation sheet.
- `web/js/curves.js`: measured edge splitting and segment extrusion.
- `web/js/model.js`: backward-compatible template collection.
- New `web/js/door-access.js`, `web/js/building-array.js`, `web/js/building-template.js`.

New regression files: `tests/gabled-dormers.mjs`, `tests/door-access.mjs`, `tests/floor-appearance.mjs`, `tests/vertical-access.mjs`, `tests/face-segments.mjs`, `tests/building-array.mjs`, `tests/building-template.mjs`.

Evidence/documentation: this report, README link, audit continuation link, five screenshots above and `docs/ifc-verification/gabled-dormers.ifc`. Saved demo JSON changes are limited to demo projects `69f0ccedf65c` and `ebdc5044fb0c`.

## Still pending — do not mark full parity complete

- Complete-template copies now optionally link through explicit publication; see [linked building templates](LINKED_BUILDING_TEMPLATES.md). Arrays are fixed placements, not a live associative array. Placement currently uses the plot centre; use Move afterward.
- Segment editing is whole-height and straight-edge only, not arbitrary face subdivision or partial-storey boundary-representation editing. Splitting can change facade references; existing door validation exposes stale references rather than relocating them silently.
- Core/roof reservations are not detailed stairs, lifts, headhouses, roof doors or certified accessible/escape routes. Roof access on pitched roofs is unsupported.
- Flush roof lights now export as separate skylight/opening objects; see [semantic roof lights](SEMANTIC_ROOF_LIGHTS.md). Dormers remain grouped roof mesh output. Independent BIM round-trip checks are pending.
- Detailed roof-space layouts, richer external assets and broader analysis benchmarks remain pending.
- Authoritative Dubai rule versions, full vehicle access/ramp/turning validation, and professional compliance review remain pending. Configurable concept checks do not establish approval.
- Production authentication, permissions, collaboration conflict workflows and deployment hardening remain pending.
- The previous REA static-analysis evidence predates these edits. No fresh REA/CDP capture or complete Spacio parity certification is claimed here.
