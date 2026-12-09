# Individual floor heights and uses — second increment

25 October 2026. Adds independent floor definitions to the existing building workflow using deterministic calculations. Existing buildings without overrides retain their height and use inheritance.

## Workflow

Select a building and expand **Individual floors** in the right panel. L0 is the ground floor. Choose the floor plan preview, then specify an inclusive From/Through range, optional height and optional use. **Apply floor range** replaces both overrides for that range. A blank height or Inherit default removes that override. **Reset all floors** restores inheritance; Undo restores the previous arrangement.

Height overrides accept 2.4–12 m. Uses are Residential, Office, Retail, Hotel and Parking. Ground height inherits the building generator's ground-floor setting; other heights inherit the default upper height. Uses inherit Default use. Each floor has the same building footprint. Base elevations accumulate actual floor heights; changing a lower floor moves all higher floors.

Overrides belong to individual buildings and are preserved by save, duplication and undo. Shared types continue to control defaults, not overrides. Reducing storeys removes overrides above the new top; undo restores them. Restoring storeys without undo uses defaults for the added floors.

## Calculations and output

- GFA is allocated to each floor's use, including the configured parking GFA percentage.
- GIA uses the existing wall-offset or legacy wall-allowance method. NIA and generated layouts use the assigned floor use.
- Homes, hotel keys, residential mix, parking demand/supply and non-parking sales area sum the applicable floors.
- The schedule filters actual floors by use and elevation; it no longer estimates a mixed-use result by dividing building totals equally.
- Floor plans, Homes cuts, generated interiors, slabs/facades, IFC spaces and Excel floor records use actual floor data. Adjacent plan sheets group only matching use/height arrangements.
- Excel includes a **Building floors** sheet. dotBIM includes serialized floor definitions while retaining its existing default-use/default-height attributes.
- Daylight/noise/view receptors use occupied residential/hotel floor layouts and actual heights. The existing energy model uses actual volume and floor-use-weighted gains/occupancy, remaining one thermal zone per building.
- Concept fire/travel checks inspect occupied floor layouts. Geometry changes invalidate cached analyses.

Office and retail floors now retain open interior space rather than extruding their entire unpartitioned area as an internal wall.

## Verified demo

[Individual floors demo](http://127.0.0.1:8779/app.html?p=8e1901923b9f): a 600 m² footprint with L0 retail at 5 m, L1–2 offices at 4 m each and L3–5 residential at 3.2 m each. Overall body height is 22.6 m; GFA is 3,600 m²; there are 15 generated homes. Office schedule scope reports two floors and 1,200 m² GFA; residential scope reports three floors and 1,800 m² GFA.

Browser checks covered range edits, the level table, invalid-height rejection, reset/undo, save/reload, schedule use filters and Homes cuts at custom elevations. No existing user designs were edited; this is a separate demo project.

All eight JavaScript suites pass (geometry, autosave, schedule, parametric, curves, shapes, building path, individual floors). All application/simulation JavaScript files pass syntax checks. All five backend tests pass. The new floor suite verifies inherited/overridden values, exact elevations, mixed-use quantities and parking, feasibility, schedule reconciliation, plans, analysis receptors, energy response, finite meshes/exports, Excel contents, atomic validation, persistence, shared types and stacking.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/floors.mjs
```

## Modified files

- `web/js/parametric.js`: floor inheritance, validation, heights/elevations and truncation after storey changes.
- `web/js/metrics.js`: per-floor layouts/quantities, use totals, parking and analysis signature.
- `web/js/feasibility.js`: non-parking sales area from actual floor uses.
- `web/js/schedule.js`: use/elevation filtering and exact filtered quantities.
- `web/js/app.js`: range editor, preview, level table and floor-cut layouts.
- `web/js/scene.js`: per-floor interior layouts and preserved overrides during height dragging.
- `web/js/building-view.js`: per-floor interiors and open commercial floor space.
- `web/js/drawings.js`: floor-specific plans, grouping, heights and legacy window elevations.
- `web/js/exports.js`: floor-specific IFC, mesh inputs, Excel and dotBIM floor definitions.
- `web/js/checks.js`: occupied-floor travel/core checks.
- `web/js/sim/analysis.js`: floor-specific residential/hotel receptors.
- `web/js/sim/energy.js`: actual volume and mixed-use gains/occupancy within the existing single-zone estimate.
- `tests/floors.mjs`: new regression suite.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: usage, verification and audit follow-up.
- `data/projects/8e1901923b9f.json`: isolated browser-created demo.
- `docs/individual-floors-demo.png`: browser proof.

No backend source, dependencies, credentials or AI installation changed.

## Remaining limitations

Floors share one footprint and common facade/roof settings. There are no floor-specific setbacks, terraces, split levels, voids or room-by-room CAD editing. Core placement is a concept layout per use; vertical alignment, continuous escape routes, lift zoning and structural coordination are not certified. Office/retail floor plates use open-space NIA estimates. Floor uses do not automatically restyle the facade; some whole-building colors, filenames, Rhino metadata and default-use labels still describe the building default. Rhino remains the existing massing export. Its floor lines use actual elevations.

Energy remains a single building zone with generic gains and conditioning assumptions, including parking; it does not simulate separate thermal zones. Construction and sale rates remain common project assumptions. Dubai checks remain configurable concept assumptions, not an approval. Curved centreline paths and terrain-following buildings remain outside this increment.

Next increment: richer unit-type definitions and target/minimum/maximum mix controls, followed by core/access editing and property hierarchy.
