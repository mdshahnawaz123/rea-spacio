# Flat-top raised dormers — twelfth increment

26 October 2026. Extends the previous flush roof-light workflow with a deterministic raised dormer. Spacio's live Aperture panel was rechecked: Dormer sides was 0.40 m and Dormer top was 0.50 m. Those observed controls informed REA's cheek and roof-slab settings; this is REA's explicit geometry convention, not a claim of identical internal Spacio geometry.

Open [the isolated dormer demo](http://127.0.0.1:8779/app.html?p=ed020a402d32), select Building 1, and choose **Building generator → Roof aperture style → Flat-top dormers**. Keep the pitched-roof aperture switch enabled. **Roof lights** controls shared clear width/spacing; its Flush length on slope field applies only to flush lights. **Dormers** controls glazing height, cheek thickness and roof-slab thickness. The demo has fourteen dormers, 1.2 m clear width, 1.8 m glazing height, 0.4 m cheeks and a 0.5 m roof slab, at 4 m spacing.

## Geometry

Each dormer has vertical glazing and frame faces, two closed triangular-prism cheeks, a front apron face and a closed roof-slab prism. The main roof surface is cut over its complete outer width and uphill footprint. The dormer's flat underside and top meet the main roof at their respective elevations; the rear edge is not left floating above or buried beyond the intended intersection.

The front starts one fifth of the way up each slope. Glazing begins 0.15 m above the local roof surface. For pitch angle `a`, uphill depth is `(0.15 + glazingHeight + roofSlabThickness) / tan(a)`. Increasing glazing height or roof-slab thickness therefore increases the dormer depth. Cheek thickness increases overall width, which also affects repetition spacing/count. Candidates must stay 0.4 m clear of eaves, ridge/slope boundaries and roof ends; those that cannot fit are skipped. The inspector reports the actual count, including zero for an inactive or unsuitable roof.

Both slopes of rectangular gable roofs and the single shed slope are supported, including rotated buildings. Valid dormers stay below the original ridge/high edge, so they do not increase the existing roof-height envelope. Flush lights remain the default for old projects and retain their geometry. Flat/nonrectangular/path roofs remain outside this workflow. New settings participate in shared generator types, Undo and autosave.

## Viewer, drawings and exports

Cheeks use facade color, the slab uses roof color, and glazing/frames follow the existing aperture appearance settings. Viewer geometry, detailed mesh exports, elevation primitives and IFC roof tessellation share the same faces. IFC includes the dormer within the existing `IfcRoof` body and records style, cheek thickness, slab thickness and glazing height in its concept aperture property set. Dormers/windows/openings are **not separate semantic IFC products** yet; IFC presentation styles remain outside the current export scope.

GFA, GIA, NIA, home count and parking do not change when switching the roof-aperture style. Top-floor slabs and layouts remain as before. The added roof volume is not converted into usable attic rooms, and the environmental studies do not yet treat these as physical daylight/thermal openings. The front apron is a concept face, not a complete layered construction. Flashings, drainage, waterproofing, interior finishes, structure and detailing remain unmodeled.

## Verification

- All eighteen JavaScript suites and five backend tests pass, with application/simulation syntax checks.
- The new suite verifies vertical glazing by raycast, actual cheek and slab thicknesses, both rear roof intersections, increasing uphill depth with slab thickness, fit limits, rotated gable/shed roofs, flush fallback, unchanged quantities, drawings, finite mesh geometry and IFC output.
- Browser verification generated fourteen dormers, changed the slab from 0.5 to 0.8 m, restored 0.5 m through Undo, and confirmed the dormer style/count survived saving and reloading. Roof junctions and controls were visually inspected. No browser console errors were observed.
- `docs/ifc-verification/dormers.ifc` is a retained test export and passes the existing generated-file subset checker. No independent BIM/schema/MVD round trip or new browser export download was performed for this increment.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/dormers.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/dormers.ifc
```

## Modified files

- `web/js/roof-lights.js`: raised geometry, cheek/slab prisms, roof intersection and fit rules.
- `web/js/parametric.js`: style, height/thickness defaults and validation; flush-only length label.
- `web/js/building-view.js`: cheek/slab surfaces and materials.
- `web/js/drawings.js`: dormer cheek/slab elevation primitives.
- `web/js/exports.js`: complete dormer roof tessellation and concept metadata.
- `web/js/app.js`: style selector, dormer controls and count/fit guidance.
- `tests/dormers.mjs`: new geometry/export regression suite and fixture generator.
- `docs/ifc-verification/dormers.ifc`: retained IFC fixture.
- `data/projects/ed020a402d32.json`: independent browser-created demonstration copy.
- `docs/raised-dormers-demo.png`: browser proof.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and remaining limits.

Existing user project definitions, backend source, dependencies, credentials and local AI installations were unchanged.

## Next and remaining

The next roof-style increment is a gabled dormer. Independent dormer placement, arbitrary/curved roofs, attic/roof-space layouts, semantic IFC aperture products, physical environmental integration and construction detailing remain pending. The wider parking/roof-access, corridor-to-door, complete array and fuller face-edit gaps remain in the audit.
