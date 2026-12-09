# Other Spacio features and REA additions — 25 October 2026

## Reference inspected

Reopened the user's authenticated [Spacio sketch](https://app.spacio.ai/teams/930a48d9-1257-4eda-a220-001736119c02/projects/23880752-1e90-49d1-8443-c13f087a09c0/sketches/6b0d013f-4cd6-43ca-9f9d-75131de60d2c). Inspected **Statistics**, its expanded presentation, **Object BETA** schedule and **Add filter** menu. No Spacio geometry, type settings or numerical properties were changed, and no export or paid action was run.

Verified Statistics categories: Building, Site, Space, Element, Parking and Terrain. Building quantities included GFA, GIA, NIA, efficiency, volume, footprint and roof; element quantities included cores, windows, balcony, facade and interior wall quantities. The Object schedule showed Plot and Building rows, row **Select** controls, many quantity columns, an **Export to excel** command and filter choices **Area Group**, **Category** and **Tag**. Pinned GFA/GIA/Terrain Cut metrics exposed **Choose levels** and **Unpin metric** controls. The level chooser's resulting behavior was not independently verified.

This confirms the interface features, not Spacio's internal algorithms or quantity definitions. REA implements independently calculated building schedules and explicitly labeled design-total pins.

## Feature comparison after this increment

| Feature | REA status |
|---|---|
| Shapes and curved facades | Existing rectangle/L/U/T/H/Cross/Courtyard presets, custom polygons and editable quadratic edges. Width-based centre-line drawing remains missing. |
| Building parameters/types | Existing detailed facade/slab/windows/balconies/core settings and shared parameter types. Per-storey sequences, dormers and room-level editing remain incomplete. |
| Object schedule | **Added:** building rows, scopes, search/use filters, sorting, row selection/editing, generated element counts, CSV and Excel. Plot/terrain/parking-object rows and tag/area-group filters remain missing. |
| Pinned statistics | **Added:** up to four configurable full-design metrics, saved per project. Spacio-style independently scoped pins/level visualization remain missing. |
| Quantity scopes | **Added:** all buildings or selected building, and all floors or storeys starting at a chosen elevation. Explicit labels distinguish these filtered totals from full-design pins. |
| Alternative comparison | Existing comparison and three deterministic concepts. No new reference-delta or optimizer work in this increment. |
| Spaces/unit mix | Existing heuristic repeated floor plans and live unit mix; no interactive room/door editor or guaranteed mix optimizer. |
| Environmental studies | Existing concept sun/daylight/solar/views/noise/wind/energy estimates. Numerical parity with Spacio has not been established. |
| Parking/terrain | Existing parking capacity/basement/ramp reservation and terrain/platform calculations. No vehicle turning or conforming curved floor surfaces. |
| Imports/exports | Existing ASCII DXF plot workflow and model/drawing exports; schedule CSV/XLSX added. Direct DWG and full semantic IFC window openings remain missing. |

## Use the new tools

Open **Schedule** in the sidebar, or **Metrics** beside the viewport pins. Filter by name/use/parameter-type search, building use, all versus selected building, and floor start elevation. Sort by building name, GFA, NIA or overall top, ascending/descending. **Select** highlights a row's model; **Edit** opens that building's editor. **Expand** gives the table more vertical space; scroll horizontally for additional columns. In a narrow workspace, Schedule hides the separate right dashboard to preserve table/model space; Edit restores the building inspector.

The summary and exports reflect the current filters. Floor scope includes whole storeys **starting** at the selected elevation; it is not a geometric intersection through differently aligned storeys. GFA, GIA and NIA use the same per-building quantities as the live dashboard, divided over the selected repeated floors. GIA remains a concept estimate. Overall top remains the building's complete top elevation, including its supported roof.

Footprint totals use the union of included building footprints; rows can overlap, so summing row footprints can exceed that total. Floor areas remain additive, as in the existing dashboard, with overlap checks retained. Homes count residential units; hotel keys are separate in exports. Core spaces count repeated floor-plan core regions, not physical stair/lift assemblies. Windows and balcony assemblies come from the detailed generator; unknown legacy counts display **—** and export blank. A total containing unknown element counts also remains unknown.

**CSV** and **Excel** export the filtered schedule, project/design/scope metadata, floor labels, type references, hotel keys, base/top elevations and filtered totals. Numeric spreadsheet cells remain numeric. Leading formula-like strings are escaped, and CSV fields are quoted with UTF-8 BOM. No export depends on a cloud service.

Metric checkboxes choose up to four of GFA, GIA estimate, NIA, FAR, coverage, height, homes, parking required and surplus/deficit. The pins always say **design totals**, reflect the active design or labeled preview, and update during editing. They remain independent of schedule filters. Preferences are saved per project; filters, selection and table expansion are session-local.

## Validation

Passed six JavaScript suites:

```text
node --experimental-default-type=module tests/geometry.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/parametric.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/curves.mjs
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/shapes.mjs
node --experimental-default-type=module tests/schedule.mjs
node tests/autosave.mjs
```

All application JavaScript passed syntax checks. Five Python backend tests passed with isolated loopback servers and mocked provider requests. No package installation or local AI was introduced.

The new tests reconcile all-building totals to the dashboard, including overlapping-footprint union; selected/use/type/search/floor scopes; element counts at ground versus upper floors; sorting; unknown legacy values; empty scopes; export metadata; CSV escaping/formula safety; and preference defaults/migration/persistence.

Browser checks used an isolated residential/office pair. Whole-design GFA was 7,200 m²; filtering to the office floor starting at +4 m produced 600 m² while the pins remained at 7,200 m². Selecting a residential row updated the selected model; its ground floor had zero balconies, while the +4 m floor had 12. Nonmatching search showed an empty state. Both CSV and XLSX actually downloaded; local inspection confirmed the office-floor scope/GFA in CSV and numeric 600 in Excel cell G7. Four pins were accepted, a fifth was rejected, and reload preserved the four choices. Adding an office floor changed pinned GFA to 7,800 m²; undo restored 7,200 m². The current 829 px workspace was also checked: Schedule provided a 493 px model/table area rather than squeezing it between two sidebars. No browser console errors were reported.

Isolated demo: **Schedule and metrics demo**, `data/projects/2d708adafb32.json`, at `http://127.0.0.1:8779/app.html?p=2d708adafb32`. The pair intentionally overlaps to exercise union accounting; it is not presented as a compliant proposal. Existing user designs were not changed by these tests.

## Files added/modified

| File | Change |
|---|---|
| `web/js/schedule.js` | Scoped rows/totals, floor levels, generated element counts, metric definitions, preference normalization, export matrix and safe CSV. |
| `web/js/app.js` | Schedule sidebar/table, filters/sorting, model selection/editing, CSV/XLSX download, configurable viewport metrics and live refresh. |
| `web/js/model.js` | New and migrated per-project metric-pin preferences. |
| `web/css/app.css` | Schedule dock, table and pinned-metric presentation. |
| `tests/schedule.mjs` | Quantities, scopes, element counts, exports and pin-preference regressions. |
| `README.md` | Workflow, report link and test command. |
| `docs/SCHEDULE_AND_METRICS.md` | This reference comparison, instructions, validation and manifest. |
| `docs/schedule-preview.png` | Browser verification of schedule and pinned statistics. |
| `data/projects/2d708adafb32.json` | Isolated saved verification design and preferences. |

Browser testing also generated `Schedule_and_metrics_demo_Design_1_schedule.csv` and `.xlsx` in the user's Downloads folder. Backend source and dependency files were unchanged.

## Remaining limitations

- The schedule is scoped to the active design/preview and building instances. It is not a general object hierarchy or cross-design combined schedule. Plot/context/terrain/parking-ramp objects are not rows.
- Typical layouts repeat over each mass. Floor quantities and core-space counts inherit that approximation. There is no custom unit schedule or per-floor room editing.
- Pin scope is always the complete design; individual pins cannot yet filter floors or select/visualize contributing geometry. Pin choices are project preferences rather than geometry undo entries.
- Large high-storey models can generate many facade descriptors during schedule refresh; large-project responsiveness is not guaranteed. Full rows are exported; horizontal scrolling is needed for a narrow table viewport.
- Other CAD, semantic IFC, layout, parking, authority-compliance, simulation and deployment limitations remain as documented in the preceding reports. This increment does not claim full Spacio parity.
