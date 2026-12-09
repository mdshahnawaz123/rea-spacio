# Structure, accessibility, data sheet and elemental cost plan — 8 December 2026

Four concept-stage screens added to REA Spacio, each with its source and its limits stated where it is shown.

## Structural column-grid screen (`web/js/structure.js`)

- A regular column grid on each building's typical occupied floor plate (its minimum rotated rectangle), with the
  fewest bays that keep every span within the limit. The limit is the rule set's new **Max. column span** (Brief →
  Structure (screening); 9 m by default).
- Source of the limits: The Concrete Centre, *Economic Concrete Frame Elements to Eurocode 2* (Goodchild, Webster,
  Elliott, 2009): in-situ RC flat slabs up to about 8–9 m, post-tensioned flat slabs 12–13 m, ribbed slabs 8–12 m.
- Checks (group **Structure**): column grid within the span limit (irregular plates are "review", never a pass);
  columns clear of the homes (a column more than 0.45 m inside a home stands in the room); cores on the grid (core
  walls within 0.75 m of a grid line both ways); tower columns land on the building below (a building standing on
  another whose columns miss the lower grid needs a transfer floor).
- Floor plans (A-1xx) show the grid dashed, the columns as 0.6 m squares and "INDICATIVE GRID … not a structural
  design"; DXF layer `S-GRID`.
- Not done: member sizing, loads, lateral system, the engineer's real grid.

## Accessible route screen (`web/js/accessibility.js`)

- From every accessible bay's side aisle in surface parking, the straight line to the nearest ground-floor door, or
  to the nearest point of the building outline when no doors are drawn (said in the check). Width: the accessible
  side-aisle width set in Parking. It must not cross a building or parked bays; crossing a driving aisle needs a
  protected crossing. A straight line is the shortest route, so a failure here is a failure on site; a pass still
  needs gradients, kerbs, surfaces and the accessibility code checked. No distance limit is asserted.
- A lift to every floor with homes, from the concept core.

## Planning data sheet (`web/js/submission.js`, Export → Planning data sheet)

- Plot, areas (GFA by use, GIA, NIA, efficiency), FAR and coverage proposed and permitted, height and storeys,
  buildings, homes by type, parking (required, provided, accessible, EV), Green Space Factor. Every line says where
  it comes from: REA Spacio (computed), the brief, or a project setting; missing values stay "not set". It does not
  follow any authority's template field by field: the figures are copied into the authority's own form.

## Elemental cost plan (`web/js/submission.js`, Export → Elemental cost plan)

- Quantities by element in RICS NRM1 order (substructure, frame and upper floors, roof, external walls, windows,
  internal walls and doors, finishes, services, external works), each with the matching Masterplan Twin BOQ
  sections. Facade = perimeter × height; glazing = facade × the window-to-wall ratio.
- An element is priced only when its own rate is entered (Brief → Elemental rates). The feasibility's single
  construction rate is never split by assumed shares; the export compares the elemental total with it.

## Concept package: engine 3

`spacio-engine/3` adds `outputs.structure`, `outputs.accessibility` and `outputs.cost_plan` (quantities only);
amounts, when rates are entered, go in the confidential `finance.cost_plan`. Earlier outputs are unchanged. Masterplan
Twin's test fixtures were re-run with `tools/rerun-concept-package.mjs` (identity and input hash kept).

## Tests

`tests/structure.mjs` (17), `tests/accessibility.mjs` (18), `tests/submission.mjs` (19), `tests/concept-package.mjs`
(section 5c). Full suite: 90 of 90 `.mjs` suites pass.
