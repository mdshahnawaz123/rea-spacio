# Facade doors and openings — seventh increment

25 October 2026. Adds building-specific deterministic door placement to the existing facade system. This increment implements concept exterior/courtyard doors; corridor-to-door routing remains the next increment.

Open [the isolated demo](http://127.0.0.1:8779/app.html?p=0e563187d576), select Building 1, then expand **Doors and access openings** in its right-hand inspector. Choose a facade and floor, enter distance along that facade, width and height, then Add/Update. Existing doors can be selected, removed, or the whole plan cleared. Undo and autosave include these edits. Building parameter types do not copy the door plan.

Door stations follow straight and sampled curved facades, including courtyard edges. Rigid moves and rotations retain stations. Automatic windows that horizontally overlap a door are suppressed. The same door boxes drive the 3D panel, cut wall opening, drawing elevations, floor-plan marker and IFC geometry. Plans label the opening width without inventing a swing operation. Floors with different door arrangements are not grouped together as identical drawing levels. GFA/GIA conventions are unchanged by facade openings.

Width 0.7–4 m and height 1.8–4 m are editor bounds, not authority requirements. Height must fit below the upper slab, and doors must clear facade corners and each other. Invalid edits are rejected before replacing the saved plan. A change in facade count or footprint source invalidates saved references; the inspector flags it, the viewer omits invalid doors, and IFC export blocks until repaired or removed. Retained facade numbers use their current geometry: replacing/reordering edges with the same count/source can still require manual rehosting.

IFC doors use `IfcDoor` with opening dimensions, `.DOOR.` predefined type and `.NOTDEFINED.` operation. Each door fills one `IfcOpeningElement`, which voids its host wall; door and host belong to the same storey. Placements follow wall → opening → door. These attributes follow [buildingSMART's IFC4 IfcDoor specification](https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD1/HTML/schema/ifcsharedbldgelements/lexical/ifcdoor.htm). Concept properties identify floor, facade and dimensions. Door panels are thin tangent solids; there are no frames, hardware or operation assemblies.

## Verification

- All thirteen JavaScript suites and five backend tests pass; application/simulation syntax checks pass.
- New tests cover invalid dimensions/floors/stations, overlap rejection and atomic edits, window suppression, a ray through the actual viewer wall aperture, parsed IFC placement/dimensions on rotated and curved facades, courtyard doors, windows-off behavior, floor-plan labels/grouping and invalid-reference export rejection.
- Browser checks cover adding a door, rejecting zero width, updating, Undo, saving/reloading, and actual IFC download. No browser console errors were observed.
- The demo download contains 24 facade walls, 192 windows, one door and 193 linked openings. Both retained samples pass the generated-file subset checker. The test fixture has 95 windows and one door, demonstrating replacement of an overlapping window.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/doors.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/doors.ifc docs/ifc-verification/browser-doors.ifc
```

The checker verifies this application's IFC subset, not complete EXPRESS/MVD conformance. Independent receiving-application/BIM round-trip validation remains pending. The browser also saved `Door_and_access_openings_demo_Design_1.ifc` in the user's Downloads folder.

## Modified files

- `web/js/doors.js`: door plan validation and facade station metadata.
- `web/js/parametric.js`: shared door boxes and overlapping-window suppression.
- `web/js/building-view.js`: general aperture strips and concept door panels.
- `web/js/drawings.js`: floor markers, elevation panels and level grouping.
- `web/js/ifc-facades.js`: shared door/opening profiles and counts.
- `web/js/exports.js`: semantic door elements, placements, properties and relationships.
- `web/js/ifc-validate.js`: door attributes, dimensions and filling/containment checks.
- `web/js/metrics.js`: door edits invalidate analysis hashes.
- `web/js/app.js`: door inspector, CRUD/Undo and export counts.
- `tests/doors.mjs`: regression and retained-fixture generation.
- `docs/ifc-verification/doors.ifc`, `docs/ifc-verification/browser-doors.ifc`: generated and actual downloaded samples.
- `data/projects/0e563187d576.json`: separate browser-created demo copy.
- `docs/door-access-demo.png`: browser proof.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and follow-up documentation.

No existing user design, backend source, dependencies, API credentials or local AI installation changed.

## Remaining work

Door-to-corridor adjacency and route connection, internal/unit doors, door swings, clear-opening widths, threshold/street/terrain access, accessibility and escape-route checks remain pending. Existing core-entry checks do not imply a route to a newly placed door. Doors are independent of balcony placement and may need manual coordination. Tight curved offsets may block IFC export; tangent panels are concept approximations. Detailed stair/lift assemblies, stable IFC identifiers and independent schema/geometry validation remain pending from the earlier increment. Dubai compliance continues to require configured project conditions and professional review.
