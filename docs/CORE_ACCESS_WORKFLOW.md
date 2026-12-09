# Core and access editing — fourth increment

25 October 2026. Adds building-specific core envelopes, served-floor ranges and access corridors to the deterministic floor-layout workflow.

## Use

Select a building, expand **Core and access plan** and choose **Use manual core plan**. For legacy massing, enable the building generator first. Manual mode starts with an empty plan; automatic settings remain available through **Return to automatic cores**. Both mode changes support Undo.

Add a core using its centre X/Y, width/depth, rotation, configured stair/lift counts and served floors. Add access corridors using X/Y coordinate pairs and clear width. Select an existing item to update/remove it. Blank Through floor means the building's current top, so the item follows storey additions. Fixed ranges retain their numbers; ranges above a reduced building are dormant until those floors exist again.

Core dimensions accept 2–30 m, stairs 0–8 and lifts 0–12; at least one component is required. Corridor width accepts 1–6 m, with 2–64 points at least 0.5 m apart. There are at most 24 core definitions and 24 corridors per building. Complete new/edited envelopes must fit within the usable plate, including courtyard exclusions. Core envelopes cannot overlap on the same served floor. An invalid edit does not replace saved geometry.

Corridors must overlap a core or a corridor component containing one. For a concept ground entry, the first corridor point must be near the exterior usable-floor edge. Courtyard edges do not qualify. “Ground” refers to L0; this does not check terrain grades or street access.

Manual plans are independent of shared parameter types. Numeric changes support Undo; save/reload preserves the definitions. Whole-building Move, toolbar Rotate and Duplicate transform cores and corridors together. Footprint/shape dimension edits retain their coordinates and expose outside portions as warnings; existing out-of-bounds items can be repaired incrementally. Switching to automatic removes the manual definitions from the current state; Undo restores them.

## Geometry, quantities and coordination

Each floor uses only its served core/corridor definitions, including parking floors and mixed-use floors. Manual corridors reserve layout area; residential units do not overlap them or cores. Office/retail NIA excludes those areas. Parking capacity uses the remaining area in its existing concept estimate. GFA/GIA measurement rules remain unchanged.

Floor cuts, mini-plans, drawing sheets, 3D core envelopes, IFC core/corridor spaces and mesh exports consume the same per-floor layouts. Excel includes a **Core coordination** sheet with floor use, mode, counts and diagnostic quantities. Automatic stair/lift counts are estimates; manual counts are configured values, not individually modelled assemblies.

Diagnostics include:

- Core footprint unsupported by the preceding floor's core footprint.
- Envelope/corridor area outside the usable floor after footprint edits.
- Corridor components disconnected from cores.
- Missing ground entry or ground cores unreachable from an entry component.
- Homes more than 0.25 m from core/corridor regions after wall offsets.
- Configured stair counts below the existing occupied-floor concept minimum.
- Corridor widths below the project's configured minimum.
- Envelope area below an indicative allowance: 19.2 m²/stair + 13.78 m²/lift + 6 m² per envelope.

Outside/unsupported areas and disconnected counts accumulate across floor instances/interfaces. They are not a single ground footprint. Automatic plans show coordination diagnostics in the inspector; additional manual-plan checks are activated when a manual plan exists. Existing automatic behaviour is preserved.

## Verification

[Core and access demo](http://127.0.0.1:8779/app.html?p=d0f52e4fe6fd) has a six-storey 30 × 20 m building, an aligned 10 × 8 m core envelope, two configured stairs/two lifts per served floor, and two 1.8 m access corridors. All six floors report zero unsupported/outside core area, disconnected corridors and detached homes; the concept ground entry is connected.

Browser tests covered creation/update, invalid placement rejection, floor ranges, corridor removal/Undo, automatic mode/Undo and save/reload. Moving the core start from L0 to L1 exposed 80 m² unsupported at L1. Removing one corridor exposed 12 homes without adjacency; Undo restored zero. Floor cuts show the shared core/corridor layout.

All ten JavaScript suites pass, including the new core/access suite, plus syntax checks and all five backend tests. New tests cover mixed-use and parking floors, exact office NIA, unit/core/corridor exclusion, alignment/connectivity/entry failures, insufficient widths/envelopes, atomic validation, incremental footprint repairs, repeated movement, rotation, persistence, automatic mode, finite meshes, plans, IFC and Excel.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/core-plan.mjs
```

## Modified files

- `web/js/core-plan.js`: definitions, validation, regions, transforms and coordination diagnostics.
- `web/js/layout.js`: per-floor manual core/corridor layout and parking/occupied-area reservations.
- `web/js/metrics.js`: floor-indexed layout caching and coordination reports; analysis signature includes core plans.
- `web/js/curves.js`: whole-building transformations preserve core plans.
- `web/js/scene.js`: movement resets the original plan before applying each drag update, including supported riders.
- `web/js/building-view.js`: manual interior wall bands follow generated unit boundaries instead of filling unused floor space.
- `web/js/checks.js`: manual connectivity, alignment, provision and access concept checks.
- `web/js/app.js`: manual/automatic workflow, core/corridor CRUD, served floors and per-floor report; automatic controls remain available outside manual mode.
- `web/js/exports.js`: Core coordination worksheet.
- `tests/core-plan.mjs`: new regression suite.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and audit follow-up.
- `data/projects/d0f52e4fe6fd.json`: isolated browser-created demo.
- `docs/core-access-demo.png`: browser proof.

Existing user designs were not edited. No backend source, dependencies, credentials or local AI installations changed.

## Remaining limitations

Editing is numeric/coordinate-based; dedicated core drag handles and snapping to walls are not included. Cores are rectangular envelopes, not detailed stairs, lifts, lobbies or shafts. There are no actual doors, stair flights, lift shafts or accessibility turning spaces. Stair/lift counts do not demonstrate geometric fit or capacity. The allowance is an indicative application assumption, not a Dubai code requirement.

Connectivity uses 2D regions and adjacency tolerances. Travel distance remains the existing straight-line estimate, not a routed escape path. Alignment checks operate within each building and do not coordinate separate stacked building volumes. Terrain ramps, fire compartments, exit separation, lift zoning and continuous accessible/escape routes are not certified. A large core envelope touching the one below is insufficient: the check compares full plan coverage, but not structural or service continuity.

Next increment: property hierarchy and clearer selection/quantity scope for building, floor, core and generated spaces.
