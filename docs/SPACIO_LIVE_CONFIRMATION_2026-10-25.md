# Live Spacio → REA confirmation

25 October 2026. Read-only comparison of the supplied authenticated [Spacio sketch](https://app.spacio.ai/teams/930a48d9-1257-4eda-a220-001736119c02/projects/23880752-1e90-49d1-8443-c13f087a09c0/sketches/6b0d013f-4cd6-43ca-9f9d-75131de60d2c) with the [REA door demo](http://127.0.0.1:8779/app.html?p=0e563187d576). This is a focused building/aperture/core comparison, not a complete website audit or source-code equivalence claim.

## Directly observed in Spacio

- BuildingInstance properties identify a shared “Residential, 12 storeys” type, with Go to type and Make unique controls. Type-edit mode explicitly says changes affect every array placing that type.
- Selecting a control face exposes distance/left/right measurements, TAB numeric input, Control “extrude face” and Alt “split face”. The zero-distance operation was cancelled with Escape; type edit was exited with Done. No geometry dimensions were entered or changed.
- The Building drawing tool offers drawing-plane alignment on ALT snap and Control elevation locking. No building was drawn.
- Building properties include generated subspaces, roof spaces, storey-height sequences, facade-style sequences, facade thickness, building-color sequences, cornice sequences and cornice depth. Visible defaults included ground 4 m, upper 3 m and facade thickness 0.4 m.
- Aperture properties include Enable Apertures, Roof type, Dormer sides/top, Sill, Width, Height, Opacity, Depth and Frame color. Visible values included sill 0.6 m, width 1.3 m, height 1.8 m, opacity 0.75, depth 0.50 and frame color #5c5c5c. These values were inspected without editing.
- Core properties include Enable Cores, Dimensions (5 × 4), Access type, Ground access side, Direction, Core spacing (22 m), Access to parking and Access to flat roof. Configuration options were observed; their resulting geometry was not changed/tested in this comparison.
- The property hierarchy includes BuildingInstance, Building, Roof, Story, Space, Aperture, Balcony, Wall and Core.

## Comparison with current REA

| Observed Spacio feature | REA status |
| --- | --- |
| Generated windows with width/height/sill | Present. REA controls use matching default dimensions, plus deterministic module spacing. |
| Aperture opacity, recess/depth and frame color | Missing as editable, coordinated window controls. REA currently uses simple pane boxes. |
| Roof apertures/dormer controls | Missing. Current pitched roofs do not provide this aperture workflow. |
| Per-storey height settings | Present through individual floor overrides. |
| Per-storey facade styles/colors/cornices | Partial: current REA facade style, color and cornice settings are building-wide. |
| Shared complete building types/arrays | Partial: REA shares selected generator parameters; each footprint, floor override, core plan and door plan remains building-specific. It is not Spacio's complete building-instance/array system. |
| Numeric face editing, extrusion and split-face tools | Partial: REA has face/corner/curve edits and outline edge insertion; equivalent Spacio face extrusion/splitting and TAB distance workflow remain missing. |
| Core access type/side/direction and parking/roof access settings | Partial: REA has manual core envelopes, served floors, corridors and concept connectivity checks; these explicit automatic access options remain missing. |
| Detailed property hierarchy | Partial: REA has derived building/floor/core/corridor/space inspection; it does not expose the full persistent Roof/Aperture/Balcony/Wall hierarchy. |
| Separate manually placed facade door tool | REA addition confirmed in its browser. A corresponding separate Spacio door tool was **not verified** in the inspected controls. Do not call the last increment a confirmed clone of a Spacio door workflow. |

## Evidence and limits

[Spacio aperture-panel screenshot](spacio-aperture-confirmation.png) records the live reference. REA's current door inspector was inspected with its saved 1.2 × 2.2 m ground-floor door. Existing REA verification is recorded in [the door implementation report](DOORS_AND_OPENINGS.md).

Only documentation and the reference screenshot were added during this confirmation. No application code, building parameters or project geometry was edited. No new tests were needed for this read-only comparison. Spacio's visible usage counter advanced while opening tools; no new sketch or geometry was created.

The next directly confirmed parity gaps are aperture opacity/depth/frame controls, then the core access options and fuller face-edit workflow. Door-to-corridor connections remain an additional REA coordination task. Curved-building behavior was documented in prior work; it was not retested by drawing/editing geometry in this read-only confirmation.
