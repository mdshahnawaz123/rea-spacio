# Vehicle clearance screening — 26 October 2026

## Implemented

Parking → Vehicle clearance enables diagnostic checks for the surface entry route and basement ramp connector. Vehicle body length/width, clearance margin on every side and body-centre turning radius are editable. Defaults (4.8 × 1.9 m, 0.25 m margin and 5 m radius) are concept assumptions, not code limits or manufacturer data. Checks are off in existing projects until enabled.

The route uses tangent circular fillets at bends. If the requested radius cannot fit between neighbouring corners, the route fails before a body sweep is claimed. Straight segments and arcs are sampled at spacing no greater than 0.5 m and 5 degrees. Each buffered, oriented rigid-body footprint is compared with the generated driving area. Only the portion inside the modelled inset parking region is checked: outside-boundary approach space is explicitly untested. The ramp body can be used as driving space in plan, but its grades are not simulated.

An erosion screen by half the body width plus margin flags a disappearing or disconnected centre-clearance region as a possible aisle pinch. This is a conservative topology screen, not measured minimum clearance for every route.

Vehicle-envelope and pinch checks appear in Checks and in the Parking panel. They do not change reported bay capacity. A-104 shows body envelopes, sampled failures and rejection reasons for both parking modes.

## Related bug fixed

Parking reserved areas previously called a two-argument polygon-union helper with three inputs, silently omitting an entrance reservation when combining cross aisles, planting and entry routes. Changed this to unionAll and added an entry-crossing-bay regression. Bays can no longer occupy that omitted reservation.

## Verification

All 34 JavaScript suites and frontend/simulation syntax checks passed. After adding readable A-104 notes, the affected vehicle suite passed again; final right-turn and adjacent-corner fixtures also passed. Backend code is unchanged.

New tests cover tangent arcs, both turn directions, insufficient adjacent straight length, reversing turns, body collisions, width pinch detection, invalid/disconnected route guards, rotated layouts, opt-in behavior, checks and A-104 generation. The existing entry suite now checks bay exclusion across a route that is not coincident with a spine.

Browser demo 4c37ce046af2:
- Default surface entry passes the sampled body-envelope check.
- The generated ramp connector fails because the 5 m body-centre radius does not fit its available straight lengths. This is a real limitation found in the demo, despite its plan connectivity and 72-bay capacity.
- Test width 4 m with 1.5 m margin produces 51 overlapping poses and a possible aisle pinch. Undo restores the defaults.
- Settings and diagnostics persist after reload; A-104 includes the pass and ramp failure reasons.

[Status](vehicle-clearance-status.png), [A-104](vehicle-clearance-drawing.png). Only demo diagnostic settings were saved; oversized test settings were undone. No original user project or Spacio changes were made.

## Modified files

- New `web/js/vehicle-clearance.js`: settings, tangent-arc/body sampling and pinch screen.
- `web/js/model.js`: backward-compatible opt-in defaults.
- `web/js/metrics.js`: reports for both parking modes.
- `web/js/checks.js`: envelope and pinch results.
- `web/js/app.js`: vehicle settings, validation, status and persistence through existing parking Undo/save.
- `web/js/drawings.js`: A-104 diagnostics.
- `web/js/parking.js`: entrance reservation union bug fix.
- New `tests/vehicle-clearance.mjs`; extended `tests/parking-entry.mjs`.
- This report, workflow ledger and README links, two screenshots and demo diagnostic settings.

## Remaining limitations

No wheelbase, axle/reference-point model, tyre steering limits, articulation, reversing manoeuvres, bay entry/exit simulation or independently validated engineering swept-path solver. Finite samples can miss collisions between poses. The provided radius is for the centre of the rigid body, not an outside-wheel or kerb turning circle. Narrow branches can cause conservative pinch warnings. Path endpoints, outside-boundary approach and public roads require independent checks.

No automatic rerouting or bay-count reduction follows a failed diagnostic. In particular the demo's ramp connector needs redesign for the default radius. Grade transitions, headroom, accessible/EV allocation and approval remain pending. Full Spacio parity and vehicle-access certification are not claimed.

## Follow-up

[Vehicle-aware ramp design](VEHICLE_AWARE_RAMP_DESIGN.md) now provides opt-in automatic connector redesign. It resolves the recorded demo radius failure under the same sampled assumptions. Engineering steering validation and the other limitations above remain pending.
