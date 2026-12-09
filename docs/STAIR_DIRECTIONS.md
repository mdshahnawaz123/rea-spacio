# Independent concept stair direction — 5 November 2026

Manual cores now provide Forward, Reverse, Across and Across reversed stair directions. These rotate the generated tread/landing arrangement within the existing core envelope rather than moving or rotating that envelope. Across directions swap the available width/depth used for packing; a stair that cannot fit in that orientation reports a fit failure and generates no mesh/opening. The same setting applies to enabled flat-roof stair extensions, floor plans, shared meshes and limited overhead screening.

Direction is relative to the saved core rotation. Forward preserves every existing project's geometry. Changing the setting uses Add/Update and the existing atomic validation/Undo workflow. It changes landing locations but does not create or validate corridor/door connections. The core's reserved area, floor quantities and home counts stay unchanged. This supplies placement control needed before detailed access routes and enclosures are added.

## Modified files

- web/js/stair-settings.js: validated orientation and available packing axes.
- web/js/stair-layout.js: placement transform and orientation-specific fit.
- web/js/core-plan.js: validate saved direction before commit.
- web/js/app.js: per-core direction selector and saved value.
- tests/stair-direction.mjs: four placements, cross-axis fit rejection, default equivalence, unchanged rise/quantities, persistence, regeneration and atomic invalid-value rejection.
- docs/CURRENT_WORKFLOW_GAPS.md, README.md and this report.

## Verification and limitations

The focused regression passed; full results are recorded below after completion. No user projects, backend, credentials, dependencies or AI models were changed. No paid AI calls were made. Browser interactions were not rerun.

This does not validate landing-door manoeuvring, corridor connectivity, continuous accessible/escape routes, roof guarding/headhouses, structural design or full overhead clearance. Semantic IFC stairs/openings and lift packing remain pending. No independent BIM round-trip or Dubai approval is claimed.

Final verification: all 66 current JavaScript test suites and all application JavaScript syntax checks passed.
