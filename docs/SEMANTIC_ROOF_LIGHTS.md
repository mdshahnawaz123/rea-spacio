# Semantic IFC roof lights

Flush roof lights now export as individual `IfcWindow` elements with `SKYLIGHT` predefined type, `IfcOpeningElement` geometry, and roof-host void/fill relationships. Export uses the same slope glazing and frame faces as the viewer, removes these faces from the host roof representation to avoid duplicate glazing, and assigns each skylight to the roof's storey. Width and length along the slope are exported as window dimensions and concept properties.

The opening is a closed 0.3 m concept prism along the glazing normal. This is a representation around the aperture, not a specification of the roof assembly thickness. Roof faces already omit the aperture. No design quantities or viewer geometry were changed.

## Checks

All 27 JavaScript regression suites passed; all frontend/simulation source files passed syntax checks. After adding explicit export-summary counts, the affected skylight and facade IFC tests and app syntax check passed again. Backend code is unchanged; five backend tests passed in the previous implementation batch.

The new suite checks skylight counts/dimensions, roof hosts, void/fill relationships, closed opening volume, no duplicate glazing in the roof, rotated buildings, nonzero base elevations, gable/shed roofs, disabled roof lights and rejection of an invalid host.

Actual browser export from the existing roof-lights demo passed the dependency-free IFC subset checker: 14 skylights plus 192 facade windows, one door and 207 linked openings. The export summary reports facade and roof counts separately. Project data was not edited.

Fixtures: `docs/ifc-verification/semantic-roof-lights.ifc` and `docs/ifc-verification/browser-semantic-roof-lights.ifc`. [Browser summary screenshot](semantic-roof-lights-export.png).

## Modified files

- New `web/js/ifc-roof-lights.js`: closed slope-normal opening geometry.
- `web/js/exports.js`: shared tessellation helper and separate skylight/opening products.
- `web/js/ifc-validate.js`: permits exported roof hosts as well as wall hosts while retaining placement, containment and relationship checks.
- `web/js/ifc-facades.js`: separate roof skylight summary count.
- `web/js/app.js`: export description and facade/roof counts.
- New `tests/ifc-roof-lights.mjs`.
- This report, README and continuation-report links, screenshot and two IFC fixtures.

## Limits

Dormer glazing still belongs to the grouped roof mesh. It requires a dedicated dormer facade host implementation before claiming equivalent window semantics. Frames/glazing remain concept surface geometry, without material-layer construction or manufacturer parameters. Independent IFC EXPRESS/MVD validation and round-trip testing in a BIM application remain pending. The built-in checker verifies the exported subset only.

The remaining backlog includes detailed stairs/lifts and roof-space layouts, live associative arrays, advanced vehicle/ramp access, broader analysis benchmarks and professionally verified compliance. Full Spacio parity is not complete.

## Schema references

buildingSMART documents skylights as windows and their opening-fill relationships in [IfcWindow](https://standards.buildingsmart.org/IFC/RELEASE/IFC4/FINAL/HTML/schema/ifcsharedbldgelements/lexical/ifcwindow.htm), with the sloped-roof classification in [IfcWindowTypeEnum](https://standards.buildingsmart.org/IFC/RELEASE/IFC4/FINAL/HTML/schema/ifcsharedbldgelements/lexical/ifcwindowtypeenum.htm).
