# Dimensioned first-basement ramp — 26 October 2026

## Reference check

Read-only inspection of the supplied Spacio sketch confirmed a ParkingRamp property named Inclination, displayed as 1:7 with ratio/percentage presentation controls. [Observed reference](spacio-ramp-inclination.png). No Spacio geometry or numerical property was changed in this inspection.

## Implemented

Parking → Basement ramp now optionally replaces the legacy fixed 7 × 32 m reservation with a ramp calculated from editable width, inclination 1:n, first-basement drop and level landing length at each end. Horizontal sloping run = drop × n; total plan length = run + two landings; slope percentage = 100/n. These are geometric calculations, not adopted authority limits.

The ramp uses the existing road-side automatic placement in the layout frame. Dimensioned mode requires the full reservation to fit inside the inset parking boundary and clear expanded ground cores. Invalid placement contributes zero basement bays and produces a failed Basement ramp fit check, rather than presenting a clipped ramp as adequate. Legacy mode preserves previous geometry and counts. Surface parking does not receive a ramp.

A-103 presents the first-basement longitudinal section and dimensions through the existing SVG/DXF/print workflow. This is a concept profile; no 3D ramp solid or IFC ramp object was added.

## Verification

All 32 JavaScript suites and frontend/simulation syntax checks passed. After enlarging ramp-section labels for readability, the affected ramp suite passed again. Backend code is unchanged.

New tests cover run/drop/grade/landings, full reservation area, bay exclusion, boundary and core failure, missing road edge, surface isolation, A-103 generation, checks, persistence and legacy behavior.

Browser: 3.4 m drop at 1:7 gives 23.8 m run, 29.8 m total with 3 m landings, and 14.29% slope. It fits the demo. Changing to 1:20 fails the full-fit check. Undo restores the 1:7 profile and saving persists after reload. A-103 displays the section and limitations. [Settings](parking-ramp-settings.png), [section](parking-ramp-section.png).

Only demo parking settings in project 4c37ce046af2 were changed. Original user-project geometry was untouched.

## Modified files

- New `web/js/parking-ramp.js`: deterministic ramp dimensions and section profile.
- `web/js/parking.js`: optional dimensioned ramp reservation, fit/core checks and invalid capacity handling.
- `web/js/model.js`: backward-compatible ramp defaults.
- `web/js/checks.js`: ramp fit result.
- `web/js/app.js`: ramp controls, input validation, save/Undo integration and status.
- `web/js/drawings.js`: readable A-103 section.
- New `tests/parking-ramp.mjs`.
- This report, current workflow backlog, README/audit links, three screenshots and demo JSON parking settings.

## Limits

One straight ramp to the first basement only. Placement follows the layout frame's existing road-side heuristic and is not a designed public-road connection. Landings are flat; vertical grade transitions, vehicle underside clearance, headroom, swept paths, curved ramps, multi-basement ramps, structural thickness, drainage and approval checks remain pending. Ramp fit does not prove that its lower end connects to the entrance-routed aisle network. Inclination and dimensions are user-defined concept assumptions. Full Spacio behavior parity and professional compliance are not claimed.

## Follow-up

[Ramp-to-aisle connections](RAMP_AISLE_CONNECTIONS.md) now add a separate connection/capacity check. The earlier statement that lower-end connections are entirely pending is superseded; vehicle clearance and grade-transition validation remain pending.
