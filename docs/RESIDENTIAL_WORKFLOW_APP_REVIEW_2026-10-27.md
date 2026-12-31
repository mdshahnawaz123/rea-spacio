# Independent review — in-app CAD-to-residential workflow

Date: 27 October 2026. Scope: the latest local implementation after the boundary-driven residential workflow prompt.

## Decision

The requested workflow now has a real UI and geometry generator, but it is **partially implemented and not reliable enough for architect beta release**. CAD parcel selection works through the sample/import path. The central unresolved issues are incorrect constraint provenance, fixed floor-plan templates, unsupported quantity/compliance claims and incomplete integration with application state.

No application source or existing user projects were modified during this review. Tests used temporary storage, a separate loopback server and disabled cloud AI. Review outputs were added to `docs`.

## Verification

- **149 syntax checks passed**.
- **53/53 JavaScript suites passed**.
- **15/15 isolated Python backend tests passed**; the real Expo integration was excluded. Provider requests and local GPU status were mocked. Results: `residential-app-backend-recheck-2026-10-27.txt`.
- Browser opened the workspace, CAD inspector and SAMPLE-PLOT boundary sample. The inspector measured approximately 37,711 m² and retained a source coordinate offset.
- From the inspector, Launch Residential Workflow opened the brief, generated three alternatives and saved them.
- The direct Residential Workflow toolbar button failed with an uncaught TypeError.
- Apartment-plan viewing worked, but opened the same fixed 30 × 27 m / four-storey template regardless of the selected option.
- After generation, the viewport/metrics remained empty until the Garden Pavilions project tab was manually selected. That manual selection displayed three masses and approximately 9,231 m² GFA.
- Additional deterministic probes tested the original parcel, its imported/normalized boundary, a small 55 × 25 m parcel and a six-storey/ten-home brief.

Passing tests establish only their current assertions. For example, the new suite accepts minimum bay counts and tests hard-coded connectivity flags rather than proving layout capacity or egress.

## Findings

### R1 — High: Utility Clear can pass while buildings overlap the actual source corridor

`residential-workflow.js:151` reads only a corridor width. `residential-generator.js:39–46` substitutes a default strip along a site edge instead of importing/selecting the CAD utility polygon. The generator can accept a polygon programmatically, but the reviewed UI never supplies it.

Independent reproduction using the same parsed SAMPLE-PLOT boundary as the UI:

| Option | App-reported utility overlap | Building overlap with actual source utility corridor | Parking overlap with source corridor |
|---|---:|---:|---:|
| Courtyard Living | 0 m² / Pass | 723.01 m² | 286.89 m² |
| Garden Pavilions | 0 m² / Pass | 94.24 m² | 829.94 m² |
| Perimeter / Parking Priority | 0 m² / Pass | 609.31 m² | 2,234.36 m² |

The app's substitute corridor is approximately 452.79 m²; the actual CAD corridor is approximately 3,777.59 m² after translation/quantization. Evidence: `residential-imported-parcel-probe-2026-10-27.json`.

Required correction: import or explicitly draw/select exclusion polygons, preserve their source/provenance and apply exactly those polygons to generation, live checks and exports. Mark unknown constraints unverified rather than giving a reassuring pass against an invented strip.

### R2 — High: floor plans are copied examples, not plans fitted to generated buildings

Every View Apartment Floor Plan button invokes `FloorPlanGenerator.showModal({ width: 30, depth: 27, floors: 4 })` (`residential-workflow.js:347`). The generator can produce clipped pavilions, U-shaped buildings and frontage slabs with different sizes and storeys.

`floor-plans.js` uses fixed room/core coordinates and renders a hard-coded 30 × 27 m outline. Passing an 18 × 18 m building reports a 324 m² gross floor while Stair B still starts at x=25 m and extends to x=30 m. The connectivity flags remain true.

Required correction: derive layouts from the actual selected building/floor polygon, storeys and exclusions, or explicitly label the current drawing as a detached reference template. Reject unsupported shapes instead of implying they have a resolved apartment plan.

### R3 — High: unsupported fire/egress validation claims

`floor-plans.js:50–54` sets `dualEscapeStairs: true` and `maxTravelDistanceM: 18.5`; these are not measured route results. Daylight access is based on fixed room flags. The rendered sheet states “Escape travel distances verified against civil defense code” (`floor-plans.js:230`).

Required correction: remove that verification claim immediately. Keep core reservations, room access, geometric connectivity, measured travel distances and statutory review as distinct statuses. A disclaimer elsewhere does not substantiate an explicit verification statement.

### R4 — High: parking and home totals are not reconciled to actual layouts or the brief

Parking is calculated from region area divided by 27 or 28 m², with minimum quantities such as `Math.max(60, ...)`. The export calls these “Drawn Spaces,” although the workflow stores parking regions rather than laid-out bays. Accessible/EV values are percentages/minima, not checked geometric allocation.

Home counts use typology-specific formulas or a fixed 15 homes per pavilion, independent of the actual apartment layout and, in the pavilion case, the selected number of floors/target.

Reproductions:

- A 55 × 25 m site with a ten-home target reports **30 pavilion homes**, **60 bays in 143 m²**, and approximately **400 m² of amenities outside the plot**. Diagnostics expose the latter, but the option is still generated and can be populated into the project.
- A six-storey brief with a ten-home target reports **60 pavilion homes**; the separate floor template would calculate 23 per six-storey building while the workflow viewer still forces four storeys.
- On that small site, the courtyard option reports two total bays while its independent accessible/EV minima can exceed the total.

Required correction: derive counts from actual placed objects/layouts, apply brief targets/limits and show shortfalls. If only an area proxy is available, explicitly call it a preliminary estimate. Reject or quarantine infeasible alternatives rather than making them active designs.

### R5 — High: generation replaces existing alternatives; workflow state does not survive as one coherent model

`populateSpacioProject()` assigns `project.alternatives = ...` (`residential-workflow.js:192`) instead of adding reviewable options or preserving the existing alternatives. No explicit overwrite decision or undo snapshot is taken there. This is source-confirmed; no user project was used to reproduce destructive replacement.

The generated parking, gardens, utility geometry and brief are not comprehensively persisted: alternatives retain masses, counts, checks and amenities, but not the full generation result/constraints. `generatedData` remains only in the workflow instance. Counts/checks are cached values; normal edits do not regenerate them or mark them stale.

Required correction: create a non-destructive preview, apply it atomically with Undo, persist the complete source/brief/geometry needed to reproduce it and recalculate or invalidate derived plans/counts after edits and reloads.

### R6 — High: active alternative and viewport can disagree

The workflow updates `project.activeAlt`; the main app selects geometry using `S.altId`. No setter for `S.altId` is supplied by the workflow adapter. `commit()` can then overwrite `project.activeAlt` from the old `S.altId`.

Browser reproduction: after successful generation the three tabs and comparison results appeared, but viewport geometry and GFA remained empty/zero. Clicking the normal Garden Pavilions tab displayed three buildings and 9,231 m². The comparison's Activate in 3D state is therefore not sufficient proof the main app is showing that option. DXF/concept exports use the workflow ID while the IFC action uses the app's active model, creating a mismatch risk.

Required correction: use the application's existing alternative-selection operation through a single state boundary. Verify visible geometry, dashboard metrics, selected tab and all exports agree after every activation.

### R7 — Medium: direct Residential Workflow launch crashes

`app.js:5073` calls `plotArea(S.project.site.plot)` although `plotArea()` expects a site object and accesses `site.plot`. The dimensions passed are also bbox fields rather than the width/depth fields shown in the drawer.

Browser error: `TypeError: Cannot read properties of undefined (reading 'length')`, originating in `poly.area2` via `sitecalc.plotArea`.

Required correction: pass the correct data shape and test both direct-site and CAD-inspector entry routes.

### R8 — Medium: brief controls are decorative or incomplete

The submit handler reads target homes, storeys, setback, utility width and parking ratio only. It does not read the dwelling-typology selector or amenity checkboxes. Parking ratio is passed but does not influence the current parking-placement/count formulas. Zero utility width is replaced by 15 via `value || 15` in the UI; several other legitimate zero inputs are similarly defaulted.

There is no residential GFA cap/unit-mix enforcement or fixed-gate/exclusion selection in the brief. Reported total height uses the ground-floor-height parameter, but generated masses contain only `ftf: typicalHeight`; physical model height can disagree with the card.

Required correction: make each visible input affect the design and its saved brief, or disable it honestly. Test numerical sensitivity and zero values. Respect the source plot programme and distinguish changed assumptions.

### R9 — Medium: DWG conversion and CAD provenance are incomplete

`/api/cad/convert` always returns `ok: false`, even when a converter is detected. The actual installed ODA converter is outside PATH and is not located by the current discovery logic. The DXF sample path works; actual in-app DWG conversion does not.

CAD inspector initializes `unitOverride = 'm'` and passes it to parsing, overriding embedded units until the user changes it. It labels coordinates DLTM for generic drawings without establishing their CRS. The sample's “DXF Handle” is the generated candidate ID (`cad_1`), not a source entity handle.

Required correction: support configured local conversion or explicitly state conversion is unavailable, default to embedded-unit detection, request confirmation when units/CRS are unknown and preserve genuine source metadata separately from UI IDs.

## Recommended fix order

1. Stop unsupported utility-clear and fire/egress verification claims; use actual exclusion geometry.
2. Prevent alternative replacement and synchronize active model state.
3. Fix direct launch, then link floor layouts/counts to actual building geometry and storeys.
4. Replace parking proxies with real bay/aisle layouts or clearly labelled estimates; reject infeasible cases.
5. Persist source constraints/briefs and recalculate derived results after editing/reload.
6. Wire all brief controls, then complete DWG/unit/provenance handling.
7. Add browser tests that use visible controls and verify actual geometry/export agreement, plus narrow/irregular/curved/exclusion-heavy parcels and impossible briefs.

Screenshots: `residential-audit-floor-template.png`, `residential-audit-empty-viewport.png`, and `residential-audit-selected-option.png`. Probe details: `residential-workflow-audit-probes-2026-10-27.json` and `residential-imported-parcel-probe-2026-10-27.json`.

**Current verdict: promising prototype UI; the boundary-to-design promise is not yet fulfilled reliably.** These generated options should not be relied upon for actual parcel design or professional compliance decisions until the above issues are resolved.
