# Spacio built-in Building generator — direct inspection

24 October 2026. Inspected the actual bottom-toolbar Building command and the existing residential building's shared-type editor in the authenticated app. No geometry was drawn and no numerical property was edited. Tool selection/type-editor navigation changed the workspace and the displayed usage counter advanced; internal billing behavior was not investigated.

The native feature is a procedural building system, not just footprint extrusion. The local Building panel added previously is an initial massing tool and does not match this generator yet.

| Part | Verified controls |
|---|---|
| Footprint creation | Rectangle, polygon and a width-based path/strip mode. The strip mode exposes width (12 m displayed), side alignment, side toggle, elevation lock and drawing-plane snapping instructions. |
| Building | Generated sub-spaces per storey, roof-space generation, sequenced ground/upper storey heights (4 m then 3 m displayed), per-storey facade styles, facade thickness, color sequence, cornice storey selection and depth. |
| Roof | Roof type, direction flip, pitch angle, offset and roof color/inheritance. |
| Story | Slab thickness (0.20 m displayed). |
| Space | Category and tags/name. The help states specially marked categories affect automatic floor-plan generation. |
| Aperture | Enable windows; roof/dormer type; dormer cheek/top thickness; sill, window width/height; opacity, depth and frame color. |
| Balcony | Enable balconies, width, depth, slab thickness, railing spacing and color/inheritance. |
| Wall | Interior wall width. |
| Core | Enable cores, width/depth dimensions, access type, ground access side, direction, spacing, access to parking and access to flat roof. |
| Reuse | Building instances reference reusable types. Make unique is available. Type editor explicitly warns that changes affect every array placing that type. |

Observed sample values are settings in this user's current model, not regulatory defaults or numerical recommendations. No algorithm source was accessible; generation quality, editing propagation and export fidelity were not independently tested.

## Correct next implementation scope

Treat the built-in Building feature as the target, rather than declaring the existing massing UI equivalent. Build an incremental deterministic pipeline:

1. A building definition with ground/typical storey heights, facade/slab/internal-wall thicknesses and explicit storey geometry.
2. Generated floor plates, cores/circulation and categorized spaces with area reconciliation.
3. Parametric facade windows, balconies, roof and cornice geometry tied to each floor and facade edge.
4. Shared building types and placed instances, with explicit edit-type / edit-instance / make-unique behavior.
5. Width-based path drawing and alignment, plus existing rectangle/polygon modes.
6. Consistent 2D plans, 3D display, quantities and exports from those same deterministic definitions.

The first local implementation already supplies rectangle/polygon placement, use/storeys/typical height, direct geometry editing and live metrics. It still lacks the facade/roof/core parameter system and shared-type semantics above. No further app code was changed during this reference check.

Screenshot: [native type editor](spacio-native-building.png).
