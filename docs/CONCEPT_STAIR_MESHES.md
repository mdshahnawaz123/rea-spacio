# Concept stair treads and slab openings — 30 October 2026

Continued the opt-in single-stair manual-core workflow with 3D tread plates, an intermediate landing and separate lower/upper end landings. The two end landings occupy different flights and elevations; they are not a single flat plate. Treads and landings use a declared 0.12 m concept plate thickness, without structural sizing. Walking levels now reference slab tops, using the existing floor slab thickness; the rise between floors still exactly matches the floor-level difference.

Valid stair pairs cut their flight/intermediate-landing footprint from the arriving floor slab and remove the occupied portion of the solid core proxy on both served floors. Other core areas remain represented by the existing proxy. Invalid/disabled pairs do not create openings. Disabling stairs keeps the existing slab/core generation path. The existing section/clipping materials apply to the generated geometry. OBJ/dotBIM and other shared mesh export consumers receive these same solids. IFC remains on its existing reserved-core representation: semantic stairs and matching IFC floor openings are not implemented by this increment.

## Modified files

- web/js/stair-layout.js: tread/landing solids, opening footprint and finished-floor elevations.
- web/js/building-view.js: shared 3D stair geometry, local core proxy removal and arriving slab cuts.
- web/js/app.js: control wording reflects plan and 3D output.
- tests/stair-mesh.mjs: solid bounds/levels, finite vertices, vertical slab-ray opening checks, shared mesh export and disabled behavior.
- docs/CURRENT_WORKFLOW_GAPS.md, README.md and this report.

## Limitations

These are concept plates, not connected structural flights. No soffit/stringer construction, handrails, fire enclosure/doors, engineering headroom, path clearance or accessibility validation is provided. Core reservations may include unused areas still shown as proxy solids. Ground/basement, roof/headhouse and separate stacked building connections remain unsupported. No independent BIM round-trip or authority approval claim is made. No user project, backend or credentials were changed; no paid AI calls or models were used. Browser interaction was not rerun.

## Verification

Focused stair layout and mesh suites passed, including a vertical ray in a flight that must reach the ground slab without hitting upper-floor slabs. Full suite results are recorded below after completion.

All 61 current JavaScript suites and all application syntax checks passed. After explicitly retaining the original disabled slab/core path, the focused stair-mesh suite and changed-file syntax check passed again.
