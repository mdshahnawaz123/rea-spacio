# Flush roof lights — eleventh increment

26 October 2026. First roof-aperture step following the live Spacio inspection. Spacio's Aperture panel exposes roof-aperture style icons plus dormer sides/top controls. This increment adds REA's deterministic flush roof-light workflow; raised dormers are the next separate feature. It does not claim to reproduce Spacio's complete roof-aperture algorithm.

Open [the isolated demo](http://127.0.0.1:8779/app.html?p=4c37ce046af2), select Building 1, choose a rectangular **Gable** or **Shed** roof under Building generator and enable **Generate roof lights (pitched rectangle)**. Expand **Roof lights** to edit width, length on slope and spacing. The demo has fourteen 1.2 × 1.6 m lights at 4 m spacing, seven on each gable slope.

## Implemented behavior

The pitched roof is divided into convex surface tiles, omitting each aperture rectangle. Glazing and four concept frame faces fill each aperture; they are not decorative patches over an uncut roof. Local coordinates follow the rotated rectangular roof frame. Length is measured on the slope, with its horizontal projection derived from the roof angle. Lights stay 0.4 m clear of roof/ridge boundaries and of their neighbors through the spacing rule. Each slope has one centered row, capped at one hundred lights. Slopes too small for the requested size generate none and the inspector reports the resulting count.

Glazing follows the existing visual opacity setting; frame color follows the window-frame color. Frames are fixed concept borders, not detailed profiles or assemblies. The surface panes are lifted 20 mm vertically above the roof plane and frames 40 mm, preventing coincident-surface rendering. These are zero-thickness concept faces rather than waterproof construction details.

Turning lights off restores the original roof surfaces. Existing projects default to disabled; flat roofs, building paths and unsupported nonrectangular roofs produce no lights. The inspector explicitly identifies inactive configurations. The existing roof-choice validation still requires rectangular footprints for pitched roofs. Shared building generator types, Undo and autosave include the new settings.

Viewer geometry, detailed mesh exports, elevation drawing primitives and IFC tessellation use the same roof panels, glazing and frame faces. IFC includes the light geometry in its existing `IfcRoof` body and a `REA_ConceptRoofLights` property set recording count, dimensions and spacing. **Roof lights are not exported as separate semantic `IfcWindow`/`IfcOpeningElement` products yet.** They are not added to the existing facade-window count, and IFC appearance remains metadata rather than styled materials.

GFA, GIA, NIA, homes and parking remain unchanged by roof lights. Existing top-floor slabs and layouts remain intact. Roof-space layouts and actual light transmission to rooms below are not generated. Environmental studies do not yet incorporate the new roof apertures as physical daylight/thermal openings. Pitched-roof height continues to affect the existing height checks.

## Verification

- All seventeen JavaScript suites and five backend tests pass, with application/simulation syntax checks.
- The new suite checks actual roof-surface area removal, slope dimensions/areas, raycast hits on glazing rather than an opaque roof behind it, four frame faces, rotated gable/shed cases, inactive/legacy and undersized roofs, unchanged quantities, drawing generation, finite mesh geometry and IFC output.
- Browser checks generated fourteen lights, changed spacing to produce ten, used Undo to restore fourteen and confirmed fourteen after saving/reloading. The rendered roof and controls were visually inspected; no browser console errors were observed.
- The retained IFC fixture passes the application's subset checker. No full EXPRESS/MVD or independent BIM receiving-application validation was performed. This increment did not create a new browser-downloaded export; the actual exporter was exercised by the regression suite.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/roof-lights.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/roof-lights.ifc
```

## Modified files

- `web/js/roof-lights.js`: deterministic surface tiling, apertures, glazing and frame faces.
- `web/js/parametric.js`: defaults, numeric bounds and shared roof geometry integration.
- `web/js/building-view.js`: roof glazing/frame surface rendering and mesh export integration.
- `web/js/drawings.js`: roof-light glazing/frame elevation primitives.
- `web/js/exports.js`: matching roof tessellation and concept roof-light properties.
- `web/js/app.js`: generator switch, controls and active/inactive counts.
- `tests/roof-lights.mjs`: regression suite and optional fixture generation.
- `docs/ifc-verification/roof-lights.ifc`: retained fixture.
- `data/projects/4c37ce046af2.json`: separate browser-created demo copy.
- `docs/roof-lights-demo.png`: visual proof.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: current workflow and limits.

Existing user project definitions, backend source, dependencies and credentials were not changed. No local AI was installed.

## Next and remaining

Next: raised dormer geometry and its roof intersection. Remaining: independent per-light placement, arbitrary/curved/flat-roof apertures, roof-space layouts, semantic IFC roof windows/openings, detailed construction/frame geometry, roof access and physical environmental-analysis integration. The wider parking/access, full face-edit and complete building-array gaps remain as documented in the audit.
