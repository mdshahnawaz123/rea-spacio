# Vehicle-aware ramp connector design — 26 October 2026

## Implemented

Parking → Basement ramp now offers **Design connector for the vehicle settings**. It is off by default for backward compatibility. Applying it enables the existing vehicle-clearance diagnostic and uses the configured body dimensions, margin and body-centre turning radius during connector generation.

The bounded search tests nearby aisle targets and straight, one-bend and two-bend candidates. Departures must align forward with the ramp. Candidates that cannot accommodate the requested tangent-arc radius or whose sampled vehicle footprint leaves available plan space are rejected. A fitting route reserves both its full drive strip and the sampled body envelope before bays are counted. If no tested candidate fits, basement capacity is zero with an explicit reason. Vehicle width plus margins must also fit the ramp itself.

This extends the earlier full-width connector, not a new steering-dynamics model. The same geometric assumptions and sampling limits from the vehicle screening workflow apply.

## Verification

All **35 JavaScript suites** and frontend/simulation syntax checks passed. New tests cover forward departure, feasible radius/body-envelope routing, a passing independent diagnostic of the generated plan, impossible-route rejection, oversized vehicle rejection, deterministic results, reserved bay exclusion and opt-in preservation.

Browser demo 4c37ce046af2:
- Previous connector: radius could not fit its available straight lengths.
- Vehicle-aware connector: default 4.8 × 1.9 m vehicle, 0.25 m margin and 5 m body-centre radius passes the sampled envelope check and retains 72 basement bays.
- Undo returns the earlier failure; Redo restores the passing result.
- Enabled setting and passing result persist after reload.
- A 4 m wide vehicle plus 2 m margin each side is wider than the 7 m ramp and is rejected. That test edit was undone.
- A-104 reports both the surface entry and redesigned ramp connector as fitting the sampled check.

[Status](vehicle-aware-ramp-status.png), [A-104](vehicle-aware-ramp-drawing.png). Only the existing demo parking option was saved; original user-project geometry and Spacio were not changed.

## Modified files

- `web/js/ramp-connection.js`: optional vehicle-aware candidate generation, forward heading, sampled containment and reserved envelope.
- `web/js/parking.js`: ramp direction, vehicle width guard, planner invocation, failure reasons and derived metadata.
- `web/js/model.js`: opt-in ramp_vehicle_route default.
- `web/js/app.js`: connector-design control and saving through the existing ramp workflow.
- New `tests/vehicle-ramp-design.mjs`.
- This report, current workflow ledger, screening-report follow-up, README link, two screenshots and demo option state.

## Limits

A rigid body follows a tangent/circular centre path; wheelbase, steering dynamics, tyres and articulation are not modelled. Finite samples can miss collisions between poses. The search tests a bounded candidate set and can miss a more complex feasible route. Some routes may require a different ramp position or layout; there is no guarantee of an optimum bay count.

No automatic public-road connection, grade transition, ramp headroom, bay entry/exit manoeuvre or approval validation. Passing the generated connector does not validate every aisle or parking manoeuvre. Outside-boundary approaches and professional swept-path validation remain separate. Exact Spacio algorithm parity is not claimed.
