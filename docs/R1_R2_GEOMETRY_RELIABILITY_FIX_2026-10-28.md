# R1 / R2 geometry-reliability fixes — 28 October 2026

Scope: the two blockers in `RELEASE_GEOMETRY_RECHECK_2026-10-28.md`:
- **R1:** the apartment viewer disagrees with the main model.
- **R2:** parking revalidation misses blocked aisles.

**R3** (no authentication) is unchanged. The app stays loopback-only, and shared hosting remains blocked.

Verification used disposable project storage only. No existing user project was modified. Cloud AI stayed disabled, no provider was called and nothing was deployed publicly.

## 1. Changes mapped to the findings

### R1: one authoritative floor model

`FloorPlanGenerator.spatialModel()` (`web/js/floor-plans.js`) is now the only definition of a schematic floor. It builds, in the building's own axes:
- the envelope, the five core parts, the corridor, and the ground-floor lobby;
- for each home: a balcony polygon, a wall allowance, the internal area, rooms, internal partitions and unallocated space.

Consumers:

| Consumer | Uses |
|---|---|
| Main figures (`metrics.js`) | `generateSpatialFloor()`: the same model mapped to world coordinates. Floor NIA = Σ internal area. |
| Viewer (`renderSVG`) | The same model in local axes. It draws the real unit, core, corridor, lobby, room, balcony and wall polygons, and labels each home with its own measured areas. It adds a per-home schedule, a reconciliation line and the measurement rules. The old template `aptNetArea` (138.6 m²) has been removed. |
| Schedules (`schedule.js`, XLSX "Homes" sheet) | Figures NIA. XLSX gains columns for gross, walls, balcony, internal, partitions, rooms, unallocated, net, and the area basis. |
| Drawings (`drawings.js`) | Units, balcony and rooms on the layers `A-AREA-UNITS`, `A-AREA-BALCONY`, `A-AREA-ROOMS` and `A-AREA-LOBBY`. Labels show internal and balcony areas. Floor-plan grouping now separates floors whose layouts differ (before, "Levels 0–3" showed only the ground floor). |
| IFC (`exports.js`) | The `Siteform_Unit` pset carries GrossArea, WallAllowance, BalconyArea, InternalArea, PartitionArea, RoomArea, UnallocatedArea, NetArea, Rooms and AreaBasis. Each balcony is an `.EXTERNAL.` IFCSPACE. The old `NetArea = envelope` mislabel is fixed. |

**Measurement rules** (`FloorPlanGenerator.MEASUREMENT`, printed on every viewer sheet):
- **Gross:** the unit envelope, measured to the facade face, the party-wall centre line and the corridor or core face. This is `unit.area`, and it equals the polygon area.
- **Walls:** 300 mm along the facade; 100 mm (half of a 200 mm wall) to party, corridor and core sides. The balcony is excluded.
- **Balcony:** the recessed private balcony, open to the air.
- **Internal** = gross − walls − balcony. This is the main-figure NIA.
- **Net** = rooms + unallocated = internal − 100 mm partitions.
- **Reconciliation:** gross = walls + balcony + partitions + rooms + unallocated. The residual is 0.00 m² on every tested home.

**Other R1 points:**
- **Rotated buildings:** a rectangle has two equal envelope frames. The frame choice is now stable, taking the first edge in ring order. Before, a rotated building's plan could flip 180° because of rounding noise.
- **Unsupported layouts, reported honestly:**
  - Notched, holed and multi-shape plates are refused, as before.
  - **New:** plates where the 2/4/6-home template would produce homes over 320 m² or deeper than 14 m are also refused. Example: a 76 × 34 m wing would have given 400 m² homes. The figures then use the general layout engine, and the viewer states why.

### R2: parking revalidated as a network

New module `web/js/parking-access.js`, `revalidateStoredParking()`. It is used by `metrics.js` and, at generation time, by `residential-generator.js`. On every recompute it works from the current geometry:
1. **Usable driving space** = recorded aisles ∩ plot − buildings − exclusions. Blocked and outside-plot aisle areas are reported.
2. **Width check:** a morphological opening keeps only space at least the minimum aisle width wide. The minimum is `parking.aisle_w`, default 6 m. The opening radius is half the width minus 5 cm, so a 6.0 m aisle survives the 1 mm polygon grid but an aisle narrowed by 10 cm or more does not.
3. **Entry:**
   - **Recorded route** (designer): the strip must lie inside the plot, be clear of buildings and exclusions, and start on the boundary.
   - **Generated route:** the workflow now records a driveway from a new cross aisle to the nearest clear boundary point.
   - **Assumed driveway** to the frontage, used when nothing is recorded.
   - Generated and assumed entries are always labelled unverified.
4. **Stall counting:** a stall counts only if it is fully inside the plot, clear of buildings and exclusions, and opens onto a reachable, wide-enough aisle along at least 80% of its width. Each stall gets a status: `reachable`, `under_building`, `in_exclusion`, `outside_plot`, `aisle_too_narrow`, `no_aisle_access` or `not_connected_to_entry`.

**Generator fix.** Before, the generated aisles were isolated strips with no cross aisle and no entry. Validated honestly, they would have reached 0 bays. Now:
- every option gets a spine (cross aisle) joining all aisles;
- a driveway is recorded as the entry;
- only bays the shared check can reach are kept.

**Where the result appears:**
- **Checks:**
  - new "Surface layout access" (`fail` when bays are lost; `unverified` when every bay is reachable but the entry is generated or assumed);
  - new "Surface entry verification" (`unverified`);
  - "Parking provided" becomes `unverified` when it is met only thanks to surface bays behind an unverified entry. A new `Unverified` pill appears in the UI and on the drawing cover; the XLSX reports it as "Unverified".
- **Dashboard:**
  - The Parking KPI shows "surface N/M reachable (entry unverified)".
  - The Stats drawer's Parking tab now shows the real required, provided, surface, above-ground and basement figures. It previously invented values: basement = provided × 0.65, provided = required × 1.05.
  - The Space tab's "Estimated dwelling units" (GFA/85) is replaced by the planned home count, and per-use GFA now comes from the figures.
- **Drawings:** sheet A-102 shows the saved layout, revalidated. Counted bays are green; lost bays are red, on layer `A-PARK-BAYS-NOT-COUNTED`. It also shows usable aisles and the entry.
- **Workflow exports:** the DXF adds `REA_PARKING_AISLES_USABLE`, `REA_PARKING_BAYS_COUNTED` and `REA_PARKING_BAYS_NOT_COUNTED`. The concept sheet shows the revalidated count and the entry status instead of the generation-time count.
- **Invalidation:** parking is recomputed on every design computation, so building, plot, exclusion and parking-setting edits apply immediately. The saved stalls themselves are never modified.

## 2. Tests run

| Check | Result |
|---|---|
| Syntax (`tests/check_syntax.py`) | Pass (all modules, workers, inline scripts, tests) |
| JavaScript suites (`tests/run_all_mjs.js`) | **58 / 58 pass**, in the container and on the Windows PC |
| New suite `tests/test_geometry_reliability_r1_r2.mjs` | Pass (details below) |
| Backend (`tests.test_backend`) | 15 / 16 pass. `test_expo_generative_endpoint` needs Expo Design AI installed and is environmental. |
| Negative control | The new suite fails on the previous code ("schematic floor model drives the figures"). On the audit reproduction (72 m² aisle fully covered), the old code counted **2** bays and the new code counts **0**. |

**Tolerances** (explained in the test header):
- **0.05 m² per home** for area identities. The polygon engine snaps to a 1 mm grid, so each operation can shift an area by up to about perimeter × 0.0005 m.
- **0.2 %** for viewer-polygon versus model area, because SVG coordinates are rounded to 0.01 px.
- **0.05 m²** for DXF polygons (4 decimals).

No existing assertion was relaxed. One threshold was chosen so as not to break an existing test: the 320 m² oversize gate keeps the existing 70 × 27 m six-home case supported.

**The new suite proves:**
- Viewer polygons match the canonical polygons, by drawn-area ratio and per-home labels.
- Displayed areas equal the independently recomputed 300 / 100 mm rule.
- gross = walls + balcony + partitions + rooms + unallocated.
- Rooms lie inside the internal area, do not overlap each other, and the balcony is not internal.
- Homes do not overlap each other, cores or corridors.
- The plate equals homes + cores + corridor (+ lobby).
- Schedule, sheet and IFC agree with the figures.
- A building rotated 37° keeps every area and position, and its DXF and IFC contain the same areas.
- Notched and oversized plates are reported, not drawn.
- **Parking:**
  - The audit reproduction now gives 0 bays and "Parking provided" fails.
  - A blocked aisle gives 0 bays.
  - A blocked entry gives 0 bays (`recorded_blocked`).
  - An exclusion on one branch removes only those 3 bays.
  - A 1 m narrowing removes only the 3 affected bays.
  - A 6.5 m minimum aisle setting removes all bays.
  - Moving the obstruction restores all 6, and the saved stalls are untouched.
  - With no recorded entry, bays are counted through an assumed driveway and flagged Unverified.
- Save → reopen → edit → export keeps every result, and undoing the edit restores the bays.

## 3. Browser verification and export inspection

Evidence is in `output/r1_r2_verification_2026-10-28/`: screenshots, `browser_evidence.json`, `export_inspection.txt`, `design_figures.json` and `viewer_download.svg`. All runs used Chromium against a loopback server with disposable storage. Results:
- **Residential generation and switching:** 3 options; activating each updates homes, NIA and surface access (106/106, 59/59 and 498/498 reachable, entry "generated").
- **Viewer:** the typical floor, the ground floor and a second building were compared value by value with the main model (gross, internal, balcony, net). Maximum difference: **0.00 m²**, 6/6, 5/5 and 2/2 homes. Each home shows its own areas (for example 173.9 vs 187.8 m² internal).
- **Building edit:** widening the east wing by 60 m covered 264 m² of aisle.
  - Surface access went from 106/106 to **61/106**, and the check now fails.
  - Undo restored 106, and redo returned 61.
  - The Stats → Parking tab and the drawing cover show the same figures.
- **Save and reopen:** after reload, NIA, homes and bays were identical.
- **Exports** (files downloaded through the UI and parsed):
  - **IFC4:** 173 unit area sets for 173 homes (38 schematic with the full breakdown, 135 general-engine), 38 balcony spaces.
  - **XLSX:** 173 home rows; the checks sheet shows "Surface layout access: 61 of 106 … Fails".
  - **Drawings DXF:** all 68 home polygons match the model within 0.05 m²; 45 bays sit on `A-PARK-BAYS-NOT-COUNTED`.
- **Regression:** all 28 saved projects (disposable copies) open without JS errors.

## 4. Remaining defects and unverified capabilities

- **General-engine homes have no wall or balcony breakdown.** Their area is the unit polygon (IFC and XLSX say so in AreaBasis). A project that mixes both engines therefore mixes two area bases in one NIA total.
- **The general engine on very deep plates reserves the whole leftover centre as a "core"** (see `10_sheet_floor_plan.png`, the widened wing). Not fixed.
- **Room layouts are a proportional template**, not designed plans. Unallocated space (about 15–20% of internal area) is reported, not resolved. No door positions, room-size minimums or furniture checks exist.
- **The parking entry cannot yet be confirmed in the UI.** Workflow layouts therefore always carry a generated or assumed, *unverified* entry. A designer-recorded route is supported in the data (`parkingLayout.entry` with `entrySource: 'designer'`) but has no editor.
- **Parking is plan connectivity only.** No swept paths, turning radii, gradients, sight lines, road or kerb connection, or accessible-bay geometry for workflow layouts. Saved stalls are not shown in the 3D view.
- **Not verified here:** external BIM round trips (IFC opened in Revit, Navisworks or Solibri; DXF in AutoCAD), CAD georeferencing, accessibility, multi-user editing, large-model performance, and the 3 m-level DXF of the drawings in a CAD viewer (the files were parsed, not opened in CAD).
- **R3 (authentication / authorization)** is unchanged: loopback only.

## 5. Recommendation for a supervised architect pilot

The two blockers are fixed in code and covered by independent tests and browser evidence. Viewer, figures, schedules, drawings and IFC now agree to the square metre on schematic buildings, and parking capacity drops when access is blocked.

**A supervised pilot is reasonable** with these conditions:
- one or two architects;
- backed-up or disposable projects;
- local loopback use only;
- every exported quantity spot-checked against a hand measurement on at least one building per option;
- IFC and DXF opened in the office's own Revit and AutoCAD before anything leaves the team;
- parking treated as "geometrically connected, entry unverified" until a transport engineer reviews it.

The pilot should explicitly collect:
- whether the measurement rules (300 / 100 mm walls, recessed balconies) match office practice;
- how often the general engine's deep-plate cores and mixed area bases mislead;
- whether a UI for confirming the parking entry is needed before wider use.

**This is not a recommendation for production use, client issue or shared hosting.** Passing automated tests does not establish architect readiness, and the items in §4 stay open.
