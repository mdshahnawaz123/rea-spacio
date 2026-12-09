# Accessible-bay geometry and EV allocation — 26 October 2026

## Implemented

Parking → Accessible and EV bays sets target counts separately for each generated surface area and typical basement level. Defaults are zero to preserve existing layouts. Dimensions (default widened bay 3.6 m and side aisle 1.2 m, with the regular bay depth) are editable concept assumptions, not adopted Dubai requirements.

The allocator combines contiguous regular slots in each packing row, then replaces them with a genuinely widened bay and a separate side access aisle. It never overlaps neighbouring bays, driving aisles, blocked footprints or connector reservations. Unused slivers remain unassigned. Bay capacity decreases accordingly, updating provided parking, basement demand, ramp-served quantities and paved-area cost. Side aisles count as paving but are not treated as vehicle driving aisles.

EV designation uses remaining regular bays; it does not double-label accessible bays. Blue AC bays, pale blue side aisles and green EV bays appear in model/parking plans. The Bay schedule CSV contains each bay's category, area and centre coordinates. Target shortfalls are explicit in the panel and Checks. The Optimized layout compares unmet allocation targets before total bay capacity.

## Verification

All **37 JavaScript suites** and source syntax checks passed. After adding a drawing-scope note, the affected allocation suite passed again.

New tests cover real widened area, side aisle area, capacity loss, no bay/aisle overlaps, footprint containment, contiguous-slot requirements, EV separation, impossible targets, input validation, rotated geometry, totals, checks, drawings, CSV and persistence.

Browser demo 4c37ce046af2:
- Two accessible bays and four EV bays meet their targets; total surface capacity changes 60 → 58.
- Requesting 100 accessible bays yields 30/100 accessible and 0/4 EV, with explicit unmet-target status. Undo restores 2/2 and 4/4.
- Settings persist after reload; basement preview also reports 2 accessible and 4 EV bays.
- A-102 contains two AC and four EV bay labels.
- Downloaded CSV verified: 58 rows, comprising 2 accessible, 4 EV and 52 regular bays. [Bay schedule](parking-allocation-demo.csv).

[Settings/model](parking-allocation-status.png), [plan](parking-allocation-plan.png). Failed target tests were undone. Only the existing demo parking settings were changed; original user projects and Spacio were untouched.

## Modified files

- New `web/js/parking-allocation.js`: settings, contiguous-slot allocation and CSV.
- `web/js/parking.js`: packing-frame allocation, metadata, net capacity and allocation-aware candidate ranking.
- `web/js/model.js`: backward-compatible defaults.
- `web/js/feasibility.js`: side-aisle paving area.
- `web/js/checks.js`: target shortfalls for surface and typical basement layouts.
- `web/js/app.js`: inputs, status, validation, CSV download and existing Undo/save integration.
- `web/js/scene.js`: category colours and side aisle surfaces.
- `web/js/drawings.js`: categories, side aisles and concept-scope note.
- New `tests/parking-allocation.mjs`.
- This report, README/ledger links, two screenshots, CSV evidence and demo settings.

## Remaining limits

These are geometric bay provisions and charging designations, not accessibility/charging approval. Allocation uses available contiguous packing rows, without a validated pedestrian path to building entrances/cores, proximity ranking, gradients, kerbs, refuge or access signage. Side aisles are individually reserved on one side, not shared or connected automatically to a walkway network.

No charger/equipment footprint, electrical load, cable reach or fire provisions. No combined accessible-EV category, compact/van-sized variants, or per-object/manual bay placement. Above-ground parking floors continue to use their separate existing floor generator. Targets are per layout/typical level rather than a project-wide legal ratio. Markings are not separate semantic IFC parking products. Applicable standards and site-specific approval remain to be verified independently.
