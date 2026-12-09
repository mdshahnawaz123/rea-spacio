# Opt-in concept dogleg stair plans — 29 October 2026

Manual core envelopes now offer **Draw concept dogleg stair**. Select one stair and zero lifts, enable the option, then Add/Update the core. Supported adjacent served floors receive deterministic two-flight plans with intermediate and end landings, tread lines and an UP annotation showing destination floor and riser/going dimensions. Each pair uses the actual floor-level difference. No extra pair is inferred to a roof, basement or another building part.

The generator uses declared concept packing assumptions: 1.20 m flight width and landings, 0.28 m going, maximum 0.18 m riser, and 0.15 m perimeter walls and central gap. Riser counts are even so both flights have equal rise/run; actual riser height exactly reconciles floor levels. These are implementation assumptions, not Dubai code assertions. This first packing version deliberately supports only one stair and no lifts in an envelope; mixed/multiple-component envelopes report a fit failure when enabled.

Fit checks require the complete footprint within the core and both floor core reservations. Invalid configurations produce a separate Vertical access result and no stair drawing. Existing automatic cores and unselected manual cores retain their previous behavior. The overlay occupies already reserved core space, so GFA/GIA/NIA, homes, parking and feasibility are unchanged. The option persists with the existing manual core plan and is saved with the same Add/Update and Undo workflow. Floor sheets with enabled stairs are kept distinct so a typical sheet cannot imply an upward flight on an unserved floor. SVG/PDF/DXF drawing output uses the same plan primitives.

## Modified files

- web/js/stair-layout.js: pure two-flight geometry and per-building served-floor report.
- web/js/metrics.js: derived stair reports.
- web/js/checks.js: enabled stair fit results and assumptions.
- web/js/app.js: opt-in manual core control and saved field.
- web/js/drawings.js: floor-plan overlay and distinct level grouping.
- tests/stair-layout.mjs: rise reconciliation, bounds/rejections, rotation, floor heights/ranges, persistence, unchanged quantities and drawing/check integration.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report.

## Verification and limitations

The focused suite passed. Full test and syntax results are recorded at completion below. No user project was edited; browser and backend tests were not rerun. No paid AI calls, dependencies or models were used.

This adds concept plan geometry only. It does not create 3D stair solids, semantic IFC stairs, walls/doors, handrails, structural assemblies or openings. Headroom, landing-door manoeuvring, corridor connection, vertical accessible routes, fire separation, capacity, roof/headhouse access and engineering review remain pending. Lift packing and automatic multi-stair envelopes remain pending. The plan path records floor and half-landing elevations but is not an engineering stair section or accessible route. IFC exports retain the existing reserved core representation.

Completion verification: all 60 current JavaScript suites and all application JavaScript syntax checks passed.
