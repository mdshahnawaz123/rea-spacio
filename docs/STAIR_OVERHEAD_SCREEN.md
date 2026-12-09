# Represented stair overhead clearance — 2 November 2026

Added a deterministic vertical clearance screen over generated stair tread and landing plates. It measures polygon overlap with the existing stair plates, floor slabs after generated stair openings, and the flat roof cap after reserved roof openings. The minimum distance is measured from walking surface top to obstacle underside. A solid spanning a walking elevation yields zero clearance. Coincident floor surfaces at or below walking level are ignored, with 1 mm elevation tolerance and 0.0001 m² overlap threshold for numerical noise. Walking footprints are inset 2 mm to avoid Clipper shared-edge rounding artefacts; that boundary band is excluded from the screen.

Checks reports the minimum represented clearance and flags results below a declared 2.10 m concept target. This target is an implementation assumption, not a sourced authority requirement. Higher clearances remain review-required, never an approval/pass: beams, services, handrails, doors, structural soffits, external obstacles and pitched roofs are not part of this screen. Pitched roofs are explicitly marked excluded. No overhead hit means unmeasured, not unlimited verified headroom. Geometry, quantities and existing projects are unchanged.

## Modified files

- web/js/stair-headroom.js: pure surface/obstacle clearance report.
- web/js/metrics.js: derived report for enabled valid stair pairs.
- web/js/checks.js: minimum clearance and explicit limited scope.
- tests/stair-headroom.mjs: explicit low obstruction, unrelated obstacle, rotation, failed low clearance, roof scope and disabled behavior.
- docs/CURRENT_WORKFLOW_GAPS.md, README.md and this report.

## Verification and remaining work

The focused suite passed. Full-suite results are recorded below when complete. No paid AI calls, dependencies, user-project changes or credential changes were made. Browser and backend checks were not rerun for this calculation-only increment. Detailed continuous routes, roof access/headhouses, lifts, structure and semantic IFC stairs/openings remain pending. This is modelled-plate clearance, not engineering headroom validation, independent BIM validation or Dubai approval.

Final verification: all 62 current JavaScript test suites and all application JavaScript syntax checks passed after the 2 mm shared-edge tolerance fix. Rotation and low-clearance failure integration assertions passed.
