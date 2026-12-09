# Multiple surface parking areas

Implemented 26 October 2026 as the next increment in the recorded Spacio-inspired workflow. No fresh Spacio edits or private algorithm extraction were performed for this increment.

## Behavior

Add, name, select, disable and remove up to 20 additional surface parking areas. Each has its own saved boundary and entrance. Earlier enabled areas reserve their ground first; overlaps are excluded from later areas and reported in Checks. Empty new areas produce no parking; the legacy main area retains its whole-plot fallback. Existing single-area projects remain supported.

Totals, paving quantities, vehicle screens, model rendering and A-102 drawings combine the enabled layouts. Export a selected area or all surface areas; combined CSV includes a safely escaped area name for every bay. Normal parking Undo restores edits.

## Verification

All 38 JavaScript suites and source syntax checks passed. After tightening CSV formula protection, parking allocation and multiple-area suites passed again, including leading-whitespace formula names. New regression coverage verifies independent entrances, overlap exclusion, disabling, aggregate quantities, drawing labels, persistence and duplicate identifiers.

Browser verification on demo project 4c37ce046af2: main area 58 bays, East parking 46 bays, aggregate 104. Both entrances connect to their counted bays; changing the second area preserves the first entry. A deliberate 975 m² overlap was reported and excluded; Undo restored the independent boundary. Disabling East parking reduced the aggregate to 58; re-enabling and reloading restored 104. A-102 labels both entrances. The downloaded CSV contains 104 records: 58 main, 46 East; 92 regular, 8 EV and 4 accessible.

## Modified files

- web/js/parking-lots.js — independent layout generation, priority clipping and aggregation (new).
- web/js/model.js — persistent area defaults.
- web/js/metrics.js — combined quantities and per-area layouts.
- web/js/parking-allocation.js — named-area CSV and formula protection.
- web/js/drawings.js — all entrance annotations.
- web/js/scene.js — all entrance geometry.
- web/js/checks.js — per-area entry and overlap diagnostics.
- web/js/app.js — area controls, scoped edits and aggregate export.
- tests/parking-lots.mjs — regression coverage (new).
- README.md, docs/CURRENT_WORKFLOW_GAPS.md, this report — status and limitations.

## Limits

Bay dimensions, style, vehicle settings and accessible/EV targets are shared; allocation targets apply per enabled area. One basement area remains. Overlap ordering follows creation order, with the main area first; disable or bound the main area before adding areas inside its whole-plot fallback. Independent exits, validated pedestrian accessibility, charger infrastructure, engineering swept paths and measured overhead clearance remain pending. This does not certify Spacio parity or Dubai approval. No dependencies or local AI models were installed; backend unchanged.
