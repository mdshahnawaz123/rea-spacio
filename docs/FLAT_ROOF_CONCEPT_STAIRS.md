# Opt-in concept stair extension to flat roofs — 2 November 2026

Continued the vertical circulation backlog after the represented overhead screen. Each manual core now has an explicit **Extend concept stair to flat roof** option. It acts only when Generate concept dogleg stair is enabled, the core serves the top floor, the roof is flat, and Reserve flat-roof core access is enabled. An enabled extension on a pitched roof or without the reservation produces a fit issue rather than adding geometry. Existing projects do not enable extensions automatically.

The final pair rises from the top-floor slab surface to the flat roof surface at building base plus body height. Riser counts, treads, landings, core containment and the existing concept packing assumptions use the same deterministic generator. It joins the existing plan/3D stair pipeline and limited overhead screen. The top-floor plan labels the flight UP ROOF; the 3D upper landing reaches the exact roof elevation. The pre-existing roof core reservation supplies the cap opening. Normal floor quantities, homes, parking and feasibility are unchanged.

## Modified files

- web/js/stair-layout.js: explicit roof pair, reservation/type/range guards and roof elevation.
- web/js/app.js: saved manual-core roof extension checkbox and scope wording.
- web/js/drawings.js: UP ROOF annotation.
- web/js/checks.js: update concept-fit scope note for optional roof pairs.
- tests/roof-stairs.mjs: opt-in/guard cases, exact rise and 3D roof elevation, plans, persistence, unchanged totals and disabled/served-range behavior.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report.

## Limitations and verification

This is an exposed concept stair/landing extension, not a safe roof-access assembly. There is no headhouse, roof door, weather enclosure, roof-edge guarding, drainage, structural sizing, accessible lift, corridor connection or authority/fire/egress validation. Roof-level circulation and headroom above the open landing remain unverified. Pitched roof and basement extensions are unsupported. IFC remains on the existing reserved-core representation; semantic stairs and matching IFC floor openings remain pending. No independent BIM round-trip or Dubai approval is claimed.

No user projects, backend or credentials were edited. No paid AI calls, dependencies or models were used. Browser interaction was not rerun. The focused roof stair suite passed; full verification is recorded below after completion.

Final verification: all 63 current JavaScript suites and all application JavaScript syntax checks passed. The first restricted run could not launch Python for the existing backend markup regression; the approved child-process-enabled rerun passed without changing that test or backend.
