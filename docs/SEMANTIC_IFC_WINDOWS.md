# Semantic IFC windows and wall openings — sixth increment

25 October 2026. Extends IFC export with window elements, voiding openings and host/filling relationships from the existing deterministic facade model.

## Workflow and behaviour

Open **Export → IFC 4**. The card reports facade wall, window and opening counts for the current design. Export runs structural checks before starting the download; a failed check prevents that download. Counts refresh after committed edits and Undo. The isolated [demo](http://127.0.0.1:8779/app.html?p=371629856cf1) reports 24 facade walls, 192 windows and 192 linked openings.

Every generated window is exported as `IfcWindow`, filling an `IfcOpeningElement` through `IfcRelFillsElement`. The opening voids its facade wall through `IfcRelVoidsElement`. Windows and host walls belong to the same storey; openings are linked to their hosts rather than directly contained by storeys. Placement chains follow wall → opening → window.

This follows the relationship and containment conventions described in buildingSMART's [IfcOpeningElement documentation](https://standards.buildingsmart.org/IFC/RELEASE/IFC4/FINAL/HTML/schema/ifcproductextension/lexical/ifcopeningelement.htm) and the dimensions/type attributes in [IfcWindow](https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD1/HTML/schema/ifcsharedbldgelements/lexical/ifcwindow.htm).

Window positions, dimensions and floor/facade indices come from `buildingParts`, the same source as the viewer. The metadata addition does not change rendered window dimensions or counts. Wall bands and opening profiles follow control facades, including sampled curved facades and courtyard walls. Profiles that cross themselves because of tight curvature/thick walls are rejected with an actionable export error.

Ground/upper height overrides, floor uses, base elevations and rotations are included. Floors too short for a window generate none, matching the viewer. Legacy masses without a detailed generator produce no invented windows. Turning Generate windows off removes both semantic windows and their openings.

The project WWR remains an analysis assumption and is preserved explicitly as `ProjectWWRAssumption` in `REA_ConceptFacade`; it is not presented as a measured aperture ratio. Window concept properties identify floor, facade, size, nominal opening area and curved/courtyard status. Glazing is a simple thin solid matching the existing pane, not a detailed frame or glazing assembly.

## Validation and samples

All twelve JavaScript regression suites and all five backend tests pass, with application/simulation syntax checks. The new suite compares window centres parsed back from actual STEP placement/geometry records with viewer data within 5 mm in the fixtures. It checks nominal dimensions, floor limits, opening/wall intersections for straight facades, relationship cardinality, storey containment and curved/courtyard cases. Corrupt-file tests cover missing relationships/references, negative dimensions, placement cycles, illegal opening containment, incomplete STEP envelopes and quoted project names containing STEP-like text.

The dependency-free checker validates this application's IFC facade subset: references, key entity attribute counts, positive dimensions/extrusions, coordinates, GUID uniqueness, host/fill links, spatial containment and placement chains. **It is not a full EXPRESS-schema or model-view-definition validator.** No independent IFC parser/geometry tool was installed or available in the checked environment, and no external BIM round trip was completed.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/ifc-windows.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/browser-demo.ifc
```

Retained samples:

| File | Case | Windows/openings |
| --- | --- | --- |
| `ifc-verification/straight.ifc` | Rotated straight building; mixed uses/heights and fractional base | 96 / 96 |
| `ifc-verification/curved.ifc` | Bowed control facade with mixed floor heights | 96 / 96 |
| `ifc-verification/courtyard.ifc` | Rotated courtyard, including inward-facing facades | 240 / 240 |
| `ifc-verification/browser-demo.ifc` | Actual browser-downloaded six-storey demo | 192 / 192 |

All four pass the subset checker. Counts and results are saved in `ifc-verification/validation.jsonl`. Browser verification also covered counts dropping to zero when windows were disabled, Undo restoring 192, and the actual IFC download. The final browser download was retained in the workspace. The browser also created `IFC_windows_and_openings_demo_Design_1.ifc` and `IFC_windows_and_openings_demo_Design_1 (1).ifc` in the user's Downloads folder during verification.

## Modified files

- `web/js/parametric.js`: floor/facade/distance metadata on existing generated window boxes.
- `web/js/ifc-facades.js`: shared facade profiles and window/opening export geometry.
- `web/js/ifc-validate.js`: generated STEP subset checks and export assertion.
- `web/js/exports.js`: semantic walls/windows/openings, relationships, placements, concept properties and validation before returning IFC.
- `web/js/app.js`: updated IFC card, counts and refresh after committed changes.
- `tools/validate-ifc.mjs`: standalone local checker, no installed dependencies required.
- `tests/ifc-windows.mjs`: geometry, parsed STEP placement, relationship and rejection regression suite; optional fixture generation.
- `tests/floors.mjs`, `tests/unit-program.mjs`: finite-value checks now identify invalid numeric tokens rather than matching letters inside random IFC GUIDs.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: usage, sources and audit follow-up.
- `docs/ifc-verification/straight.ifc`, `curved.ifc`, `courtyard.ifc`, `browser-demo.ifc`, `validation.jsonl`: retained output and checker results.
- `data/projects/371629856cf1.json`: isolated browser-created copy; windows-off/Undo test restored enabled windows.
- `docs/ifc-export-demo.png`: browser proof.

Existing user designs were not edited. No backend source, dependencies, credentials or local AI installations changed.

## Remaining limitations and next step

Receiving applications must apply the void relationships to cut the wall bodies; independent Boolean geometry/rendering and BIM round-trip verification remain pending. Curved profiles are sampled polygons, not analytic IFC curves. Curved glazing retains the viewer's tangent-pane approximation, which is not a fabrication fit guarantee. Doors, stair flights, lift assemblies, window frames, material layers, detailed glazing properties and window-to-room boundaries are not included. Global IDs still regenerate per export, and the existing label encoder retains its ASCII fallback.

The existing IFC4 header is not a claim of certified Reference View/MVD conformance. Full schema validation, receiving-application tests and semantic door/access modelling remain the next handoff work.
