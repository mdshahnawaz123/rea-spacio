# Spacio parity implementation batch — 26 October 2026

## Reference inspection

Read-only inspection of the signed-in [Spacio sketch](https://app.spacio.ai/teams/930a48d9-1257-4eda-a220-001736119c02/projects/23880752-1e90-49d1-8443-c13f087a09c0/sketches/6b0d013f-4cd6-43ca-9f9d-75131de60d2c) property categories. No sketch geometry or property values were changed. No private source or backend algorithms were extracted. Current live UI, previous inspections and local tests support the scoped comparison below; this is not an exhaustive parity certificate.

| Observed Spacio control | REA status after this batch |
|---|---|
| SurfaceParking width/depth/drive width, Optimized/Island/Grid | Existing deterministic packing; now independently editable per surface area |
| BuildingArray building type | Complete templates and explicit linked-template publication already supported |
| BuildingArray count and gap controls | Saved site-axis grid definitions now regenerate from their source with stable slot IDs |
| BuildingArray Custom/Pattern, group setbacks, curve offset, group mirroring, attached dwellings, parcels and parcel positioning | Partial/missing; saved grid regeneration does not implement these workflows |
| Roof flip direction and angle | Axis rotation and slope reversal added to existing rectangular gable/shed roofs |
| Roof offset and full roof type choices | Not implemented/fully verified; do not infer from axis controls |
| Building storey heights, facade styles, thickness, color and cornices | Existing deterministic per-floor settings; not every object-scope inheritance operation is verified |
| Building roof spaces | Missing |
| Core enable/dimensions/access type/ground access/direction/spacing/parking access/roof access | Existing core envelopes, routes and reservations; detailed stairs/lifts and complete accessible vertical circulation remain missing |

## Implemented changes

### Independent surface-area settings

Dimensions, layout style, row angle, inset and accessible/EV allocations now edit only the selected surface area. Each stores sparse overrides; Use shared defaults clears them. The existing basement settings remain the shared fallback. Existing projects keep their prior geometry until an area is edited. Vehicle settings remain shared. Validation rejects unsupported keys and invalid dimensions before committing changes.

Browser demo: widening East parking to 3 m changed its capacity from 46 to 34 and the aggregate from 104 to 92. Main retained 2.5 m and 58 bays. East EV target 1 survived save/reload independently. Reset restored inherited dimensions and the original 104-bay aggregate. Tests also confirm basement isolation and separate primary-area settings.

### Saved grid regeneration

Repeat building now offers a saved grid alongside independent copies. Saved counts and spacing reload in the source inspector. Regeneration copies the current source geometry, floor settings, doors, cores and routes, replacing existing member edits. Surviving grid slots keep building IDs; reducing counts removes excess members. Detach preserves all buildings as independent objects. Source deletion detaches the group. Operations use normal Undo and validate candidate geometry before commit. Arrays belong to one alternative; duplicating an alternative produces independent buildings rather than stale group references.

Browser demo: created 2 buildings (7,200 m² GFA), regenerated to 3 (10,800 m²), Undo returned to 2, and reloaded source controls retained columns=2. Resized to 1 and detached after testing to restore the original single-building demo. Curved patterns, automatic live regeneration, per-member override preservation and group mirroring remain pending.

### Roof direction

Added Turn roof axis 90° and Reverse roof slope direction in Building generator. Shared roof frame drives elevations, slope rise, roof lights/dormers, model, drawings and mesh/IFC output. Axis changes may alter building height, while floor quantities remain unchanged. Gable reversal preserves the symmetric roof silhouette. Flat/nonrectangular/path roofs retain their previous support limits.

Browser demo: axis switch changed the generated flush roof lights from 14 to 10. Both controls survived reload. Demo values were restored after testing. Regression checks cover shed high/low-side reversal, rise/height after axis switch, unchanged floor quantities, dormers, rotation, IFC structural checks and persistence.

### Display fixes

Combined surface layouts now preserve planting islands instead of dropping them during aggregation. Pedestrian corridor regions now render in the model using the same clear/review colors as the drawing. No bay counts are changed by route rendering.

## Verification

- All 42 JavaScript suites passed after the final geometry changes.
- All application JavaScript syntax checks passed.
- All 5 backend lifecycle, security and API-adapter tests passed with localhost test connections permitted.
- No new dependencies, local AI models or external AI calls. Backend code unchanged.

## Modified files

- web/js/parking-settings.js — new shared-default/per-area override validation.
- web/js/parking-lots.js — scoped settings and preserved aggregate planting islands.
- web/js/building-array.js — saved grid regeneration and detach operations.
- web/js/parametric.js — roof axis/reversal defaults and shared frame.
- web/js/app.js — settings scope/reset, saved-grid controls, roof direction controls and source deletion cleanup.
- web/js/scene.js — pedestrian corridor rendering.
- tests/parking-settings.mjs — new scoped geometry/targets, isolation, reset, planting aggregation and validation coverage.
- tests/saved-building-array.mjs — new stable IDs, regeneration, resize/detach, persistence and atomic rejection coverage.
- tests/roof-direction.mjs — new geometry/quantities/IFC/persistence coverage.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md, this report — workflow status.

## Remaining scope

Full parity is not achieved. Reference-confirmed gaps include roof spaces, richer array patterns/parcels/mirroring and roof offset. Other pending implementation/validation includes split/mirror/group editing, object-specific overrides, detailed vertical circulation, broader CAD/site fidelity, parking exits/angled bays/chargers, 3D multi-level ramps, engineering access validation, independent BIM/analysis benchmarks, verified Dubai rules and production collaboration/security. Those engineering and production checks are tracked separately from observed Spacio UI features; they are not claimed to be absent from Spacio.
