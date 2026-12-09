# Building footprint-line split

Implemented 26 October 2026 as the next Buildings increment. Independent deterministic implementation; exact Spacio interaction or algorithm parity is not claimed.

## Workflow

Select a building, open **Split footprint** in the inspector, and enter two site-coordinate points defining a straight line. The line extends through the whole footprint and all floors. Click **Split footprint into two volumes**. Side A lies to the left of the directed line; side B lies to its right. The default line passes through the footprint centroid along site Y. One Undo restores the source and affected saved-array definitions.

The operation accepts flat-roof polygonal buildings, including L/U shapes, courtyard holes and straight-segment path buildings. Each resulting connected footprint component must have at least 4 m² and detailed parts must retain usable interior area. Coincident/no-cut lines, invalid points, slivers, pitched roofs and curved facade controls are rejected before any project mutation.

## Preserved and regenerated data

- Footprint union, gross floor areas and use-specific GFA reconcile; resulting parts have no positive-area overlap.
- Floor count, heights, use/appearance overrides and current base elevation persist in both volumes. Bases become fixed to avoid unintended restacking.
- Explicit doors retain IDs, floor and world station, with remapped facade indices/distances. The entry reference stays with the owning volume. A cut crossing an opening or corner clearance is rejected.
- Manual cores and corridors retain their coordinates and floor ranges in the owning volume. Their original interior portions must fit one resulting interior, clear of new facade walls. Existing exterior entrance stubs are preserved. Crossing objects are rejected rather than dropped or split silently.
- Presets, path/curve control definitions and template/type links detach. Saved arrays involving the source detach, retaining their other buildings. Parts remain independently editable as custom footprints.
- The editor rejects a source carrying supported auto-based volumes above it; split/detach those first so they cannot drop when support geometry changes.

New boundary walls reduce detailed GIA and may change NIA, homes, parking demand and feasibility. Procedural facades, cores, circulation and spaces regenerate for each independent volume. The new interface is not a validated party-wall/fire-compartment design, and facade openings generated there require review.

## Verification

All **45 JavaScript suites** and application syntax checks passed. New coverage includes rectangular, diagonal, rotated, L/U, courtyard and path cuts; footprint/GFA/use reconciliation; changed GIA; floor overrides; door/entry references; core/route ownership; structural IFC checks; drawings; persistence; and rejection of invalid/crossing/unsupported cases.

Browser demo project 4c37ce046af2: the pitched-roof cut was rejected with an explicit flat-roof message. After choosing Flat, the 600 m² footprint split into two 300 m² volumes. Total GFA stayed 3,600 m²; GIA became 3,272 m². NIA recalculated to 1,228 m² and homes to 12. One Undo restored the original footprint and 3,364 m² GIA; another restored the gable roof. The original single six-storey demo was saved again at 3,600 m² GFA, 2,291 m² NIA, 24.7 m height and 19 homes.

No backend changes, dependencies, local AI models or external AI calls.

## Modified files

- web/js/building-plan-split.js (new): pure half-plane cut, geometry validation and reference ownership/remapping.
- web/js/app.js: numeric cut controls, supported-volume guard, candidate validation, array detachment and atomic Undo.
- tests/building-plan-split.mjs (new): geometry, quantities, references, persistence and export regressions.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: status and limitations.

## Remaining Buildings work

Interactive canvas cut-line placement/preview; cuts through curved facades, pitched roof envelopes or manual circulation; merge operations; persistent group transforms; partial-storey face subdivision/extrusion; and roof-space generation. This is a full-height straight footprint cut, not a selected-floor or structural separation tool. Independent BIM round-trip and access/compliance validation remain pending.
