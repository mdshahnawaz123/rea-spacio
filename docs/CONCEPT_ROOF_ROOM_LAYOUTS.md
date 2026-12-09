# Concept roof-room layouts

Implemented 26 October 2026 as the next Buildings increment. Independent deterministic concept generation, not a claim of complete Spacio parity or habitable-roof approval.

## Workflow

Enable **Generate candidate roof space**, then **Generate concept roof rooms** in Building generator. In **Roof room layout**, adjust target net room area (default 25 m²), corridor width (1.5 m) and nominal partition thickness (0.15 m). These are editable concept settings, not authority requirements.

The existing A-191 candidate sheet now shows labelled room outlines, circulation, partitions and 0.9 m door gaps. The room status reports net room area, circulation, partitions and unallocated candidate ground. **Roof-room CSV** exports individual room areas, floor elevation, declared headroom and an explicit concept/unverified-use status. Mesh exports include low partition guides under the roof. IFC carries a REA_ConceptRoofRooms property set; it does not claim semantic rooms/doors or a new approved storey.

## Geometry

A central corridor follows the roof frame. Two possible rows of rectangular cells fill the remaining depth. Whole cells that intersect cores or leave the headroom region are excluded. Accepted cells have at least 2.4 m net width/depth and 9 m² net area; the generator requires at least 2 m declared headroom. These are generator fit assumptions. Up to 100 cells per row are tested, and target area is approximate rather than an optimization guarantee.

Shared room partitions use half the nominal wall allowance on each adjacent cell; corridor/end partitions reserve the full allowance. Door portals remove partition strips and are included in circulation area. Net rooms, circulation, partitions and unallocated regions are disjoint and reconcile to candidate area. Room frontage can meet a corridor fragment or projected core reservation; no continuous verified stair/egress route is inferred from that contact.

Ordinary GFA/GIA/NIA, homes, parking and feasibility remain unchanged. Roof rooms are generic concept rooms, not apartments or habitable-use certification. The existing roof access/use check remains pending.

## Verification

All **49 JavaScript suites** and application syntax checks passed. The focused roof-room suite and drawing syntax check passed again after a drawing-order improvement and CSV formula-safety coverage. Tests cover deterministic fit, core/headroom containment, door width, disjoint partitions/circulation/net rooms, exact area reconciliation, rotation, unchanged ordinary quantities/feasibility, drawings/CSV/IFC, persistence and insufficient/invalid settings.

Browser demo 4c37ce046af2 generated four roof rooms: 103.5 m² net, 29.3 m² circulation, 12.7 m² partitions and 51.7 m² unallocated. A-191 labelled R1–R4, approximately 25.9 m² each, and showed the unverified-access annotation. The actual downloaded CSV contains four rooms totaling 103.48 m² after per-row rounding, each at floor +20.150 m with declared headroom 2.10 m. Existing GFA 3,600 m², GIA 3,364 m², NIA 2,291 m² and 19 homes stayed unchanged. Undo restored the original disabled state and saved the demo.

## Modified files

- web/js/roof-room-layout.js (new): bounded room packing, partitions, portals, circulation and area reconciliation.
- web/js/roof-space.js: optional room layout and safe per-room CSV.
- web/js/parametric.js: room-layout defaults and editable fields.
- web/js/app.js: enable control, room status and CSV action.
- web/js/drawings.js: room labels, partitions, circulation and door markers on A-191.
- web/js/building-view.js: concept partition guides in model/mesh exports.
- web/js/checks.js: geometric room-fit status, separate from pending access/use review.
- web/js/exports.js: concept room quantity metadata on IFC roof.
- tests/roof-room-layout.mjs (new): geometry, quantity, export and persistence regressions.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: status and limits.

No backend changes, dependencies, local AI models or external AI calls.

## Remaining work

Detailed roof-level stairs/lifts, continuous route verification, room uses/service layouts, daylight/ventilation/fire/accessibility review, semantic IfcSpace/door export, room editing/selection and approved area treatment remain pending. No baths, kitchens or apartment mixes are generated. Layouts are derived afresh, without persistent per-room overrides. Irregular/courtyard roofs, dormant gains from dormers, arbitrary corridors and a dedicated 3D roof cutaway remain outside this increment.
