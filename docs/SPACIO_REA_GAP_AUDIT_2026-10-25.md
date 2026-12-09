# Spacio → current REA gap audit

**Current status:** [updated workflow ledger](CURRENT_WORKFLOW_GAPS.md). Earlier increment descriptions below are historical and may list items that have since been implemented.

Twelfth increment: [flat-top raised dormers](RAISED_DORMERS.md) adds editable glazing height, solid cheek and roof-slab thickness, with cut roof surfaces and uphill intersections. Gabled dormers, roof-space layouts and semantic IFC roof-aperture products remain pending.

Eleventh increment: [flush roof lights](ROOF_LIGHTS.md) adds editable size/spacing, cut roof surfaces and matching concept geometry for rectangular gable/shed roofs. Raised dormers, roof-space layouts and semantic IFC roof-window products remain pending.

Tenth increment: [home access repair](HOME_ACCESS_REPAIR.md) resolves the previous demo's five upper-floor adjacency failures through bounded connected fragment merges. The revised demo has nineteen homes with zero detached homes across all floors. Unrepairable geometries remain flagged; this is not door/escape/accessibility certification.

Ninth increment: [automatic core access](AUTOMATIC_CORE_ACCESS.md) adds central/edge circulation, envelope orientation and ground-entry-side controls. Upper-floor home adjacency can remain unresolved and is flagged. Parking/roof access, door routing and detailed stairs/lifts remain pending.

Eighth increment: [aperture opacity, recess and frame color](APERTURE_APPEARANCE.md) implements three directly observed Spacio controls with concept frames and IFC geometry/properties. Roof apertures/dormers, per-floor facade appearance, fuller face editing, complete arrays and automatic core-access options remain pending.

Seventh increment: [facade doors and openings](DOORS_AND_OPENINGS.md) adds editable door stations, shared viewer/drawing geometry and semantic IFC doors. Corridor-to-door routing, swings, internal doors, detailed stair/lift assemblies and independent BIM validation remain pending. Earlier follow-ups describe their state at completion.

Follow-up: the first implementation increment addresses navigation/current-port defects and adds width-based building paths. See [implementation and remaining limitations](BUILDING_PATH_WORKFLOW.md). The audit below records the state before that increment.

Second increment: [individual floor heights and uses](INDIVIDUAL_FLOORS.md) now update geometry, plans, schedules and mixed-use calculations. The historical gaps below should be read with these follow-ups.

Third increment: [unit types and mix targets](UNIT_TYPES_AND_TARGETS.md) adds five types, bounded programme inputs and measured share/size comparisons. Core/access coordination and property hierarchy remain follow-ups.

Fourth increment: [core and access editing](CORE_ACCESS_WORKFLOW.md) adds manual envelopes, served floors, corridors and geometric coordination checks. Property hierarchy and detailed stair/lift/access design remain follow-ups.

Fifth increment: [object hierarchy and scoped properties](OBJECT_HIERARCHY.md) adds building/floor/core/corridor/space inspection and read-only selection quantities. This remains a derived hierarchy rather than a complete persistent BIM object/override system.

Sixth increment: [semantic IFC windows and openings](SEMANTIC_IFC_WINDOWS.md) adds host/void/fill relationships, shared facade geometry and generated-file checks. Full schema/MVD and independent BIM round-trip validation, doors and stair/lift assemblies remain pending.

25 October 2026 · read-only feature/code audit. **No application source, project geometry or numerical settings were changed.** This report and the navigation-defect screenshot are the only new workspace artifacts.

## Conclusion

REA has a working deterministic concept-design foundation: shapes and curved footprints, detailed building parameters, shared parameter types, live quantities, floor cuts, three alternatives, feasibility, configurable checks, analyses, drawings, schedules, pinned metrics and exports.

It does **not** yet reproduce Spacio's depth of building editing, property inheritance, unit-type management, asset handling, quantity scoping or BIM handoff. The next development should deepen these workflows and repair navigation, rather than add more headline dashboard cards. A defensible single “percentage complete” cannot be assigned: similarly named features have very different scopes and levels of validation.

## Audit coverage and evidence

### Spacio checked first

- Reopened the user's [authenticated sketch](https://app.spacio.ai/teams/930a48d9-1257-4eda-a220-001736119c02/projects/23880752-1e90-49d1-8443-c13f087a09c0/sketches/6b0d013f-4cd6-43ca-9f9d-75131de60d2c).
- Inspected the current comparison table, current/reference controls and quantity deltas.
- Inspected the Assets panel: DXF/OBJ/3DM/3DS import descriptions, shared-image behavior, street-section library and building-type placements.
- Inspected Spaces and opened **Edit Unit Types** without changing fields. Verified bed count, name, balconies, occupants, minimum/target/maximum area and target-mix controls, including a 4-bedroom row. Verified the **Optimize unit mix** command; did not run it.
- Inspected the analysis menu without starting a simulation: View Quality, Daylight Potential, Sun Hours, Solar Radiation, Traffic Noise, Wind Comfort and Comfort & Energy.
- Inspected the property categories and current Building, Core, ParkingRamp, Roof and Aperture panels. Verified sequenced storey/facade/color/cornice controls, roof-space generation, core access controls, ramp inclination and aperture/dormer controls.
- Incorporated the directly observed Building drawing modes and Statistics/Object schedule findings from the immediately preceding reviews in this same conversation. Older project settings/drawing-export findings are labeled below as earlier observations rather than freshly retested functions.
- Read the current [official Spacio website](https://spacio.ai/) to distinguish advertised features from verified controls.

This is an audit of the accessible interface and REA source, not access to Spacio's private source code or a certification of its calculations. No geometry was drawn or altered in Spacio; no unit optimization, upload, paid export or purchase was performed. Some menu/tool navigation can affect its usage counter. No new simulation was intentionally run.

### Current REA checked afterwards

Inspected the running application at `http://127.0.0.1:8779/`: Schedule, Building and its selected-building controls, Brief, Analyse, Export and Compare. Reviewed the current geometry, layouts, quantities, checks, schedules, exports, project model and backend source. Used the existing isolated demo; no design values were edited and no new test project was created.

The following implementation anchors are especially relevant:

- `web/js/app.js`: sidebar/navigation, shape palette, Brief, Schedule, pins, drawings, comparison and exports.
- `web/js/parametric.js`: supported building fields, ground/typical heights, roofs and generated facade descriptions.
- `web/js/curves.js`, `shape-presets.js`, `scene.js`: actual footprint representations and editing operations.
- `web/js/layout.js:61`: the existing internal `optimiseMix` routine; `layoutMass` and straight-line travel approximation.
- `web/js/model.js`: five building uses and four exposed residential unit types.
- `web/js/checks.js`: concept rules and permanently pending authority review.
- `web/js/exports.js`: IFC solids/spaces, detailed mesh exports and Rhino envelope export.
- `server.py`, `ai_adapters.py`: local JSON storage/presence/version conflict handling and disabled future cloud-advice boundary.

## What REA already has — do not rebuild these as if missing

| Area | Present now | Important limit |
|---|---|---|
| Building shapes | Rectangle, L, U, T, H, Cross, Courtyard, custom polygons and quadratic curved edges | These are not centre-line/path drawing or general NURBS editing. |
| Direct editing | Move, rotate, duplicate, storeys, face/corner/curve handles, undo/redo, stacking and snapping | Limited object/transform modes and no general floor-level overrides. |
| Detailed building | Walls, slabs, window openings, balconies/rails, cornices, basic roofs and configurable core regions | Procedural concept geometry; not a complete architectural/BIM building model. |
| Reuse | Shared building parameters, linked instances and Make unique | Footprint geometry remains independent; not a complete shared asset/type system. |
| Layout and unit mix | Generated cores/corridors/units, target shares/areas, **internal mix fitting algorithm** and actual mix display | Repeated typical layouts, fixed exposed unit types and no rich optimization workspace. |
| Areas and finances | GFA/GIA/NIA, FAR, coverage, height, homes, parking demand, AED costs/value/surplus | Measurement/cost assumptions remain concept conventions. |
| Alternatives | Three deterministic concepts, six original typologies, editable alternative tabs and comparison | No feasibility guarantee or full baseline/delta analysis. |
| Schedule and pins | Building/floor scopes, filtering/sorting, selection/editing, CSV/XLSX; up to four saved design-total pins | Limited object types and pin scope. |
| Site/CAD/terrain | Map/plot/context workflow, unit-aware ASCII DXF plot candidates, image underlay, terrain/platform/cut-fill | Not a full CAD or site-object editor. |
| Studies | Sun/shadows/daylight/radiation/views/noise/wind/comfort-energy tools | Early-design numerical approximations, not established Spacio parity. |
| Deliverables | Floor/basement/site plans, elevations/sections, SVG/PDF-print/DXF and multiple model/data formats | Detailed BIM semantics and drawing controls remain incomplete. |

## Missing or partial features, ranked

**P1** = high-value next work or a blocker to reliable use/handoff. **P2** = useful depth after the main editing workflow. **P3** = later expansion. Priorities are recommendations for this user's building-first workflow, not Spacio's product roadmap.

| Priority | Feature | Spacio evidence | Current REA gap |
|---|---|---|---|
| P1 | Width-based building paths | Building strip/path mode with width, side toggle and elevation/plane instructions was inspected in the preceding shape review | No draw-a-path workflow maintaining building width through turns. Presets and curved outline editing do not replace it. |
| P1 | Per-storey definition | Current Building properties expose storey sequences and roof-space generation | Ground plus one typical height only; no arbitrary storey sequence, individual floor geometry/use overrides or modeled roof-space schedule. |
| P1 | Rich unit-type editor | Current Edit Unit Types dialog has min/target/max areas, occupancy, balcony counts, bed count and target mix | Brief exposes Studio–3 Bed share/target area only; no 4 Bed/custom-type UI, size ranges, occupant/balcony requirements or detailed per-type compliance display. |
| P1 | Explicit unit optimization workflow | Optimize unit mix and distribution/compliance controls are visible; optimization itself was not run | Internal frontage/mix fitting exists, but no separate controlled optimization action, locked constraints, scenario review or verified min/max-area solver. Do not describe this as “no optimizer at all.” |
| P1 | Core access/circulation | Current Core panel exposes access type/side, direction and parking/roof connectivity | REA can size/place core regions, but cannot control entrances/access orientation or parking/roof connections. Stair/lift labels are estimates; there is no generated stair-flight/entrance/route network. |
| P1 | Property hierarchy | Current categories include Project, Plot, Parcel, Building, Story, Space, Aperture, Core, ramps, streets and context | No equivalent typed object tree with inheritance and per-object overrides. One principal site plot and building masses dominate the current model. |
| P1 | Detailed BIM handoff | Spacio advertises detailed BIM output; that export was **not** exercised | REA IFC contains storeys/slabs/walls/spaces and roof surfaces, but lacks semantic windows/opening relationships, doors/stairs and material/assembly detail. Rhino remains an envelope export. External BIM round-trip validation is missing. |
| P1 | Deployment and multi-user safety | Spacio publicly advertises shared team/project work; permissions/concurrency not load-tested | REA has presence, polling, atomic JSON writes and version conflicts, but no application login, project roles, durable database/audit history or object-level live merge. This is an independently confirmed REA deployment gap, not a claim about Spacio's private backend. |
| P1 | Verified Dubai rule basis | Spacio's public FAQ lists BBR/TEK17; no Dubai certification was established by this audit | REA has editable Dubai concept assumptions, not a sourced/versioned Dubai rule library or routed fire/accessibility validation. Authority review correctly stays pending. This is a separate requirement for REA, not a claim that Spacio solves it. |
| P2 | Roof editing | Current Roof panel has type, direction, angle, offset and color; Building has roof spaces | Flat roofs plus rectangular gable/shed only; no direction/offset controls, arbitrary-footprint pitched roofs, dormers or habitable roof-space measurement rules. |
| P2 | Per-floor facade control | Current Building panel has sequenced facade/color/cornice settings | One facade style/color and one cornice switch per building; no per-storey sequence. |
| P2 | Window/balcony detail | Current Aperture panel includes opacity, depth, frame color and dormer parts; earlier Balcony panel inspection showed railing settings | REA has basic module dimensions and switches; no aperture frame/depth/opacity editor, dormers, configurable rail patterns/colors or opening-to-unit coordination. |
| P2 | Multi-parcel site model | Plot and Parcel are explicit current property categories | No parcel hierarchy, per-parcel planning/programme association or scoped mixed-parcel totals. |
| P2 | Full asset library/imports | Current Assets panel describes DXF/OBJ/3DM/3DS, shared images, streets and building types | REA imports plot boundaries and underlays, not a general multi-format editable asset library. Missing full CAD layer/block/arc handling, asset placement and shared per-alternative visibility. Native DWG was not verified in Spacio. |
| P2 | Parking design controls | Parking/SurfaceParking/ParkingRamp categories and ramp inclination are visible | REA reserves bays/aisles/ramp geometrically and estimates demand, but has no interactive ramp/path editor or demonstrated turning, slope/headroom and accessibility coordination. Spacio's route correctness was not tested either. |
| P2 | Landscape/street/context editing | Current Assets panel contains reusable street sections; properties include Street/Context/Figure | Imported roads/green areas/context exist, but not equivalent editable street-section, tree/figure or general site-object tools. |
| P2 | General site grading | Terrain properties/tools are present; custom terrain upload was observed earlier | REA has grid/platform/contours and cut/fill, not a general terrain-surface grading editor or custom terrain-mesh import. Neither this audit nor the screenshot proves Spacio bends floor slabs over a doubly curved surface. |
| P2 | Quantity/measurement engine | Spacio Statistics/standards UI includes roof/volume/MUA and inclusion rules; standards settings were inspected earlier | REA's area conventions are simpler; missing versioned standards, general inclusion/exclusion rules, roof-space adjustments and full facade/interior-wall/roof/volume schedules. |
| P2 | Wider schedules and filter types | Object schedule has Plot/Building rows and Area Group/Category/Tag filters, verified in the preceding review | REA schedule covers building instances and floor-start scopes; no plot/parking/terrain objects, tag/group filters or unit-by-unit schedule. |
| P2 | Per-pin scope/visualization | Choose levels, unpin and metric geometry visualization were observed; chooser behavior not fully exercised | REA pins are full-design totals only. No independently scoped pin floors/buildings or contributor highlighting. |
| P2 | Reference comparison | Current comparison displays current/reference identification, grouped quantities and deltas | REA compares totals and highlights best values; no selected-baseline deltas, grouped element/terrain comparison or comparable analysis-result deltas. |
| P2 | Drawing presets | Standard/planning/presentation/massing presets and label/grid/context controls were observed in the earlier settings audit | REA generates useful A3 sheets but lacks comparable drawing-style presets, annotation/layer controls and project-shared export settings. |
| P2 | Analysis scope and validation | Current analysis menu verified; advanced Sun Hours scopes/thresholds were observed earlier | Tools exist. Missing flexible sensor/object/level/outdoor-area scoping and validated benchmarks. There is no evidence that similarly named REA and Spacio analyses have equivalent accuracy. |
| P2 | Automated workflow QA | Not a claim about Spacio's test infrastructure | Current REA unit/geometry/export suites pass, but no automated browser suite covers navigation, import/edit/save/reload and external BIM round trips. The overlay defect below escaped the existing suites. |
| P3 | Localization/project standards | Language/unit/project-survey settings were observed earlier | REA's working UI is English/metres with limited project-coordinate/measurement configuration. |
| P3 | Full cloud/team history | Public shared-work claim; version-history depth not tested | Missing cloud project administration, sharing roles, recovery/version-history UI and deployment operations. |

### Important non-findings

- I did **not** verify a Spacio room/door/furniture drawing editor. Its current **Edit units** command opened **Edit Unit Types**, not proof of room-level CAD editing. Room-level editing is missing from REA, but should not be claimed as verified Spacio parity from that button alone.
- I did not verify native DWG or PDF/OCR boundary recognition in Spacio. REA's lack of them is a capability constraint, not evidence of an inspected Spacio feature.
- Spacio's public site mixes Beta/Coming soon descriptions for compliance. Marketing language must not be treated as demonstrated Dubai approval or an engineering benchmark.
- No Qwen/Ollama/local-model installation is needed to close these geometry/editing gaps. Disabled OpenAI/Claude adapters are an intentional current boundary, not a broken geometry feature.

## Concrete current REA defects or reliability issues

### A. Comparison overlay does not close when switching to Building — high priority

Reproduced in the browser:

1. Open **Compare**.
2. Click **Building** in the sidebar.
3. The comparison overlay remains visible and the left building panel stays collapsed.

Observed `#over` visible and `#left` width **0 px** after the sidebar selection. The close button restores the panel. This is a navigation defect, not missing modeling functionality. Inspect `renderRail`/overlay lifecycle in `web/js/app.js`. Schedule has a local overlay-close guard, but other panel switches are not consistently handled.

Evidence: [comparison navigation screenshot](audit-compare-navigation.png). Not fixed because this turn was an audit only.

### B. LAN guidance hardcodes the default port — low priority

Export → Work together displays port **8777**, while the audited app runs on **8779**. A colleague copying that guidance for this deployment can use the wrong address. The instruction should use the actual runtime address/configuration. The default launch may still correctly use 8777; this is a deployment-specific instruction mismatch.

### C. Existing unsupported cases remain product limitations

Nonrectangular pitched roofs, deeply constrained/irregular layouts, balcony/setback interactions, full vehicle access and semantic BIM exports are not proven working merely because the app renders a building and shows areas. They need explicit fixture and end-to-end validation before broader claims.

No browser console errors were reported during this audit. The demo's existing overlap/target-area failures are intentional test-design conditions; they are **not** newly discovered calculation bugs.

## Verification of the current implementation

Reran all six existing JavaScript suites against current source, with no project writes:

```text
node --experimental-default-type=module tests/geometry.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/parametric.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/curves.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/shapes.mjs
node --experimental-default-type=module tests/schedule.mjs
node tests/autosave.mjs
```

All passed. This supports the covered deterministic calculations, geometry, scopes, persistence helpers and exports; it does not establish complete feature parity or catch all UI workflows. Backend behavior was reviewed in source; its five tests were last run successfully in the preceding implementation turn, not rerun for this audit.

## Recommended implementation order

1. **Repair navigation and add browser regressions.** Acceptance: every sidebar switch closes incompatible overlays and restores the expected panels, without losing model state.
2. **Complete building creation/editing.** Width-based path drawing with side alignment/elevation control; useful split/mirror/group controls; persisted per-storey heights and overrides. Split/mirror parity should be individually verified against Spacio before copying semantics.
3. **Expand unit and core planning.** Configurable unit types/size ranges/occupants/balconies, explicit deterministic optimization and per-floor layout overrides; then access sides, core orientation and connected circulation.
4. **Improve architectural handoff.** Semantic IFC openings/windows/doors/stairs, assemblies, richer quantities and drawing presets; validate in a separate BIM application.
5. **Build the sourced Dubai/site/parking workflow.** Versioned project rules and measurement schedules, multi-parcel association and real parking/access checks. Preserve pending review until authoritative validation exists.
6. **Expand assets, analysis scopes and collaboration.** Multi-format assets, scoped pins/schedules/deltas, analysis benchmarks and production account/storage/security infrastructure.

These are recommendations, not implementations performed during this audit.

## Continuation on 26 October 2026

See [the latest continuation report](CONTINUATION_BATCH_2026-10-26.md) for implemented increments, all modified files, verification and the remaining backlog. The historical recommendations above are not a current completion checklist. Full feature parity remains unfinished.
