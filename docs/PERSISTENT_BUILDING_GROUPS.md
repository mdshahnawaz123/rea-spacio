# Persistent building groups

Implemented 26 October 2026 as the next Buildings increment. This is an independent deterministic grouping workflow, not a claim of complete Spacio group/array parity.

## Workflow

Select a building and open **Building group** in its inspector. Name the group, check its member buildings, then Create group. Existing groups expose Update group, Remove group and numeric X/Y movement plus rotation. Groups contain 2–100 distinct buildings in one design; a building belongs to at most one group, with no nested groups.

Dragging any member moves the group together. Toolbar rotation and mirror commands use the combined footprint centroid for grouped buildings. Numeric transformation rotates about that centroid, then translates. Existing supported auto-based volumes move with the operation. If support reaches a member of another group, that whole group is included once; a visited set prevents duplicate transforms.

Floor counts, footprint controls and parameter edits remain individual. Duplicate duplicates only the selected building and leaves the copy ungrouped. Delete removes only the selected building and prunes membership; groups with fewer than two members dissolve. Remove group keeps every building. Operations use normal Undo.

Both split tools replace the source's membership with the two new volume IDs. Saved-array regeneration prunes references to removed members. Groups and arrays remain separate: regenerating an array can reposition grouped members. Duplicating a design currently produces independent buildings rather than remapping its groups.

## Verification

All **46 JavaScript suites** and application syntax checks passed. New group coverage checks membership/conflicts, saved JSON/model upgrade, exact rigid geometry/core coordinates, floor override retention, GFA preservation, split/delete cleanup, support/group closure, invalid inputs and scene movement that resets to the original geometry on every drag sample.

Browser demo 4c37ce046af2: duplicated the building and created Test campus with two members. A +5 m X / +3 m Y group translation changed the selected member's X centroid from 67.2474487 to 72.2474487 m; the other member moved from 55 to 60 m. Total GFA remained 7,200 m². Removing the group retained both buildings. Undo restored the group and original positions, then removed the temporary grouping and duplicate. The original single-building demo was saved at 3,600 m² GFA, 3,364 m² GIA, 2,291 m² NIA, 24.7 m height and 19 homes.

No backend changes, new dependencies, local AI or external AI calls.

## Modified files

- web/js/building-groups.js (new): membership, cleanup, support closure, centroid and pure numeric transformations.
- web/js/app.js: group inspector, creation/update/removal, scoped numeric transforms, toolbar rotation/mirror integration, deletion/split/array cleanup.
- web/js/scene.js: group-aware movement callback for drag operations.
- tests/building-groups.mjs (new): persistence, geometry and interaction regression coverage.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: status and limits.

## Limits and remaining Buildings work

No nested groups, group-wide parameter inheritance, group duplicate/delete commands, whole-group highlight, IFC group export or group remapping when duplicating designs. Grouping does not merge geometry or validate structure/access; normal site/support checks still apply. Array-pattern mirroring remains separate from mirroring these manual groups.

Remaining Buildings work includes partial-storey face edits, roof-space generation, interactive/curved/pitched footprint cuts, merge operations and richer array patterns. Full Spacio parity remains incomplete.
