# Automatic core access — ninth increment

25 October 2026. Adds deterministic automatic access-layout, orientation and ground-entry-side controls, following the core settings observed in the [live Spacio comparison](SPACIO_LIVE_CONFIRMATION_2026-10-25.md). REA's placement/routing algorithm is its own concept implementation, not verified as Spacio's internal algorithm.

Open [the isolated demo](http://127.0.0.1:8779/app.html?p=d2906364f745), select Building 1 and expand **Core and access plan**. The demo uses Central cores and corridor, Longitudinal orientation and Left ground entry. Core dimensions are 10 × 8 m with 30 m spacing, editable under **Building generator → Cores**. Generate cores must be enabled. Existing manual plans take precedence; Return to automatic cores exposes these controls. Use manual core plan returns to the existing manual editor rather than converting the generated layout into editable definitions.

## Geometry and behavior

- Existing automatic layout is the default and preserves previous behavior. The new central/edge modes are opt-in and use the configured dimensions/spacing regardless of the older custom-core checkbox.
- Central mode places core envelopes along the usable plate's minimum-rectangle long axis and reserves circulation around them. Edge mode places envelopes near its front edge and reserves a corridor behind them. Neighboring core centers are linked where a complete corridor fits.
- Longitudinal/transverse rotates the rectangular envelopes by 90 degrees. This is an envelope-orientation setting; detailed stair/lift handedness and door direction are not modeled.
- Front/back follow the minimum rectangle's short axis; left/right follow its long axis. Entry is a straight concept route from the selected outer usable-floor edge to a core, on L0 only. It is not a north/south compass designation, street connection or facade door. The minimum rectangle is recalculated after footprint changes; its equivalent-axis choice can relabel sides after rotations or near-square edits. Review the displayed plan after such edits.
- Complete core envelopes and straight routes must fit inside the usable plate; rejected items produce generation warnings. Overlapping cores are omitted with an increase-spacing warning. Requests over 24 cores are capped and flagged. Circulation bands are clipped to the plate and flagged if their full nominal width cannot fit. Courtyard/concave cases may require a manual plan.
- Stair/lift counts are estimated for the whole floor and distributed across accepted cores, rather than repeated in every envelope. The existing indicative area-allowance check still flags small envelopes. Mixed uses can yield different counts; overlap/support is checked across floors.
- Core/corridor regions are removed from home layouts and office/retail NIA. Layouts, interior walls, plans, derived objects and IFC spaces consume the same regions. Ground and upper layouts use distinct cache entries; floor-plan grouping preserves the differing ground-entry layout. Drawing sheets label the entry.

The existing manual coordination checks now include these generated layouts: envelope/support, connected circulation, ground access, home adjacency, configured width, stair provision and indicative envelope area. Generation issues have their own check. Width checks compare the nominal setting; they are not a measured minimum-clear-width/accessibility certification.

## Verified demo result and limitations

The browser demo reports connected ground entry, zero disconnected corridors, zero outside/unsupported envelope area and zero detached homes on L0. **Five upper-floor homes remain flagged for missing access adjacency, one on each upper floor.** The current facade-strip home-layout algorithm does not guarantee complete adjacency; those failures remain visible in Checks and the floor table. This increment does not claim a fully resolved circulation design.

The demo retains GFA 3,600 m² and GIA about 3,364 m². New corridor reservations change NIA to about 2,277 m² and recalculate unit sizes/mix, parking demand and feasibility. These are expected consequences of reserving access space. The existing saved door remains independent; automatic entry does not verify a connection to that opening.

Parking-floor/basement and roof access, detailed stairs/lifts, door swings, corridor-to-door routing, escape-route capacity/separation and accessibility remain pending. Core envelopes are reserved spaces, not stair/lift assemblies. Irregular/curved footprints can be rejected or need manual repair. Full IFC schema/MVD and independent BIM round-trip validation remain pending.

## Verification

- All fifteen JavaScript suites and five backend tests pass; application/simulation syntax checks pass.
- The new suite covers all four entry sides, central/edge placement, orientation, ground-only caching, full-route containment, overlapping/rejected envelopes, courtyard failures, whole-floor counts, home exclusion, coordination checks, plan labels/grouping, IFC/viewer generation, disabled cores, legacy fallback and manual precedence.
- Browser checks cover central/edge selection, transverse orientation and Undo, saving/reloading, a ground-floor plan inspection, and actual IFC download. No browser console errors were observed.
- Retained test and actual browser IFC samples pass the generated-file subset checker. This checker is not full EXPRESS/MVD or independent receiving-application validation. The browser sample contains 37 generated spaces, 192 windows and one door; walls/openings and appearance behavior are retained from the previous increments.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/automatic-access.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/automatic-access.ifc docs/ifc-verification/browser-automatic-access.ifc
```

## Modified files

- `web/js/automatic-access.js`: deterministic core placement, circulation, entry routing and diagnostics.
- `web/js/parametric.js`: opt-in settings/defaults and validation.
- `web/js/layout.js`: generated access regions, home exclusion and NIA integration.
- `web/js/core-plan.js`: optional generated circulation regions and per-floor issue reporting, preserving the manual-plan default behavior.
- `web/js/metrics.js`: separate ground/upper cache entries for new automatic modes.
- `web/js/checks.js`: generated-layout coordination and generation checks.
- `web/js/building-view.js`: generated access regions respected by interior walls.
- `web/js/drawings.js`: differing ground-floor grouping and entry labels.
- `web/js/app.js`: selectors, guidance, diagnostics and ground-access feedback.
- `tests/automatic-access.mjs`: new regression suite and optional fixture generation.
- `docs/ifc-verification/automatic-access.ifc`, `docs/ifc-verification/browser-automatic-access.ifc`: test output and actual browser download.
- `data/projects/d2906364f745.json`: separate demonstration copy created through the browser.
- `docs/automatic-core-access-demo.png`: verified ground-floor plan and control screenshot.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and remaining limitations.

The browser also saved `Automatic_core_access_demo_Design_1.ifc` in the user's Downloads folder. Existing user projects, backend source, dependencies and credentials were not changed. No local AI was installed.
