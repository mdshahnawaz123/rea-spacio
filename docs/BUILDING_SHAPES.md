# Building shape presets — 25 October 2026

## Spacio reference checked first

Reopened the user's [Spacio sketch](https://app.spacio.ai/teams/930a48d9-1257-4eda-a220-001736119c02/projects/23880752-1e90-49d1-8443-c13f087a09c0/sketches/6b0d013f-4cd6-43ca-9f9d-75131de60d2c) before implementation. The native Building toolbar exposed polygon/path-style drawing and a width-based mode. Selecting the width mode showed a **Width** slider, a **12.00 m** field, **toggle side**, **lock elevation**, and ALT snap/plane alignment guidance. No named L/U preset gallery was found in those inspected controls. No building was drawn or changed in the Spacio project.

REA implements its own deterministic shape gallery rather than claiming an exact copy of Spacio's internal geometry or a verified named-preset feature.

## Available shapes and workflow

**Building → New building** now includes Rectangle, L shape, U shape, T shape, H shape, Cross and Courtyard silhouettes. Select a shape, set overall width/depth and wing thickness, then press **Place [shape]**. Placement uses the buildable plot centre and current storeys, use and detailed-building settings. Existing rectangle, free polygon and curved-building tools remain available.

Select a placed preset and use **Shape dimensions** to resize its overall width/depth, change wing thickness, change shape, or rotate it. **Apply shape dimensions** keeps its stored placement centre. Undo/redo and saved project files include these parameters. Duplicate, rotate and move carry them with the geometry, including carried volumes.

Custom face/corner/curve editing detaches the preset dimensions, so a later dimension change cannot unexpectedly overwrite a hand-edited footprint. Shared building parameter types remain independent of the footprint. Existing manually drawn/imported buildings are not automatically converted to presets.

The Courtyard shape is one building with a real interior hole, not four overlapping masses. Its void is excluded from floor plates, roof caps, areas and drawings. Courtyard facades use the existing hole-aware window generation.

## Geometry and validation

Straight rectangles are joined with the existing Clipper polygon engine. Courtyard stores an exterior CCW ring and interior CW hole. There are no overlapping-component area sums. Presets use the same detailed-building, quantity, parking, checks, drawing and export pipelines as other buildings.

For overall width `w`, depth `d`, wing thickness `t`:

| Shape | Footprint area |
|---|---|
| Rectangle | `w*d` |
| L, T, Cross | `t*(w+d)-t*t` |
| U | `w*t+2*t*(d-t)` |
| H | `2*d*t+t*(w-2*t)` |
| Courtyard | `w*d-(w-2*t)*(d-2*t)` |

Preset width/depth must be finite and 4–1000 m. Nonrectangular presets require `t >= 2 m` and `2*t+2 <= min(w,d)`, leaving at least 2 m between opposite wings. This is a geometry constraint, not a planning/egress allowance. Invalid edits preserve the previous building and do not add an undo entry. Nonrectangular detailed buildings require a flat roof.

## Additional correction

Browser floor-plan verification found that the Homes overlay was below the detailed slab's upper surface. Its elevation now includes that slab thickness, exposing the colored unit layout in the floor cut. This applies to all detailed buildings, including the curved generator.

Export regression checks were also narrowed to complete invalid numeric tokens. A randomly generated IFC identifier containing the letters `NaN` no longer causes a false failure.

## Verification and demo

Passed all five suites and JavaScript syntax checks:

```text
node --experimental-default-type=module tests/geometry.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/parametric.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/curves.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/shapes.mjs
node tests/autosave.mjs
```

The new shape suite covers exact footprint/GFA areas for all seven forms, courtyard holes, GIA/NIA reconciliation, detailed meshes, drawings, finite OBJ/DXF/IFC exports, IFC void profiles, silhouette generation, stored parameters, rotated/translated regeneration, repeated move events, duplication isolation, dimension edits, invalid edits without mutation, and detachment for custom curves.

Browser checks created all seven forms in separate alternatives. L dimensions were changed from 30 × 20 m with 6 m wings to 50 × 40 m with 12 m wings, producing a 936 m² footprint and 5,616 m² GFA for six storeys. U produced 1,272 m² / 7,632 m², and Courtyard 1,584 m² / 9,504 m². Invalid wing thickness was rejected; undo/redo restored dimensions. Saved reload retained the seven alternatives and preset parameters. The Courtyard floor cut retained its open centre and displayed colored units above the slab. No browser console errors were reported.

Isolated demo: **Building shape examples**, `data/projects/63a655dc848a.json`, at `http://127.0.0.1:8779/app.html?p=63a655dc848a`. Each alternative has one example on the default synthetic plot. **Design 1** is the L example; the other tabs carry shape names. The U alternative is left active. Existing user designs were preserved.

The stopped local server was restarted on loopback port 8779. No backend source, dependency installation or local AI changed.

## Added/modified files

| File | Change |
|---|---|
| `web/js/shape-presets.js` | Seven geometry definitions, validation, application and matching SVG silhouettes. |
| `web/js/app.js` | Creation gallery, wing settings, placement, persistent shape editor, detachment and floor-cut overlay correction. |
| `web/css/app.css` | Shape gallery, selection and focus styling. |
| `web/js/curves.js` | Carry preset centre/orientation through rigid transforms; detach on free-outline editing. |
| `web/js/scene.js` | Keep preset metadata stable during repeated move events and detach on custom face/corner edits. |
| `tests/shapes.mjs` | New geometry/editing/persistence/export regression suite. |
| `tests/parametric.mjs` | Avoid false invalid-number matches inside random IFC identifiers. |
| `tests/curves.mjs` | Same export assertion correction. |
| `README.md` | Shape workflow and regression command. |
| `docs/BUILDING_SHAPES.md` | This inspection, workflow, manifest and limitations. |
| `docs/building-shapes-preview.png` | U-building and full gallery verification screenshot. |
| `docs/courtyard-plan-preview.png` | Courtyard floor cut showing the void and visible unit colors. |
| `data/projects/63a655dc848a.json` | Isolated saved examples. |

## Remaining limitations

- Uniform wing thickness and symmetric U/T/H/Cross/Courtyard forms. Independent arm lengths, unequal wing depths, courtyard offsets and arbitrary angles between wings require custom corner/face editing, which detaches the preset.
- This gallery provides ready-made forms. Spacio-style constant-width centre-line drawing with side alignment is not yet implemented in REA. Existing free polygon and curved-edge drawing/editing remain separate tools. No new oval/circular or arbitrary spline presets were added.
- Layouts and core placement remain heuristic. Narrow wings can produce poor unit yields or unusable circulation. Shapes do not guarantee target area, unit mix, vehicle access, accessibility, fire egress or Dubai compliance.
- Models are placed at a common plot centre. Repeated placement can overlap; checks flag it. No automatic arrangement, collision avoidance or fit-to-plot optimizer was added.
- Nonrectangular detailed presets use flat roofs. Courtyard-hole corner/curve editing is not exposed; changing its wing dimensions regenerates the hole. Balconies and cornices still do not participate in planning setbacks or collision checks.
- Existing IFC semantic-opening, Rhino envelope, deployment/security, terrain and performance limitations from the earlier reports remain in force.
