# Editable concept stair dimensions — 4 November 2026

Manual core controls now include stair clear width, landing depth, going and maximum riser. Add/Update saves these per core using the existing atomic validation and Undo workflow. Plans, tread/landing meshes, optional flat-roof extensions and the limited overhead screen regenerate from those values. Actual equal risers are chosen with an even count and never exceed the configured maximum.

Legacy cores retain defaults of 1.20 m clear width/landing, 0.28 m going and 0.18 m maximum riser. The existing 0.15 m perimeter/gap assumption and 0.12 m tread-plate thickness remain fixed. Input bounds are 0.90–2.40 m width, 0.90–3.00 m landing, 0.22–0.40 m going and 0.12–0.22 m maximum riser. These are generator input limits, not Dubai requirements. Core-envelope fit and concept use still require review. One stair and no lifts per supported envelope remains the limit.

## Modified files

- web/js/stair-settings.js: shared defaults and finite bounded input validation.
- web/js/stair-layout.js: use per-core dimensions for packing, plates and equal-rise generation.
- web/js/core-plan.js: validate settings before saving the core plan.
- web/js/app.js: dimension controls, saved settings and scope wording.
- web/js/checks.js: reflect configured dimensions rather than fixed defaults.
- tests/stair-settings.mjs: default equivalence, changed geometry/rise, invalid values, atomic rejection, persistence and live recalculation.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report.

## Verification and limitations

The focused regression passed. Full results are recorded below after completion. Geometry changes stay inside already reserved core areas; floor GFA/GIA/NIA and home counts remain unchanged by these settings. No user projects, backend, credentials or dependencies were edited; no paid AI/model calls were made. Browser interactions were not rerun.

These controls do not provide structural sizing, enclosed/guarded roof access, doors, lifts, semantic IFC stairs, full engineering headroom, accessible routes or authority approval. Existing overhead checks remain limited to represented plates/slabs/flat roofs and retain review-required status when no low obstruction is found.

Final verification: all 65 current JavaScript test suites and all application JavaScript syntax checks passed.
