# Release-fix recheck — 28 October 2026

**Verdict: substantial progress, but public/architect release approval remains withheld.** This recheck reran source-level, geometry, export and isolated backend probes. It did not repeat a live browser session or external CAD/BIM round trip. No application source was modified.

## Checks performed

- 150 syntax checks passed.
- 54 JavaScript suites passed.
- 15 isolated backend tests passed; real Expo integration excluded and cloud/GPU calls disabled or mocked. The simulated disk-quota recovery warning is expected.
- Reran the independent earlier reproductions against current code; results saved separately in `audit-recheck-2026-10-28.json`.
- Added an independent check of the new apartment objects, their geometry, core reservations and parking-rate behavior: `audit-recheck-unit-geometry-2026-10-28.json`.

## Fixes confirmed

| Previous issue | Current independent result |
|---|---|
| Main path ignored utilities | Recorded 200 m² building/corridor conflict now fails both setbacks and an explicit utility/easement check; no corridor remains in the buildable region. |
| Counts disagreed | On the original parcel fixtures, comparison/main/viewer home totals now agree at 35 / 23 / 35. Surface parking totals also agree at 123 / 104 / 543. However, see the new geometry defect below. |
| Optimizer used full plot | The six tested candidates have zero measured area outside setbacks. |
| Invalid empty plot accepted | API now rejects it with 400; the geometry path no longer crashes on the empty-plot fixture. Self-intersecting plots, negative storey height and enormous coordinates are rejected by the checked validator cases. |
| Shared numeric-input HTML sink | Shared `num()` renderer now escapes values, and the previous rules-field markup is rejected. Another sink remains in Parking, described below. |
| Floor rectangle over a notch | The 785 m² notched footprint is now explicitly unsupported; 2/4/6 home drawings match declared counts, and the tested net labels account for the renderer's width scaling. |
| Narrow parking strip | 100 × 7 m fixture now returns zero bays and an unverified/insufficient-width explanation. |
| Undo incomplete | Probe restores the previous alternative ID, its existence and original site plot. |
| Study race | Result retains original alternative/hash and is marked stale after switching designs. |
| Regeneration selected old design | Prior edit survives and the new `-v2` alternative becomes active. |
| Concept sheet crashed / DXF layers missing | Concept SVG method completes; layered DXF includes homes, parking and garden layers in the tested export. |
| Original CAD | Original parcel 27B348 and attached utility HATCH 26117A remain detected; independently measured utility overlap in tested options is zero. |

## Remaining release blockers

### 1. Apartments are duplicated whole-building polygons

`web/js/metrics.js:25–52` now matches counts by creating schematic apartment records. Each record receives `shape: m.shapes`, an alternating type label and a net-area value, while the resulting layout sets `cores: []`, `corridor: []` and `core: null`.

Independent 30 × 27 m / four-storey fixture:

- Building footprint: **810 m²**.
- Typical floor: **four apartments**.
- Each apartment polygon: **810 m²**, despite a labelled net area of **138.6 m²**.
- First two apartments overlap by **810 m²**.
- No core or corridor geometry is provided to the main layout.
- Main stair check correctly reports a missing core, even though the floor viewer draws stairs/lifts.

This is a numerical reconciliation, not a shared geometric design model. Main floor cuts, spatial checks and IFC space geometry cannot be relied upon until each apartment has its own valid polygon and core/circulation reservations agree with the viewer. This shortcut applies broadly to residential masses without details, potentially affecting older generated designs too.

### 2. Apartment type keys bypass configured parking rates

The new records use `2b` / `3b`, whereas the project model, schedules and parking settings use `b2` / `b3`.

The independent fixture has 15 homes. Changing `parking.b2` to 9 and `parking.b3` to 12 leaves required parking unchanged at **17**. Calculation falls back to the generic rate because the generated type keys do not match. Use the canonical unit types everywhere and test requirement sensitivity.

### 3. A second stored-HTML injection path remains

The corrected shared numeric renderer does not cover the Parking panel's local `field()` helper (`web/js/app.js:610`), which still interpolates values directly into the `value` attribute.

`server._validate_project_document()` accepts a string containing inert HTML markup in `parking.layout_angle`; direct validation returns no error. That value reaches this unescaped helper. This recheck verified the validator and source sink, not JavaScript execution or a browser exploit. Complete schema validation and attribute encoding are still necessary across all renderers and JSON import paths.

### 4. Surface-parking quantities can still use cached results

`metrics.js` falls back to `alt.parkingLayout.bays` / `alt.counts.parkingBays` when the main layout reports no surface bays. Matching displayed totals therefore does not establish that the main parking geometry, access checks, edit invalidation and exports share one current layout. Revalidate the persisted stall/aisle geometry after building/plot/constraint edits rather than trusting cached counts.

### 5. Public/shared deployment remains unauthenticated

Project reads without credentials still return 200. This is consistent with the documented local desktop design, but remains a blocker for shared-office or public hosting. Keep loopback-only operation until authentication, project authorization and deployment hardening are implemented.

## Still unverified

External IFC/BIM round trips and georeferencing; complete circulation/daylight geometry; large-model/concurrent-user performance; independent environmental-analysis accuracy; accessibility; off-machine backup recovery and operational monitoring. Passing tests do not establish these capabilities.

## Next action

Replace the synthetic whole-footprint apartment records with real unit/core/corridor geometry; fix canonical type keys and parking sensitivity; close the remaining Parking HTML sink; then test edit → save → reopen → export against the same model revision. Retain the successful regression fixes listed above. A supervised architect pilot can be reconsidered after these blockers are resolved; this recheck does not approve a public release.
