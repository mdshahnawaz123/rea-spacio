# Curved building footprints and editing — 25 October 2026

## Reference inspection

The user's screenshot identifies Spacio's selected facade as `BuildingControlCurve`, with control points on the building outline. Spacio's public [center-line controls demonstration](https://www.linkedin.com/posts/spacioapp_spacio-parametricdesign-proptech-activity-7292119585934184449-nzst) describes shape manipulation, consistent widths and split-position editing. This is evidence of the reference workflow, not a specification of its underlying algorithms.

The authenticated sketch was reopened during this increment. It displayed **View Mode** and **Sketch is currently being edited by another user**. Live curve editing in Spacio therefore could not be tested. No attempt was made to bypass its lock or change its design. REA uses independently implemented deterministic quadratic curves based on the requested behavior.

## Using REA's editor

1. Open **Building → Place curved building** for a new building with one bowed edge. The current width, depth, storeys and building parameters apply.
2. For an existing single-outline building, select it and choose **Edit footprint · curves and corners**. Select a flat roof before applying any nonzero bow.
3. Drag a **pink dot** to bend an edge. Positive bow bends outward from the outline, negative inward. **White dots** move corners; **blue arrows** move an edge and both its endpoints. The **yellow arrow** changes storeys. Drag the selected building itself to move it.
4. For precise edits, select **Control edge**, enter **Curve bow** and/or **Corner X/Y**, then press **Apply edge**. The corner is the starting point of that edge. Selecting a viewport control also updates the corresponding edge in the panel.
5. **Straighten edge** sets its bow to zero. **Add corner** splits a straight edge at its midpoint. **Remove corner** joins adjacent straight edges; keep at least three corners. Curved edges must be straightened before these topology changes.
6. Move, rotate, duplicate, undo/redo and save retain curve controls. Shared building parameter types continue to leave each instance's footprint independent.

## Implementation and calculations

Each editable outline stores ordered CCW `points` and one signed `bows` value per edge. Bow is the perpendicular midpoint displacement, in metres. An edge is a quadratic Bezier defined by its endpoints and a control point displaced by twice the bow. It is not an exact circular arc or a general NURBS curve.

The outline is sampled deterministically into the existing polygon pipeline. Curves use even subdivisions including their midpoint, targeting approximately 1 m maximum chord length and 1 cm bow approximation, with a 256-segment cap per edge. Area calculations, layouts, checks, slabs, roof caps, floor plans and exports use this sampled footprint. Finite tessellation means areas approximate the mathematical curve; no exact analytic curved-area certification is claimed.

Facade openings are spaced along the full control-edge length rather than separately on each short tessellation segment. Wall strips are divided at the opening jambs and curve samples, leaving real through-openings. Windows and balcony assemblies orient along the local tangent. Cornices follow the sampled curve. Window/balcony pieces remain straight modules attached along the curved facade.

Validation rejects non-finite controls, more than 64 corners, very short chords, bow beyond 75% of an edge chord, crossings, nonadjacent touching edges and footprints below 4 m². Rejected edits leave the previous model intact. Bow controls are independent per edge and do not enforce a constant-width center-line building.

## Editing errors fixed

- Detailed buildings were grouped in Three.js, while pointer picking searched only top-level meshes. Picking now traverses child meshes and finds the building identity, restoring direct selection and movement.
- Handles render without depth testing. Their ray picking now follows their visible draw order before distance, so a blue face arrow behind a pink curve dot does not unexpectedly move the edge when the visible pink dot is dragged.
- Curve controls travel with move, rotation and duplication, including carried volumes, rather than being left behind when only sampled geometry changes.

## Verification

Passed:

```text
node --experimental-default-type=module tests/geometry.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/parametric.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/curves.mjs
node tests/autosave.mjs
```

All application JavaScript passed syntax checks. Backend source and dependencies were unchanged; no packages or local AI were installed.

New curve tests cover known curved areas, inward/outward bows, full-edge window counts, actual ray-tested window openings, nested mesh selection, handle ordering, actual scene curve/move methods, invalid/touching outlines with no mutation, split corners, rigid transforms, JSON control persistence, legacy straight edges, drawings and finite OBJ/DXF/IFC/dotBIM output.

Browser checks verified creation, numeric bow edits with live area changes, undo/redo, invalid bow rejection, rotation, pink-dot dragging (bow changed from 7 to 12.5 m), direct model selection after deselection, plan/Homes cut at the actual +4 m level, and saved reload. Final demo uses an 8 m bow. No browser console errors were reported. The default target GFA remains unmet; this is a capability demonstration, not a compliant design.

Saved isolated project: **Curved Building demo**, `data/projects/a286fc53c7d9.json`, at `http://127.0.0.1:8779/app.html?p=a286fc53c7d9`. Existing user projects, including the user-edited earlier parametric demo, were preserved. Screenshot: `curved-building-preview.png`.

## File manifest for this increment

| File | Change |
|---|---|
| `web/js/curves.js` | Quadratic controls, sampling, edge-length evaluation, validation, facade paths, transforms and straight-edge splitting. |
| `web/js/parametric.js` | Place windows/balconies/panels along complete curved edges and cornices along their samples. |
| `web/js/building-view.js` | Curved facade walls with real openings; existing slabs, roof and mesh exports use the resulting outline. |
| `web/js/scene.js` | Nested picking, visually ordered handle picking, pink curve handles, corner/face/curve edits and curve-aware movement. |
| `web/js/app.js` | Curved creation preset, footprint editor, precise numeric edits, selected-edge feedback and curve-aware rotation/duplication. |
| `tests/curves.mjs` | Curve geometry, editing, validation, picking, persistence and export regressions. |
| `README.md` | Curved footprint workflow and test command. |
| `docs/PARAMETRIC_BUILDING.md` | Link to the current curved-footprint increment. |
| `docs/CURVED_BUILDINGS.md` | This inspection, instructions, verification and manifest. |
| `docs/curved-building-preview.png` | Verified editor screenshot. |
| `data/projects/a286fc53c7d9.json` | Isolated verification project. |

## Remaining limitations

- This increment implements **curves in plan**, producing vertical curved facades and level slabs. It does not wrap a building over a doubly curved surface, bend floors in 3D, or conform slabs to sloping terrain. Existing terrain/platform calculations remain available separately.
- One exterior outline without courtyards, up to 64 control corners. No curve topology editing inside courtyard holes, exact radius input, tangent constraints, spline-knot editing or constant-width center-line drawing.
- Curved buildings require flat roofs. Detailed pitched roofs remain restricted to rectangles. Shared types can still be assigned incompatible roof settings across dissimilar footprints; the existing renderer falls back to a flat cap when unsupported.
- Windows and balconies are straight tangent modules; tight concave curvature can require manual spacing/depth adjustments. No automatic collision check between balcony assemblies, no curved window fabrication geometry and no unit-to-window coordination.
- The existing layout solver is heuristic. Curving/rotating a footprint can change the generated unit subdivision. No guaranteed unit mix, egress or compliance result.
- IFC exports curved walls as sampled straight wall segments; semantic window openings remain a pre-existing export limitation. Rhino retains its existing envelope export. No export was validated through an external BIM authoring application.
- Performance for very large multi-building/high-storey curved models is not guaranteed. Other limitations in the architecture and parametric-building reports still apply.
