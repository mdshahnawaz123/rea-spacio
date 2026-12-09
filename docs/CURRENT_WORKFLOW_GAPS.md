# Current Spacio → REA workflow status

Updated 9 November 2026 against current local implementation, recorded reference inspections and a new read-only Spacio property inspection. This supersedes historical “pending” statements in earlier increment reports. It is not an exhaustive certification of every Spacio feature or its algorithms.

## Implemented workflows

- Site map/address setup, plot drawing, DXF plot detection, context/terrain import and image underlays; map-tile header fix and fallback.
- Deterministic alternatives, editable building shapes and curved footprints, path-based buildings, numerical whole-height and selected-floor edge extensions/recesses, individual floors/use/appearance, massing quantities and feasibility.
- Unit targets, deterministic planning, core/corridor envelopes, automatic access and facade door entry connections.
- Roof lights and flat-top/gabled dormers; per-floor facade appearance; flat-roof and basement core reservations; headroom-based pitched-roof candidate areas/plans.
- Object inspection, scoped schedules/pins, drawings, semantic facade doors/windows and flush roof skylights, several geometry/quantity export formats.
- Independent and linked complete building templates, explicit publication across alternatives and fixed placement arrays and saved site-axis grid regeneration.
- Surface/underground parking boundaries, three layout styles, dimensions/orientation, cross aisles, planting, entry-connected capacity, paving allowance, drawings and newly dimensioned first-basement ramp reservations/sections.

“Implemented” means the documented supported scope has tests, not full Spacio parity or production readiness.

## Still missing or partial

| Workflow | Current remaining work |
|---|---|
| Vehicle access | Public-road connections, independent exits/one-way routing, engineering swept paths beyond the implemented rigid-body sample screen, full pinch-clearance validation, queuing and sightlines |
| Ramps | Independent grade-transition validation, measured overhead/headroom, engineering vehicle clearance of lower-end aisle connections, curved/multi-level ramps, actual 3D and semantic IFC ramp products |
| Parking programme | Full pedestrian accessibility validation beyond the manual plan-corridor screen, charger equipment/power, compact/van allocation, angled stalls, richer per-object editing and independent vehicle settings |
| Building editing | Canvas-driven/courtyard/door-aware selected-floor editing beyond the implemented numeric straight-edge range edits, interactive/curved/pitched footprint cuts and nested/group-wide parameter/export semantics beyond implemented rigid groups, mirror, floor split and straight flat-roof footprint split, curve/pattern arrays, group mirroring/parcels and preservation of member overrides during regeneration |
| Building services | Structural/semantic stairs and lift packing beyond opt-in single-stair dogleg plans/3D tread plates, roof doors/headhouses, accessible vertical circulation and habitable-room programme, verified roof-level access and authority area treatment beyond concept roof-room layouts |
| Persistent hierarchy | Independent persistent roof/wall/balcony/aperture/space overrides beyond current derived objects |
| BIM handoff | Semantic dormer windows/stairs/ramps/material assemblies; independent IFC EXPRESS/MVD and BIM round-trip validation |
| CAD/site | Broader native-format/import fidelity, multi-parcel association, sourced zoning and robust survey/georeferencing validation |
| Analyses | Independent daylight/wind/noise/energy benchmarks and broader per-object analysis scopes |
| Dubai compliance | Verified applicable rule editions/plot conditions and competent professional review |
| Collaboration/backend | Production identity, permissions, audit/security hardening and robust multi-user workflows beyond current local presence/version checks |

## Next priorities

1. Independently validate the implemented plan/body and eased-profile screens; add steering dynamics and measured overhead clearance.
2. Add validated pedestrian routes to the implemented accessible bays, charger equipment and independent exits/angled bays.
3. Complete detailed stairs/lifts and semantic BIM handoff.
4. Improve remaining object editing/arrays, benchmark analyses and complete production backend controls.

Latest completed increment: [server-side door/access persistence validation](DOOR_PERSISTENCE_VALIDATION.md), after [server-side stair persistence validation](STAIR_PERSISTENCE_VALIDATION.md), after [independent concept stair direction](STAIR_DIRECTIONS.md), after [editable concept stair dimensions](PARAMETRIC_STAIR_DIMENSIONS.md), after [residential served-floor core cache correction](RESIDENTIAL_CORE_FLOOR_CACHE.md), after [opt-in flat-roof concept stair extension](FLAT_ROOF_CONCEPT_STAIRS.md), after [represented stair overhead clearance screening](STAIR_OVERHEAD_SCREEN.md), after [concept stair meshes and slab openings](CONCEPT_STAIR_MESHES.md), after [opt-in concept dogleg stair plans](CONCEPT_DOGLEG_STAIRS.md), after [continuous core reservation screening](CORE_SHAFT_CONTINUITY.md), after [roof-room projected-core plan connections and entry syntax repairs](ROOF_ROOM_PLAN_CONNECTIONS.md), after [deterministic concept roof-room layouts](CONCEPT_ROOF_ROOM_LAYOUTS.md), after [headroom-based roof-space candidate plans](ROOF_SPACE_CANDIDATES.md), after [selected-floor footprint extension/recess](SELECTED_FLOOR_FOOTPRINT_EDITING.md), after [persistent building groups and rigid transforms](PERSISTENT_BUILDING_GROUPS.md), after [straight footprint-line splitting](BUILDING_FOOTPRINT_SPLIT.md), after [building mirror and horizontal floor split](BUILDING_MIRROR_AND_FLOOR_SPLIT.md), after [independent parking settings, saved grid regeneration and roof direction](PARITY_BATCH_2026-10-26.md), after [manual pedestrian corridor screening and model overlay](PEDESTRIAN_ROUTE_SCREEN.md), after [multiple persistent surface parking areas](MULTIPLE_PARKING_AREAS.md), after [accessible-bay geometry and EV allocation](ACCESSIBLE_EV_PARKING.md), after [grade transitions and clearance screening](RAMP_GRADE_AND_CLEARANCE.md), after [vehicle-aware ramp design](VEHICLE_AWARE_RAMP_DESIGN.md), following [sampled vehicle clearance](VEHICLE_CLEARANCE_SCREENING.md), after [ramp-to-aisle connections](RAMP_AISLE_CONNECTIONS.md), following [dimensioned ramp profiles](PARKING_RAMP_WORKFLOW.md). Prior focused reports record supported scope and evidence; their earlier pending lists may now be stale. No local AI models were installed.
