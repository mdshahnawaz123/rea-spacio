# Linked building templates

Complete building templates now support optional links. In the selected building's Repeat building section, choose Link this building to the new template before saving. Alternatively enable Link this placement to the template in Building before placing a saved template.

Edit a linked building, then choose Publish to linked buildings. This explicitly replaces the saved template and updates all linked buildings in every alternative. Geometry, roof/details, floor overrides, doors, entry binding and manual core/corridor layouts are copied in local coordinates. Each instance retains its position, rotation, name, base setting and identity. Move and Rotate update the instance placement, including repeated drag events and arrays. Make independent removes the link. Assigning a parameter-only type removes the complete-template link so the two systems do not conflict.

Publishing is deliberate, not automatic while editing. Undo restores all affected alternatives and the saved template; Redo reapplies them. Existing independent templates and parameter types retain their previous behavior.

## Verification

All 26 JavaScript suites and frontend/simulation syntax checks passed. The new linked-template suite covers cross-alternative publishing, rotated/translated instances, core coordinates, floor overrides, independent copies, identity/base preservation and atomic rejection when a placement is missing. Backend code was unchanged; its five tests passed in the preceding batch.

Browser verification: placed a linked copy, duplicated it and changed only the duplicate from six to seven floors. Before Publish, total GFA was 11,400 m² (including the original independent building). Publishing updated two linked buildings and increased total to 12,000 m². Undo restored 11,400 m². All test placements and edits were then undone, restoring the demo's original 3,600 m². [Screenshot](linked-templates-demo.png).

## Modified files

- `web/js/building-template.js`: optional links, normalisation and atomic publication.
- `web/js/curves.js`: placement transforms follow building Move/Rotate.
- `web/js/scene.js`: repeated movement resets the original template placement before each transform.
- `web/js/app.js`: link/publish/detach controls, cross-alternative Undo snapshots and parameter-type conflict prevention.
- `tests/linked-templates.mjs`: regression coverage.
- This document, continuation report and README links; `docs/linked-templates-demo.png` records browser evidence.

## Limits and next outstanding work

Links update only when Publish is pressed. There are no per-instance geometry overrides or conflict/merge dialog: publication intentionally replaces linked geometry and floor/core/door settings. Array membership is still fixed, not associative. Detailed stairs/lifts, roof-space layouts, semantic roof-light IFC objects, advanced vehicle routing and independent compliance/BIM validation remain pending. No new Spacio capture or complete feature parity is claimed.
