# Signed-in Spacio reference review

Inspected 24 October 2026 through the user's authenticated browser session. Scope: the supplied sketch, Default (copy), project settings, statistics, object schedule, comparison, shared assets, Spaces and analysis menus. This is an interface/workflow inspection, not access to Spacio source code or proof of its internal algorithms.

No geometry, numerical input, building type assignment or project settings were edited. No file was uploaded, no export or purchase was performed, and no sketch was created or deleted. Opening Sun Hours automatically started precomputation; this was not a separate Run action. UI panels, selection and metric visualizations were used during inspection. No REA Spacio application code was changed in this inspection.

## Verified workspace structure

| Surface | Observed behavior |
|---|---|
| Model canvas | Detailed building facades, windows, balconies, context buildings, trees, streets, terrain and cars. Selection exposes a transform toolbar and model outlines. |
| Sketch header | Current Default (copy), another sketch Default, sketch thumbnails and usage/plan limits. The current account displays a two-sketch limit, so three new alternatives cannot be created here without changing the plan or existing sketches. |
| Pinned statistics | GFA, GIA and Terrain Cut can be displayed at the top; Choose levels and Unpin controls are exposed. Metric selection can visualize relevant model geometry. |
| Statistics | Building, Site, Space, Element, Parking and Terrain tabs. Areas include GFA/GIA/NIA, efficiency, volume, footprint and roof; site metrics include FAR/FSI/GSI and MUA ratios. |
| Object schedule | One row per Plot/building, with Select controls and expandable rows; an Add filter control and an Excel export affordance. Element quantities include cores, windows, balconies, facade and interior walls. |
| Sketch comparison | Default versus Default (copy), current/reference identifiers, thumbnails, per-metric deltas and grouped Building/Site/Space/Element/Parking/Terrain results. |
| Assets/library | DXF, OBJ, 3DM and 3DS import tools are described in-app. Shared images/assets span sketches with per-sketch visibility. Reusable street sections and building types are listed. No native DWG import was verified. |
| Reusable buildings | Residential, 12 storeys has one placement; Residential, 1 storey is also listed. Selecting the instance exposes its linked type, Make unique and Project controls. A type chooser lists the two types. No type assignment was changed. |
| Spaces | Edit units, unit counts, size distribution, unit-mix compliance, target mixes and Optimize unit mix. Project targets displayed Studio 10%, 1bd 40%, 2bd 20%, 3bd 30%, 4bd 0%. Optimization was not run. |
| Properties | Project/object inheritance; default/noise/terrain/energy tabs; typed categories for Plot, Parcel, Building, Roof, Story, Space, Aperture, Balcony, Wall, Core, BuildingArray, Parking, ParkingRamp, SurfaceParking, Street, Context and Figure. Building defaults include Sub spaces and Roof spaces; ParkingRamp exposes inclination. |
| Analysis menu | View Quality, Daylight Potential, Sun Hours, Solar Radiation, Traffic Noise, Wind Comfort, Comfort & Energy. Presence of a tool is not validation of its numerical accuracy. |
| Sun Hours | Included-object scope, date/time ranges, compliance-hour threshold, random/consecutive modes, custom outdoor areas, Plot/Buildings/All previews and color gradients. Its help describes sensor/ray tests against LOD 200 scene geometry. Opening it triggered precomputation; no parameter was edited. |
| Application menu | Dashboard, Settings, Edit, Import, Export, onboarding guide, community and logout. Export submenu execution was not verified. |

## Project settings inspected

- Overview: project metadata, UTM Zone 40, project origin and survey coordinates, location map, building code and measurement standard. Precise location is not repeated here.
- Language & Units: multilingual interface options and Metric/Imperial controls.
- Data sources: Mapbox selected for terrain, roads, existing buildings and water. Property Boundaries is set to None, with providers described as coming soon. A custom-terrain upload affordance is present.
- Drawing exports: Standard, Planning application, Presentation and Massing diagram presets. Controls cover storey labels, space/street/parking labels, core arrows, property/site boundaries, structural grids, trees, hatches, contours and context. Plan and Section & elevation preview modes are present. PDF settings are shared at project level.
- Standards: roof-space area rules and configurable MUA include/exclude filters. The screen shows the country/standard mismatch below.
- Other settings categories visible but not fully exercised: Navigation, Categories & Tags and Energy.

## Concrete findings in this sketch

### 1. Dubai location with Swedish code/measurement settings

The Project Overview displays Boverket for Building code and SIS - Swedish Institute for Standards for Building Standard. The Standards page displays Country: United Arab Emirates(SE), SIS and SS 21054 roof-space measurement rules (minimum ceiling height 1.9 m, offset 0.6 m). This is a directly observed configuration/label mismatch. It is not evidence of Dubai Municipality compliance and should not become the regulation basis of REA Spacio.

Screenshot: [Standards page](spacio-standards-reference.png).

### 2. Inconsistent summary scopes or state

The top pinned GFA and GIA show zero. The Statistics Building/Site/Space tabs and Spaces unit panel also show zero values, while the object schedule and sketch comparison show nonzero geometry/quantities. I inspected metric and selection controls but did not resolve the cause. Possible explanations include scope, membership, selected levels or a stale UI state; none is confirmed. Do not report this as a proven geometry-engine error.

Displayed comparison for current Default (copy):

| Metric | Displayed value |
|---|---:|
| GFA | 45,969 m² |
| GIA | 44,657 m² |
| NIA | 41,944 m² |
| Efficiency | 91% |
| Buildings | 2 |
| Footprint | 10,750 m² |
| Spaces | 229 |
| Apartments | 192 |
| Cores | 2 |
| Terrain cut | -178,507 m³ |
| Terrain fill | 118 m³ |

Object schedule: the residential 12-storey instance displays GFA 38,421, GIA 37,300 and NIA 34,588 m²; the other Building displays 7,548, 7,356 and 7,356 m² respectively. These sum to the comparison totals. The displayed Plot area is 453 m², much smaller than combined building footprints, so plot association and metric scope need review before interpreting density.

### 3. Zero parking demand is not a passed parking test

Parking Statistics shows zeros; comparison demand fields are unavailable/dashes. This does not demonstrate that the scheme satisfies parking requirements. Rates, eligible uses, plot/building association and actual provided spaces require verification.

### 4. Availability and computation limits

The app displays a two-sketch plan limit and a usage allowance. Some tools and schedules are marked Beta; the schedule's Excel action shows a lock visually. No upgrade was attempted. Sun precomputation displayed 100% for multiple subsequent observations; final completion/results were not verified. Captured browser error logs were empty during this inspection.

## Implications for the independent REA Spacio application

The actual product is more than massing plus a dashboard. Its organizing concepts are typed objects, inherited properties, reusable building types/instances, sketch comparison and explicit metric scope.

Recommended implementation sequence after this review:

1. Clarify the object model: Project → Sketch → Plot/Parcel → Building instance → Storey → Space/Core/Aperture, with separate shared types/assets and context. Preserve legacy projects through explicit migration.
2. Make quantity scope visible: project/sketch/plot/building/selected-level totals, inclusion/exclusion schedules and a reconciliation table. Always explain empty or unavailable totals.
3. Evolve the existing viewer toward contextual selection tools, a model hierarchy, level isolation/cut views and type-versus-instance editing. Detailed facade representations should be optional visualization, separate from authoritative geometry/areas.
4. Add the richer object schedule, unit-mix distribution/targets and reference deltas for three alternatives. Keep deterministic calculations and distinguish input targets from generated results.
5. Extend CAD import with unit confirmation, layer visibility, plot selection and provenance before introducing additional file formats. Do not infer DWG support from generic CAD marketing.
6. Define a dedicated Dubai profile with verified source/edition, explicit project overrides and separate planning/fire/accessibility checks. Never inherit the observed Swedish profile just because the project is located in Dubai.
7. Add drawing presets and scope-aware exports; validate geometry and quantities with fixtures before expanding environmental analysis or future cloud advice.

These are design recommendations from the inspection, not changes made to the local app in this turn. Full backend, geometry algorithm, server security and simulation methodology of the proprietary service cannot be inferred from the browser. Detailed floor-plan editing, paid exports, live collaboration and numeric input edits were not exercised.
