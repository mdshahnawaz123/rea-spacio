# Selected-floor footprint editing

Implemented 26 October 2026 as the next Buildings increment. Independent deterministic implementation; exact Spacio interaction/algorithm parity is not claimed.

## Workflow

Select a building and open **Edit footprint on selected floors**. Choose an inclusive floor range (L0 is ground), a straight facade edge, start/end distances along that edge and depth. Positive depth extends outward; negative depth recesses inward. Changing the edge resets the default segment distances to its middle third.

The operation creates up to three editable stacked volumes: unchanged lower floors, the edited range and unchanged upper floors. It expands an existing building group, or creates a new group for multiple results. All resulting bases are fixed. Existing shared templates/types and affected saved arrays detach. One Undo restores the source and memberships.

## Geometry and reference scope

Unedited floor footprints, elevations, heights and use/appearance overrides persist. Only the selected range gains/loses footprint area. A pitched roof on an untouched upper segment remains unchanged; editing the top floor requires a flat roof. Single outlines without courtyards are supported, including a straight edge on an otherwise curved outline. Invalid/self-intersecting segment edits are rejected by the existing outline validator.

Doors on untouched floors partition/reindex through the existing floor split workflow. Explicit doors in the edited range are rejected before committing because their facade references would change. Manual core/corridor interior geometry must not be removed by the edit. Existing external entrance stubs are preserved. More than 50% footprint overlap is required at newly stacked interfaces to remain compatible with the current support/storey calculation; this is an editor constraint, not structural validation. Editing a top footprint carrying auto-supported volumes is blocked until those volumes are split/detached.

Automatic spaces, circulation, facade openings and quantities recalculate for the resulting volumes. New floor/roof junctions, terraces, cantilevers and accessible connections are not structurally or professionally validated. This implementation uses grouped volumes rather than storing different outlines within one building object. No merge-back operation is provided.

## Verification

All **47 JavaScript suites** and application syntax checks passed. The new regression covers positive/negative area and GFA deltas, mixed-use allocation, unchanged surrounding floor geometry/elevations/heights, preserved upper roof/overall height/storeys, door ownership outside the range, manual core rejection, full/top/middle ranges, IFC structural checks, drawings, JSON persistence and atomic rejection.

Browser demo 4c37ce046af2: edited floors L1–L2, edge 1, distances 5–15 m, depth +2 m. The edited footprint became 620 m²; GFA changed from 3,600 to 3,640 m², GIA to 3,401 m², total height stayed 24.7 m and total storeys stayed 6. Three volumes formed the Building floors group. Automatic homes recalculated to 21. One Undo restored the original single building and removed the group. Original saved values: GFA 3,600 m², GIA 3,364 m², NIA 2,291 m², height 24.7 m and 19 homes.

No backend changes, dependencies, local AI models or external AI calls.

## Modified files

- web/js/floor-range-footprint.js (new): pure floor-range partition, segment edit and core/support guards.
- web/js/app.js: inspector fields, edge defaults, candidate checks, group/array handling and atomic Undo.
- tests/floor-range-footprint.mjs (new): geometry, quantities, references, persistence and export coverage.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: status and limits.

## Remaining Buildings work

Roof-space generation; canvas handles/preview for selected-floor edits; courtyard/multiple-outline edits; remapping explicit doors through changed facade segments; reshaping pitched roofs; merge-back/linking of edited bands; richer nested/group export semantics; and independent structural/BIM/accessibility validation. Full Spacio parity remains incomplete.
