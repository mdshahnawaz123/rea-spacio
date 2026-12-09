# Building path — first audit increment

25 October 2026. Implements the observable width-based drawing workflow reviewed in Spacio using independent deterministic geometry.

## Use

Open Building → Building path. Set width, centre/left/right alignment and drawing elevation. Click a start and turns in plan view, then Enter or Finish path. Backspace removes a draft point; Esc clears the draft, then exits. Select the result to edit coordinates and width numerically, drag white reference points or the pink width handle. Move, rotate, duplicate, undo and save preserve the path definition. Free footprint edits detach it.

Demo: http://127.0.0.1:8779/app.html?p=75b57a000e65

For points (20,20), (70,20), (70,60), width 12 m: centre footprint 1,080 m² and six-floor GFA 6,480 m²; left footprint 936 m² and GFA 5,616 m². Side alignment follows drawing direction. These are different footprints, so their areas need not match.

## Repairs

Leaving Compare or Drawings for another sidebar panel closes the overlay and restores sidebar width. Browser verification confirmed Compare → Building leaves no overlay and a 330 px sidebar. Work-together instructions now derive the port from the current page instead of hardcoding 8777.

## Validation

All seven JavaScript regression suites pass: geometry, autosave, schedule, parametric buildings, curves, shape presets and building paths. All web JavaScript files pass syntax checks. All five backend tests pass with localhost access; the initial restricted run could not connect to its test server.

New path tests cover straight/L/U geometry, left/right alignment, invalid turns/intersections, finite exports, quantities, drawing elevation, actual handle/drag methods, rigid transforms, duplication, draft finish/cancel and free-edit detachment. Browser verification covered click drawing and Enter completion, exact coordinate editing, alignment, width editing, undo and persistence through reload. Existing user projects were not changed; a separate demo was created.

## Modified files in this increment

- `web/js/building-path.js` — new validated path offsets and definition parser.
- `web/js/scene.js` — drawing preview, finish/cancel, point/width handles and metadata-preserving moves.
- `web/js/app.js` — creation/inspector controls, undo integration, navigation and current-port fixes.
- `web/js/curves.js` — transforms preserve paths; free editing detaches them.
- `web/js/shape-presets.js` — preset replacement detaches paths.
- `web/js/parametric.js` — flat-roof frame for path buildings.
- `tests/building-path.mjs` — geometry and interaction regression coverage.
- `README.md`, this report and `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md` — workflow and audit follow-up.
- `data/projects/75b57a000e65.json` — isolated demo created through the application.
- `docs/building-path-demo.png` — browser proof of the completed workflow.

No dependencies or backend source changed. No AI software was installed.

## Remaining limitations and sequence

Paths are open straight polylines with miter joins, 2–64 points and width 2–100 m. Invalid/self-touching offsets are rejected. There are no rounded joins, curved centreline segments or closed path loops. Drawing uses a fixed horizontal elevation, not terrain-following or arbitrary surface attachment. Path roofs are flat; shared-type roof compatibility remains a broader follow-up. Existing curved footprint editing remains available but detaches path width control.

Per-storey definitions and differing floor uses/heights remain next, followed by richer unit-type targets/bounds, core/access editing, property hierarchy and improved BIM handoff. Current generated floor layouts and compliance checks retain the concept-level limitations recorded in the audit. This increment does not claim full Spacio parity.
