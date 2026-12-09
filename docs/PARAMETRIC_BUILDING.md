> Update, 25 October 2026: [CURVED_BUILDINGS.md](CURVED_BUILDINGS.md) adds editable curved footprints, curve-aware facades and direct-selection fixes.

# Parametric Building generator — 24 October 2026

Implemented as the first focused feature in the independent REA Spacio project. The reference is the native Building generator inspected in the user's authenticated Spacio sketch, documented in `SPACIO_BUILDING_FEATURE.md`. This implementation uses the existing local source and observed behavior; no proprietary source was obtained. No REA GitHub connector was exposed in this session. No packages or local AI were installed.

## Use

Open **Building**, set dimensions and place or draw a rectangle/polygon. Select the building and scroll the right panel to **Building generator**. Expand the parameter groups to edit floors/walls, windows, balconies, roof/cornices or cores. Changes update geometry and quantities. Old simple masses retain their existing behavior until **Enable building generator** is selected.

**Save as new type** stores use, storey count, typical height and generator parameters. Linked buildings share these settings across alternatives. **Make unique** detaches the selected building. Each footprint, position and base remains independent. Types are parameter templates, not linked footprint definitions. Undo includes the shared-type definitions.

Saved verification project: `data/projects/e71d66b9a52a.json`, **Parametric Building demo**, available at `http://127.0.0.1:8779/app.html?p=e71d66b9a52a`. It uses the default synthetic plot. The pre-existing user design was not edited during this increment.

## Implemented

- Distinct ground and typical floor heights; facade/slab/internal-wall thicknesses.
- Generated floor slabs, facade walls with real rectangular openings, window glass, balcony slabs/rails and cornices. Repeated decorative pieces use instanced meshes.
- Grouped-opening and panel-strip facade styles, facade/roof colors, independent enable switches.
- Flat roofs on supported polygons; gable/shed roofs and pitch on a single rectangular footprint, including rotated rectangles.
- Existing deterministic unit subdivision with explicit exterior and unit-wall offsets; configurable core dimensions/spacing or the original heuristic sizing. Spaces and cores can be switched off independently.
- Shared parameter types, new instances, Make unique, migration, saving and undo/redo.
- Live areas, floor plans, elevations, roof sections, parking demand and feasibility quantities. Height checks include roof rise.
- Detailed OBJ, 3D DXF and dotBIM meshes. IFC uses actual storey elevations, slab/wall settings and pitched roof surface geometry.
- Environmental ray geometry includes roof surfaces; floor receptors use actual storey heights; roof samples follow roof elevations/normals. Analyses remain screening estimates.

## Measurement rules

Body height = ground height + (storeys − 1) × typical height. Floor 0 is at base; subsequent floors begin after the ground height. Roof rise is additional height, not an extra floor.

Gross built area is the sum of exterior footprint area × storeys. Existing use-based GFA exclusions still apply. Detailed-building GIA sums inward facade offsets × storeys; legacy GIA retains its configurable allowance. Unit NIA uses unit polygons inset by half the internal-wall width on each edge. These geometric conventions are deterministic concept assumptions, not a certified local measurement standard. Balconies and pitched roof volumes add no GFA/GIA in this implementation. Overlaps remain flagged and summed until corrected.

## Verification

Passed:

```text
node --experimental-default-type=module tests/geometry.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/parametric.mjs
node tests/autosave.mjs
python -m unittest discover -s tests -v
```

Five backend tests passed with isolated loopback servers and mocked provider requests. All application JavaScript files passed syntax checks. The parametric suite checks exact storey levels/areas, GIA response to wall thickness, roof rise and rendered bounds, openings and balcony descriptors, custom/disabled cores, spaces, validation, shared types across alternatives, detachment, legacy compatibility, finite exported geometry, IFC roof faces, drawings and roof analysis samples.

Browser verification created a building, rendered its windows/balconies/gable roof, saved a type, duplicated it, changed a linked roof, verified propagation to the original, undid the change, detached the duplicate and verified independent edits, then removed the temporary duplicate. Ground-floor edits updated height, expanded parameter groups stayed open, and reload preserved parameters/type. No browser console errors were reported. Screenshot: `parametric-building-preview.png`. The single-building demo is intentionally below the default target GFA; it is not presented as a compliant proposal.

## Files added or modified in this increment

| File | Purpose |
|---|---|
| `web/js/parametric.js` | Building defaults, validation, storey/roof math, facade part descriptions, GIA offset and shared-type synchronization. |
| `web/js/building-view.js` | Detailed Three.js geometry and detailed mesh export expansion. |
| `web/js/building.js` | New-building generator defaults. |
| `web/js/model.js` | Project type migration and roof-aware overall height. |
| `web/js/app.js` | Parameter editor, type creation/assignment/uniqueness, undo snapshots, scene layout connection and persistent expanded groups. |
| `web/js/metrics.js` | Detailed GIA/NIA/layout calculations and cache signatures. |
| `web/js/layout.js` | Custom/disabled core placement and body-height sizing. |
| `web/js/scene.js` | Detailed rendering and true floor elevations. |
| `web/js/drawings.js` | Storey levels, facade parts and roof section profiles. |
| `web/js/exports.js` | Detailed mesh exports, real IFC storeys/thicknesses/roofs, nonrepeated DXF floor lines. |
| `web/js/sim/analysis.js` | Body heights, floor receptors, roof occlusion/samples. |
| `web/js/sim/energy.js` | Actual body height for envelope calculations. |
| `tests/parametric.mjs` | Building geometry, quantities, types, analysis and export regressions. |
| `tests/vendor-loader.mjs` | Test-only resolution of the existing vendored Three.js modules. |
| `tests/geometry.mjs` | Updated new-building GIA expectation for explicit wall offsets. |
| `README.md` | Current workflow, formulas and test command. |
| `docs/PROJECT_INSPECTION.md` | Links the baseline inspection to this update. |
| `docs/BUILDING_TOOL.md` | Marks the initial tool report as superseded by this increment. |
| `docs/PARAMETRIC_BUILDING.md` | This report and manifest. |
| `docs/parametric-building-preview.png` | Browser proof of the generator. |
| `data/projects/e71d66b9a52a.json` | Isolated saved verification design. |

For files changed in the earlier architecture/CAD/backend/workflow work, see the manifest in `PROJECT_INSPECTION.md` and the initial Building tool report. Backend source and dependencies were unchanged in this increment.

## Remaining limitations

- Spacio parity is incomplete: no width-based path drawing, arbitrary per-storey sequences, individual floor colors, subspace/roofspace editor, dormers, roof flip/offset, aperture frames/depth/opacity controls, detailed railing patterns, entrance/access side/direction, or parking/roof-access core controls.
- Floor layouts repeat. Units have no room, door, furniture or stair-flight editing. Core placement and travel are heuristic; no route-based egress, accessibility or structural validation.
- Gable/shed roofs require one rectangle. Geometry is a concept surface, not a layered structural roof. Footprint edits that cease to be rectangular fall back to a flat display. Shared types do not synchronize footprints or enforce roof compatibility across differently shaped instances.
- Balconies/cornices do not participate in plot setbacks, inter-building collision, parking obstruction or GFA allowances. Openings/balconies are evenly spaced facade modules, not assigned to individual units or entrances. No optimized facade/core coordination.
- IFC contains slabs/walls/spaces and roof surfaces; windows, balcony objects, railing objects and opening relationships are not yet semantic IFC elements. Rhino retains the existing mass envelope export. IFC was checked for finite output and expected entities, not certified through Revit/ArchiCAD import.
- Window glass is an opaque visual material. Environmental calculations use envelope geometry and simplified glazing assumptions, not detailed aperture/rail shading or a building-performance solver. Energy volume assumptions remain approximate.
- Heavy high-storey/polygon models can create many facade meshes; no large-project performance guarantee. Desktop editor layout requires enough horizontal space; the full editing workspace does not reflow into a phone UI.
- Existing CAD, authority review, parking, security/deployment and feasibility limitations from the inspection still apply. No statutory Dubai compliance certification or production backend deployment is claimed.
