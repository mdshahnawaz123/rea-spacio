# REA Spacio

Early-stage feasibility for building sites, running on your own PC in the browser. It covers the site, massing, live figures, environmental studies, code checks, drawings and BIM export.

Latest increment: [Confidential projects](docs/CONFIDENTIAL_PROJECTS.md) (a chip in the top bar; a confidential project is never sent to cloud AI, checked in the browser and on the server). Previous: Concept package for Masterplan Twin (Export → Concept package: a verifiable .concept.json of the open design option; spec and as-built notes in [CONCEPT_PACKAGE_V0.md](docs/CONCEPT_PACKAGE_V0.md)). Previous: [Landscape layer](docs/LANDSCAPE.md) (lawns, planting, paving, water, play, pool deck, roof gardens and trees with live green %, canopy and cost). Previous: [What if? Change Impact Ledger](docs/WHAT_IF_LEDGER.md) (try a change, see every consequence including parking and basements, then apply with undo). Previous: [flat-top raised dormers](docs/RAISED_DORMERS.md) adds vertical glazing, solid cheeks/slabs and roof intersections. Gabled dormers remain next. Previous: [flush roof lights](docs/ROOF_LIGHTS.md), [home access repair](docs/HOME_ACCESS_REPAIR.md), [automatic core access](docs/AUTOMATIC_CORE_ACCESS.md), [aperture appearance](docs/APERTURE_APPEARANCE.md) and [facade doors/openings](docs/DOORS_AND_OPENINGS.md).

## Start

1. Install **Python 3.10 or newer** from python.org. The base server uses standard library modules, and vendored web libraries are included in `web/vendor`.
2. Double-click **`run.bat`**. The browser opens at `http://127.0.0.1:8777` (secure loopback-only mode).
3. **Office Network (LAN)**: To test on an isolated local network, use **`run_lan.bat`** (or pass `--insecure-lan` / set `SPACIO_ALLOW_INSECURE_LAN=1`). Note: LAN mode exposes project persistence without user authentication; use loopback mode for all standard design work until backend authentication and project authorization are deployed.
4. **Cloud AI Policy**: All cloud AI integrations are disabled by default. Enabling cloud AI requires setting `SPACIO_ENABLE_CLOUD_AI=1` and the respective provider key (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`) on the server host environment. When disabled, zero outbound requests are transmitted to cloud providers. Browser storage never holds API credentials.
5. **Optional Integrations**: ExpoDesignAI generative exploration and local ComfyUI rendering are optional modular integrations configurable via `SPACIO_EXPO_DIR` and `COMFYUI_DIR`.

Projects are stored as JSON files in `data/projects`. Deleted projects are moved to `data/trash`. The address search, surroundings, terrain, weather data and map tiles need an internet connection; weather years are cached in `data/climate`. Everything else works offline.

## Workflow

| Step | What it does |
|---|---|
| **Site** | Search an address and draw the plot on the map. Building footprints and heights, roads, parks and water within 150–400 m are imported from OpenStreetMap. Road edges are detected automatically, and you can change them per edge. You can also set the plot as a rectangle or import it from a DXF (closed polyline, PLOT/SITE layer). Ground levels are imported too (Copernicus 90 m DEM via Open-Meteo): terrain in 3D with contours, platform level (auto-balanced or set), cut / fill and basement excavation volumes, cut/fill map. A site image (plan, survey, masterplan) can be placed under the model. |
| **Brief** | Target GFA, FAR, coverage, height and storey limits, front/side/rear setbacks, programme split, storey heights, unit mix (share and size per type), apartment and office depth, corridor width, window-to-wall ratio, parking rates and bay geometry, and the rule set (Dubai / UK-style / Nordic-style placeholders, or custom). |
| **Design** | Generate six typologies: podium + towers, point tower, courtyard, U-block, L-block and parallel slabs. Each is fitted to the buildable area and the target. Add any of them as a design, then edit it in 3D. |
| **3D editing** | Drag the yellow arrow to change storeys, the blue arrows to push or pull a face, the white dots to move a corner, or the building itself to move it (towers on a podium move with it). You can draw a footprint or rectangle, add a tower, podium or bar, duplicate, rotate, delete, and undo/redo. The **Homes** cut shows the apartments, cores and corridors at any floor. |
| **Live figures** | GFA, NIA, efficiency, FAR, coverage, footprint, height and storeys, homes and unit mix against target, parking required and basement levels, and open space. They update on every edit. |
| **Floor layouts** | Cores (lifts, stairs, fire-fighting lift) are sized from the number of homes and the height. They are placed so every home is within the travel distance. Homes are laid along the facade by the unit-mix optimiser, and corridors are double-loaded, or single-aspect for thin wings. Each volume gets its own layout. |
| **Parking** | Basement layout with double-loaded aisles, bays, a ramp at the road and cores carried down. Shows bays per level and the number of basement levels needed. |
| **Analyse** | Shadows for any date and time, with animation. Sun hours on facades, roofs and open space. Daylight: vertical sky component on facades plus an average daylight factor per home. Annual solar radiation (clear-sky). Views: green, water and openness per window and home. Road traffic noise by the UK CRTN method with editable traffic per road. Pedestrian wind comfort and safety (Lawson LDDC) from a full weather year: a 2D lattice-Boltzmann flow for each of 8 directions, combined with the site's wind rose. Comfort & energy: hourly single-zone model per building on the site's weather year (ERA5): free-running comfort hours, overheating, heating and cooling need, peak cooling. |
| **Checks** | FAR, coverage, height, storeys, target GFA, setbacks, building separation, parking, corridor width, travel distance to a stair, a stair core in every building, daylight factor, VSC, sun on open space and noise. They update live, and studies that are out of date are marked. |
| **Drawings** | Numbered A3 sheets: cover with key figures, site plan with section lines, basement parking, floor plans per level group, four elevations and two sections. Print or save them as PDF, or download them as DXF in metres. |
| **Compare** | Every design of the project side by side, with thumbnails and key figures. The best value in each row is highlighted. |
| **Export** | IFC 4 (storeys, slabs, facade walls, roofs, and spaces for homes, cores and corridors with unit data), Rhino .3dm (solids on layers per use with object data), Excel (figures, buildings, levels, unit schedule, checks and analysis), DXF 3D, OBJ, dotBIM, high-resolution image, and the project file (JSON). |
| **Teamwork** | Saving is automatic. Changes from colleagues appear within about two seconds, and you can see who else has the project open. If two people save at once, you choose which version to keep. |

## Accuracy

All studies are fast **early-design estimates**, meant for comparing options. They are not compliance calculations:

- Sun uses the NOAA solar position in solar time.
- Daylight uses CIE overcast sky integration and the BRE average daylight factor formula.
- Radiation uses the ASHRAE clear-sky model, so real weather gives less.
- Noise uses the UK CRTN method (L10,18h converted to LAeq day) with Maekawa screening over buildings and terrain.
- Wind is a 2D flow at pedestrian level per direction, combined with the hourly wind of one weather year. It does not model downdraught from tall buildings.
- Comfort & energy is a single-zone hourly model per building, without shading by neighbours.
- Terrain comes from a 90 m elevation model, so small level changes are smoothed.

The rule sets are placeholders. Confirm them with the authority for the project.

## Files

```
server.py            local server: web app, project storage, OpenStreetMap proxies
web/index.html       project list
web/app.html         the app
web/js/              poly (geometry), model, sitecalc, generate, layout, parking, metrics, checks,
                     scene (3D + editing), sitemap, geo (OSM/DXF), drawings, dxf, exports, app
web/js/terrain.js    terrain grid, platform level, cut/fill, contours
web/js/sim/          sun, analysis (sun hours, daylight, radiation, views, noise), wind.worker, climate, energy
web/vendor/          three.js, three-mesh-bvh, Leaflet, Clipper, SheetJS, rhino3dm (see THIRD_PARTY.txt)
```


## REA Spacio concept workflow (October 2026)

This is an independent concept-design app, separate from MPD. Existing Siteform project files remain compatible.

- Import an ASCII DXF in **Site**, confirm its units and choose a detected closed straight-polyline boundary. Unknown units require an explicit choice; DWG needs DXF conversion.
- Configure planning, parking, Dubai Municipality concept assumptions, wall allowance and illustrative AED costs/values in **Brief**.
- **Generate three concepts** creates point tower, courtyard and parallel slabs. Save them individually or as three editable alternatives. **Explore all six typologies** retains the original generator.
- Existing 3D direct editing, Homes cuts, floor and basement drawings, analysis and exports remain available.
- The live dashboard and comparison include gross area, GFA, estimated GIA, NIA, development cost, sales estimate, margin and break-even. For detailed buildings, GIA uses an inward facade-wall offset; legacy masses use the editable wall allowance. Neither is a statutory area certification.
- Dubai checks use configurable project assumptions and show pending authority review. They do not certify DBC/fire/accessibility compliance.
- Cloud AI features are server-only and disabled by default (`SPACIO_ENABLE_CLOUD_AI=0`). When disabled, zero outbound provider requests and zero project data are transmitted. When explicitly enabled (`SPACIO_ENABLE_CLOUD_AI=1` with valid `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`), the AI Copilot route transmits user prompts, conversation history, plot boundary coordinates, building mass footprints/storeys, calculated feasibility metrics (GFA, FAR, coverage, units, parking), and a 3D canvas viewport image snapshot strictly to the configured provider API. An interactive modal confirms these payload categories before the first submission. Provider credentials belong exclusively in OS environment variables, never in project files, git repositories, or browser storage. See `.env.example`.
- Concept IFC 4.0 exports produce massing volumes, storeys, spaces, and slabs validated via an internal subset checker (`assertIFC`). Full EXPRESS/MVD schema validation and bi-directional native family round-trips in receiving applications (Revit, ArchiCAD, Rhino) remain subject to independent validation. In concept massing, IFC GlobalIds are generated per export run; persistent element identity across iterative model coordination updates remains an external validation milestone.
- Save operations enforce optimistic concurrency (version checking). On conflict (HTTP 409), automatic force-overwrites are blocked; the user is prompted to load the server version, save local work as an independent project copy, or explicitly overwrite. If a save succeeds but its recovery snapshot fails, an actionable `Recovery Degraded` warning is displayed until resolved.

Read [the inspection and implementation report](docs/PROJECT_INSPECTION.md) for architecture, errors fixed, exact formulas, all modified files and remaining limitations.

### Regression tests

Python 3.10+ and Node 22 (tests only), with no package installation:

```text
python -m unittest discover -s tests -v
node --experimental-default-type=module tests/geometry.mjs
node --experimental-default-type=module tests/autosave.mjs
```

The Python tests use isolated temporary data and loopback servers; permit local networking when running in a restricted sandbox. Provider tests are mocked and make no paid requests.


### Building tool — first focused feature

Open **Building** in the sidebar or viewport toolbar (shortcut **B**). Set a name, use, whole storey count, floor height and rectangle dimensions. **Place rectangle** creates a building at the buildable plot centre; **Draw rectangle** lets you drag its footprint; **Draw footprint** supports polygon corners, finished with Enter. Drawing uses the creation settings. Escape cancels drawing.

Select a building to rename it, edit height/use, or resize rectangular footprints using Width/Depth. Resizing preserves the centre and rotation. Nonrectangular footprints use the existing face/corner handles. Existing move, rotate, duplicate, delete, undo/redo and generated floor layouts remain available. Placement is permitted outside planning limits and flagged by checks; it does not guarantee feasibility.

New buildings now include the deterministic **Building generator**: ground/typical floor heights, facade and internal wall thicknesses, slabs, window openings, balconies/rails, cornices, flat/gable/shed roofs and configurable cores. Save parameter types, create linked instances, and use **Make unique**. Existing simple masses can opt in with **Enable building generator**.

See [the parametric Building implementation report](docs/PARAMETRIC_BUILDING.md) for the complete file manifest, measurement rules, validation and remaining Spacio feature gaps. Creation defaults are session-local; building parameters and shared types persist in project files.

Additional regression suite (uses the existing vendored Three.js; installs nothing):

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/parametric.mjs
```


### Curved buildings and footprint editing

Use **Building → Place curved building**, or select an existing building and choose **Edit footprint · curves and corners**. Drag pink dots to bend edges, white dots to move corners, and blue arrows to move edges. The right panel also provides precise bow/corner coordinates, **Apply edge**, straightening and straight-edge corner insertion/removal. Curved buildings use flat roofs; areas, layouts and facade modules update with the curve. This is curvature in plan, with vertical facades and level slabs.

See [Curved building editing](docs/CURVED_BUILDINGS.md) for the Spacio inspection, instructions, changed files, tests and limitations.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/curves.mjs
```


### L, U and other building shapes

**Building → New building** now provides Rectangle, L, U, T, H, Cross and Courtyard presets. Set overall width/depth and wing thickness, then place the selected shape. Use **Shape dimensions** in the selected-building panel to resize, change shape or rotate while preserving its centre. Custom corner/face/curve edits detach preset dimensions. Existing user designs stay unchanged.

See [the shape inspection and implementation report](docs/BUILDING_SHAPES.md) for Spacio findings, formulas, all modified files, tests and limitations.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/shapes.mjs
```


### Building schedule and pinned statistics

Open **Schedule** to inspect/filter building and floor quantities, generated windows/balconies and repeated core spaces. Select or edit models from rows, and export the filtered result to CSV or Excel. Configure up to four **design-total** metric pins from the same panel; preferences persist per project and values update during editing. Schedule filters do not change pin scope.

See [the Spacio comparison and implementation report](docs/SCHEDULE_AND_METRICS.md) for all changed files, tests, scope definitions and remaining limitations.

```text
node --experimental-default-type=module tests/schedule.mjs
```

### Width-based building paths

Open **Building → Building path**, set width/alignment/elevation, click the start and turns, then press Enter. Edit reference points and width with the white/pink handles or the selected-building controls. Paths preserve their definition through move, rotate, duplicate, undo and save. See [workflow, changed files, tests and limitations](docs/BUILDING_PATH_WORKFLOW.md).

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/building-path.mjs
```

### Individual floor heights and uses

Select a building and expand **Individual floors**. Apply height/use overrides to an inclusive floor range, or leave either value inherited. The level table, 3D geometry, floor plans, schedule and quantities update together. Reset and undo are supported; overrides are specific to each building. See [workflow, modified files, tests and limitations](docs/INDIVIDUAL_FLOORS.md).

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/floors.mjs
```

### Unit types and mix targets

Open **Brief → Unit types and mix targets** to set minimum/target/maximum shares and net sizes for Studio through 4 Bed. Apply the complete draft after targets total 100%. The generated-vs-target report, programme checks and Excel show actual deviations; geometry may prevent a match. See [workflow, modified files, verification and limitations](docs/UNIT_TYPES_AND_TARGETS.md).

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/unit-program.mjs
```

### Manual cores and access

Select a building and expand **Core and access plan**. Add rectangular envelopes with stair/lift counts, floor ranges and coordinate-based corridors. Automatic mode and Undo remain available. Floor layouts, quantities and coordination diagnostics update together. These are concept envelopes and connectivity checks. See [workflow, modified files, tests and limitations](docs/CORE_ACCESS_WORKFLOW.md).

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/core-plan.mjs
```

### Object hierarchy and scoped properties

Open **Objects** to inspect buildings, floors, cores, corridors and generated spaces. Selection activates the matching floor view and shows scoped quantities; design totals remain separate. Child scopes are read-only, with explicit links to parent editors and a Selection CSV export. See [workflow, modified files, tests and limitations](docs/OBJECT_HIERARCHY.md).

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/hierarchy.mjs
```

### IFC windows and wall openings

**Export → IFC 4** now includes generated windows, host-wall openings and void/fill relationships, with counts and structural checks before download. Straight, rotated, courtyard and sampled curved facades use the viewer's window data. See [samples, modified files, validation and limitations](docs/SEMANTIC_IFC_WINDOWS.md). Independent BIM round-trip validation remains pending.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/ifc-windows.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/browser-demo.ifc
```

### Latest continuation batch

Gabled dormers, door-connected entries, per-floor facade appearance, vertical core reservations, precise segment edits, building arrays and complete building templates are documented with validation and limits in [the continuation report](docs/CONTINUATION_BATCH_2026-10-26.md).

Complete templates also support optional links with explicit publication across alternatives, independent placement and Undo. See [linked building templates](docs/LINKED_BUILDING_TEMPLATES.md).

Flush roof lights now export as individual IFC skylights with linked roof openings. See [semantic roof-light exports](docs/SEMANTIC_ROOF_LIGHTS.md) for modified files, browser verification and limits.

### Editable parking areas

The Parking panel supports surface/underground boundaries, rectangle/polygon drawing, row orientation, bay dimensions, surface markings, parking drawings and feasibility counts. See [inspection, modified files, verification and limitations](docs/PARKING_LAYOUT_WORKFLOW.md).

Parking now includes Optimized, Island and Grid styles with cross aisles and connected-region capacity checks. See [authorized Spacio test, modified files and validation](docs/PARKING_STYLES_AND_LIVE_TEST.md).

Parking supports drawn entrance routes and entry-connected bay counts, with explicit validation failures and drawing annotations. See [parking entrance connections](docs/PARKING_ENTRANCE_CONNECTIONS.md) for checks, modified files and limits.

Map tile requests now send an origin-only referrer to the documented OSM tile endpoint, with a basemap toggle and loading-failure message. See [map tile fix and verification](docs/MAP_TILE_FIX.md).

### Current workflow status

See [the current implemented/pending workflow ledger](docs/CURRENT_WORKFLOW_GAPS.md). The latest increment adds [dimensioned first-basement ramps and A-103 sections](docs/PARKING_RAMP_WORKFLOW.md), with full-fit checks and preserved legacy behavior.

Dimensioned basement ramps now reserve a connection to the aisle network and count only served bays. See [ramp-to-aisle checks and limits](docs/RAMP_AISLE_CONNECTIONS.md).

Parking has opt-in sampled vehicle-envelope and aisle-pinch checks, with A-104 diagnostics. See [verification, modified files and limitations](docs/VEHICLE_CLEARANCE_SCREENING.md).

Ramp connector design can now reserve routes that fit the configured sampled vehicle envelope, with explicit rejection when no tested route fits. See [vehicle-aware ramp design and verification](docs/VEHICLE_AWARE_RAMP_DESIGN.md).

Ramp profiles now support eased grade transitions plus optional underside and declared-headroom screening. See [verification, modified files and limitations](docs/RAMP_GRADE_AND_CLEARANCE.md).

Parking supports widened accessible-bay geometry with side aisles, EV designation, target shortfalls and a bay-schedule CSV. See [allocation verification, modified files and limits](docs/ACCESSIBLE_EV_PARKING.md).

Surface parking now supports multiple saved areas with independent boundaries and entrances, overlap exclusion and combined plans/CSV. See [verification and limitations](docs/MULTIPLE_PARKING_AREAS.md).

Surface parking includes a manual pedestrian corridor screen with per-area storage, obstacle/crossing diagnostics and A-102 annotations. See [verification and limits](docs/PEDESTRIAN_ROUTE_SCREEN.md).

The latest parity batch adds independent surface-area settings, saved grid regeneration and roof direction controls, with planting aggregation and pedestrian model overlays. See [reference observations, verification, modified files and remaining scope](docs/PARITY_BATCH_2026-10-26.md).

Building editing now includes mirror operations and a horizontal split at a chosen floor, with door/core reference handling and atomic Undo. See [supported scope, verification and remaining work](docs/BUILDING_MIRROR_AND_FLOOR_SPLIT.md).

Flat-roof buildings can now split along a numeric straight footprint line, with door/core ownership checks, area reconciliation and Undo. See [verification, modified files and limits](docs/BUILDING_FOOTPRINT_SPLIT.md).

Building groups now persist within a design and support shared dragging, rotation, mirroring and numeric transforms, with split/delete cleanup and Undo. See [verification, modified files and limits](docs/PERSISTENT_BUILDING_GROUPS.md).

Building footprints now support straight-edge extensions/recesses over an inclusive floor range, with grouped stacked volumes and atomic Undo. See [verification, modified files and limitations](docs/SELECTED_FLOOR_FOOTPRINT_EDITING.md).

Pitched rectangular roofs now support headroom-based roof-space candidate plans, core deductions, clear volumes, separate dashboard/CSV reporting and concept IFC properties. These candidates are excluded from floor totals and feasibility. See [verification, modified files and limitations](docs/ROOF_SPACE_CANDIDATES.md).

Roof-space candidates can now generate concept rooms with corridor/partition reservations, door gaps, labelled plans and per-room CSV. These remain separate from ordinary floor totals and habitable-use approval. See [verification, modified files and limitations](docs/CONCEPT_ROOF_ROOM_LAYOUTS.md).

Roof-room plans now flag missing projected-core plan connections in Checks, drawings and CSV. The resumed audit also repaired four app entry-file syntax errors. See [verification, modified files and limitations](docs/ROOF_ROOM_PLAN_CONNECTIONS.md).

Latest vertical circulation diagnostic: [continuous core reservation screening](docs/CORE_SHAFT_CONTINUITY.md). Common footprint checks do not validate stair/lift or roof access geometry.

Manual core plans now support [opt-in concept dogleg stair plans](docs/CONCEPT_DOGLEG_STAIRS.md) for one stair and no lifts per envelope. Headroom, doors and roof access remain unverified.

Opt-in manual stairs now include [3D concept tread plates, landings and slab openings](docs/CONCEPT_STAIR_MESHES.md). Semantic IFC stairs and engineering access/headroom validation remain pending.

Enabled concept stairs include [represented overhead-clearance screening](docs/STAIR_OVERHEAD_SCREEN.md). Clearances above the concept target remain review-required because model scope is incomplete.

Manual concept stairs support an [explicit extension to reserved flat roofs](docs/FLAT_ROOF_CONCEPT_STAIRS.md). Roof doors, headhouses, guarding and verified access remain pending.

Fixed [residential served-floor core caching](docs/RESIDENTIAL_CORE_FLOOR_CACHE.md) so upper floors, stairs and roof projections use their actual configured core ranges. Affected derived quantities recalculate.

Manual cores now offer [editable concept stair dimensions](docs/PARAMETRIC_STAIR_DIMENSIONS.md): width, landing, going and maximum riser, with legacy defaults preserved. Input bounds are not authority requirements.

Manual concept stairs offer [four directions within their core envelope](docs/STAIR_DIRECTIONS.md), with orientation-specific fit checks. Landing/corridor access remains unverified.

Server saves now validate [manual-core stair settings and containers](docs/STAIR_PERSISTENCE_VALIDATION.md). Broader nested project validation remains pending.

Door plans and selected entry references are now also checked at the server persistence boundary; see [door persistence validation](docs/DOOR_PERSISTENCE_VALIDATION.md). Full local HTTP integration tests require permission to bind their ephemeral test server.
