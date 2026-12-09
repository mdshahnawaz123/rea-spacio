# Continuous core reservation screen — 28 October 2026

Added a deterministic common-footprint screen through every floor of each building. Adjacent-floor overlap can miss a drifting sequence of cores: each pair may touch while no reserved shaft runs through the complete stack. The new screen intersects all floor core regions and reports the common area and how many top-core regions retain more than 0.01 m² of that footprint. Missing intermediate cores break the chain. Results appear in Vertical access Checks for multi-floor buildings.

This is a conservative reservation diagnostic, not detailed stairs or lifts. The 0.01 m² threshold suppresses numerical slivers and is not a minimum usable shaft size. Transfer arrangements, actual stair flights/landings, lift equipment, roof doors, accessible routes, overhead clearance and egress remain unverified. Stacked separate building parts are not connected by this screen. No compliance or independent BIM validation is claimed.

## Modified files

- web/js/core-plan.js: pure common-footprint calculation and floor area trace.
- web/js/metrics.js: derived shaftContinuity report.
- web/js/checks.js: visible reservation screen and limitations.
- tests/core-shaft-continuity.mjs: aligned, drifting, missing-floor, partially connected and rotated geometry; design/Checks integration.
- docs/CURRENT_WORKFLOW_GAPS.md, README.md and this report: current status.

## Verification

All 59 current JavaScript test suites and application JavaScript syntax checks passed. The focused suite was rerun after adding its design integration assertion and passed. No dependencies installed, paid AI calls made or user projects edited. Browser and backend verification were not rerun for this calculation/check-only increment. Detailed vertical circulation remains pending; this increment adds a prerequisite diagnostic rather than treating core reservations as actual access.
