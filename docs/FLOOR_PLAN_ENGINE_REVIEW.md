# REA Spacio - Floor Plan Engine Review and Corrections: Stair Cores, Dead Ends, Home Outlines, Rooms (2026-11-15)

App: `C:\3EH\rea_spacio`. Backup before the change: `output/_claude_backups/rea_spacio_pre_engine_cores_2026-11-15.tar.gz`.
The owner judged the generated floor plan "not the best" and asked for the engine to be checked against architectural design, corrected, and the cycle repeated until fixed. This records what was found, what was changed, and what is still open.

## Review cycle 1: which plan is offered first
Finding: for "about 12 apartments per floor" the first plan was the nearest count (13) regardless of waste: 68.6% efficiency, corridor 15% of the floor.
Fix (`floor-plan-prompt.js`): the count is a target; the best-scoring plan within a quarter of it is first. Identical plans are shown once.

## Review cycle 2: escape (the layout engine, `layout.js`)
Finding: a 72 m slab got one central core with both stairs together. Each corridor arm was a dead end of about 33 m, and the stairs were not apart. Neither was checked.
Design rules applied (figures collected earlier; see the DBC and IBC rule-set doc):
- Dead-end corridor: 15 m (UAE fire code Table 3.16, sprinklered apartments, read in an unofficial copy: verify) / 50 ft = 15.2 m (IBC 1020.4).
- Exits at least a third of the floor diagonal apart when sprinklered (IBC 1007.1.1; UAE fire code Table 3.15.a).
Changes:
- When a building needs two stairs, cores are placed towards the two ends of the corridor, set in by most of the dead-end allowance; further cores are added until every corridor arm is within the dead-end limit and every home within travel distance. A corridor short enough for one central core keeps one. Low buildings that need one stair are unchanged.
- With several cores each holds one stair standing across the home depth, so two cores do not take more floor than one did.
- Core positions are worked out in the building's own axes, so a turned or moved building gets the same cores.
- New rule "Max. dead-end corridor" (`max_dead_end`) in every rule set; DBC set 15 m, IBC set 15.2 m, concept sets 15 m. Editable.
- Two new design checks under Fire & escape: "Dead-end corridor" and "Distance between stairs".
- Plan ranking (best-fit test and prompt plans) now puts plans with an over-long dead end below those without.

## Review cycle 3: home outlines
Finding: one home in each row was 71 m wide. The raster used to tile homes leaves a thin strip along the facade and corridor; the whole strip was joined to a single home.
Fix: each home takes only the part of such strips that lies beside it. The same is done for thin leftover pieces in the two later merge steps.

## Review cycle 4: rooms (`apartment-rooms.js`)
Findings and fixes:
- End homes have outside walls on several sides but were always set out facing one way, so a 2-bed end home fitted one bedroom. Now every orientation whose entry hall touches the corridor is tried, and living rooms and bedrooms are only put on real outside walls (neighbouring homes are taken into account).
- L-shaped corner homes got no rooms. Now the largest rectangle is set out as the main part and the other leg becomes a bedroom if it has a part at least 3 m wide of at least 10.5 m², otherwise a store.
- Truly irregular homes (for example a triangular home at an inside corner) are still flagged and get no rooms.

## Measured result on the test buildings (8 storeys, typical floor)
72 × 21 m slab, prompt "mostly 2-bed with some 1-bed, about 12 apartments per floor":

| | Before | After |
|---|---|---|
| Plan offered first | 13 homes, 6.5 m deep | 15 homes, 9.15 m deep |
| Cores | 1 | 2 |
| Longest dead end | about 25 to 33 m | 10 m |
| Stairs apart / needed | together | 28 m / 25 m |
| Travel distance | 32 m | 20 m |
| Widest home | 71 m | under 24 m |
| Homes meeting DBC room sizes | 10 of 13 | 14 of 15 |

Other shapes with the project default mix: 110 × 20 m slab 2 cores, dead end 12.8 m, 21 of 23 homes meet room sizes; 40 × 20 m slab 1 core, 7 of 7; L-block 3 cores, dead end 12.9 m, 19 of 26; U-block 4 cores, dead end 12.9 m, 26 of 37; the slab rotated 20°: 15 of 16.

## Effect on existing designs
The layout engine is shared. Buildings above 3 storeys with long corridors now get more cores, so homes per floor, efficiency, parking demand and check results can change on existing designs when they are next opened. Low buildings and compact towers are placed as before, but all buildings get the two new checks and the corrected home outlines.

## Still open (found in this review, not fixed)
- Point towers: both stairs are in one compact central core, so "Distance between stairs" fails (for example 6 m against 14 m needed on a 30 × 30 m tower). The check now reports it; the engine does not yet stretch or split a tower core.
- A minority of homes still miss a room size (a bedroom cut by a notch in the outline) or are too irregular for rooms. They are outlined in red.
- The number of homes can differ by one when the same building is rotated (in the home tiling, not the cores).
- Escape distances are straight lines; common path of travel is not checked.
- Rooms have no doors, wall thickness or windows. Rooms are shown in Atelier plan drawings, not yet in the 3D floor view.
- Four debug scripts are in `C:\3EH\rea_spacio\_to_delete\` and can be deleted.

## Tests (2026-11-15)
- `node tests/run_all_mjs.js`: 85 of 85 suites pass. New: `escape-cores.mjs` (38 checks). Extended: `apartment-rooms.mjs` (91), `floor-plan-prompt.mjs` (62), `code-rules.mjs` (64).
- All 14 browser checks pass (Atelier, floor plans, towers and plan fit, requirements, showcase, face tools, shape tools, landscape, what-if, confidential).
- Test expectations changed in this work, each because the rule it encoded was the defect or the behaviour was deliberately changed: nearest-count choice of plan; depth shown in the plan title; irregular homes now getting L-shape rooms; the list of fire-code values marked "verify" (one added).
