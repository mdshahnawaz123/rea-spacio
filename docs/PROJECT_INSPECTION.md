> Later Building-generator changes, measurements, tests and file manifest are recorded in [PARAMETRIC_BUILDING.md](PARAMETRIC_BUILDING.md). The limitations below describe the earlier inspection baseline where superseded.

# REA Spacio inspection and implementation report

Reviewed 24 October 2026. This is an independent local concept-design application. No MPD code, service, database, or integration was found in the project. No packages, local models, Qwen, or Ollama were installed. Existing project data and vendored libraries were preserved.

## Architecture and existing functionality

The application was already a substantial Siteform prototype, not an empty project. It has no npm build system, Python package dependencies, test runner configuration, authentication service, or database. Python 3.10+ serves static browser ES modules and JSON APIs. Geometry, layout and feasibility execute in the browser; the backend stores projects and proxies geographic/weather services. This boundary is retained.

| Area | Files | Existing capability / constraints |
|---|---|---|
| Entry and UI | `web/index.html`, `web/app.html`, `web/css/app.css`, `web/js/app.js`, `util.js` | Project list, sidebar workflow, shared state, autosave, alternative tabs, undo/redo, comparison, dialogs. Controller is a large single module. |
| Model | `model.js` | Defaults, programme, unit mix, parking, rule presets, backward-compatible upgrade. |
| Geometry | `poly.js`, `sitecalc.js` | Rings with holes, Clipper boolean operations/offsets at 1 mm precision, rotated bounding rectangles, edge roles and setbacks. Only the largest disconnected buildable island is retained. |
| CAD / map | `geo.js`, `sitemap.js`, `dxf.js` | ASCII DXF closed polylines, local metric/geographic conversion, OSM context, Leaflet plot drawing, DXF writer. No native DWG parser. Raster images are underlays, not automatically detected boundaries. |
| Massing | `generate.js`, `scene.js` | Six typologies; Three.js extrusions; drawing, moving, corner/face editing, storeys, stacking, snapping, orbit/plan/street views. Geometry is deterministic; object IDs are random identifiers. |
| Layouts | `layout.js`, `parking.js` | Typical cores, corridors, facade units, unit mix, repeated floors; basement bays, aisles, ramp and cores. These are geometric concept layouts, not detailed architectural plans. |
| Quantities / checks | `metrics.js`, `checks.js` | GFA, NIA, FAR, coverage, height, units, parking demand and basement counts; editable planning/fire/environment assumptions. |
| Terrain | `terrain.js` | Elevation grid interpolation, balanced platform, sampled cut/fill and marching-square contours. |
| Analysis | `sim/sun.js`, `analysis.js`, `climate.js`, `energy.js`, `wind.worker.js` | Solar position, ray/BVH daylight, sun hours, views, clear-sky radiation, CRTN noise, 2D wind, hourly single-zone energy using cached ERA5 weather. All remain screening estimates. |
| Drawings / exports | `drawings.js`, `exports.js` | A3 SVG sheets, basement and grouped floor plans, elevations/sections, DXF, IFC4, OBJ, dotBIM, XLSX, Rhino 3DM and image exports. |
| Backend | `server.py`, launch scripts, `data/` | Python threaded HTTP server, atomic JSON replacement, version conflicts, duplication/trash, presence, Nominatim/Overpass/Open-Meteo proxies and climate cache. LAN mode is trusted-office sharing, without login or authorization. |

```mermaid
flowchart LR
  CAD[DXF / map / rectangle] --> Site[Metric plot and setbacks]
  Site --> Mass[Three concepts / six typologies / direct editing]
  Mass --> Layout[Typical floors and parking]
  Layout --> Metrics[Areas and deterministic feasibility]
  Metrics --> Check[Configurable concept checks]
  Metrics --> Output[Comparison / drawings / exports]
  Store[Python JSON storage] <--> Mass
  Future[Disabled server cloud adapters] -. advisory text only .-> Mass
```

### Dependencies

All remain vendored: Three.js r160, three-mesh-bvh 0.7.8, Clipper JS 6.4.2, Leaflet 1.9.4, SheetJS CE 0.18.5, rhino3dm 8.4.0 and its WASM. Versions/licenses are recorded in `THIRD_PARTY.txt`. Internet services are OSM tiles, Nominatim, Overpass, and Open-Meteo elevation/archive. Runtime requires Python only; tests additionally use an existing Node 22 runtime. No dependency upgrade or independent vulnerability/license audit was performed.

## Errors found and fixes

- DXF previously guessed millimetres from polygon area, mis-scaling large metre plots and small millimetre plots. It now reads INSUNITS or requires an explicit unit override; metre, millimetre, centimetre, foot, inch and kilometre headers are handled.
- Legacy POLYLINE headers were counted as vertices. Only VERTEX records are now read. Block definitions are excluded; curved/mesh/3D entities are rejected instead of silently flattened into incorrect plots. Invalid, self-intersecting and degenerate boundary candidates are rejected. Multiple candidates are presented for selection, named plot layers first, with retained units and original offset.
- Same-elevation mass overlaps were skipped by separation checks. A separate overlap failure now catches them. Stacked volumes remain valid.
- Zero or negative parking dimensions could cause unbounded iteration. Parking validates positive finite dimensions; the Brief rejects invalid dimensions and fractional storey counts.
- Rule changes could reuse cached layouts or apparently current environmental results. The layout cache now includes the complete rule object, and analysis signatures include the site, rules, energy and analysis settings.
- Missing GIA and financial feasibility are now supplied as explicitly labelled concept estimates.
- Empty/incomplete studies could display all-pass/Compliant labels. Options now say concept checks only and the dashboard counts pending checks. Authority review always remains pending, even after entering a reference.
- Autosave could clear the dirty flag after an edit made during an earlier request. A revision check now schedules another save. Loading a selected server version clears the old dirty state.
- Batch alternative creation now retains each preview and its summary, not just the last active alternative.
- Viewer rebuilds disposed geometries but accumulated materials. Rebuilt scene groups now also dispose materials. Corner editing now protects courtyard holes as face editing already did.
- Backend array JSON bodies, malformed weather years, non-finite coordinates, unordered OSM bounds and invalid version values now return validation errors. Cross-origin/cross-site access and nonlocal Host headers in default loopback mode are blocked; response headers prevent MIME sniffing.

## Implemented workflow

1. Site: draw a metric rectangle/map plot or import an ASCII DXF. Confirm drawing units and select the detected boundary.
2. Brief: set planning envelope, setbacks, programme, unit mix, parking, custom rule thresholds, wall allowance and AED cost/value assumptions. Record the applicable plot approval/code reference.
3. Design: generate point tower, courtyard and parallel-slab concepts. Preview each, add individually or save the batch. All six pre-existing typologies remain available through Explore all six typologies. Existing alternatives are not replaced.
4. Edit: select a mass; change storeys/floor height/use or move/push faces/corners in the viewer. Quantities, parking and costs recompute. Homes and Plan view expose the typical floor. Existing drawings include basement parking.
5. Compare and export: compare GFA, GIA, NIA, cost and surplus across alternatives. Excel summary includes the new quantities; level GFA respects the configured parking inclusion. Drawing cover sheets include GIA.

### Calculation definitions

- Gross built area = sum of footprint area excluding holes times storeys for all modelled above-ground masses.
- Concept GFA = gross area of non-parking masses + above-ground parking gross area times configured inclusion percentage. Default 100% preserves previous results. Basements are excluded from this GFA.
- GIA estimate = gross built area times (1 - external wall allowance / 100). Default wall allowance 3%. This is an allowance, not measured internal wall geometry or a statutory DM area definition.
- NIA = generated layout net areas times floors. A check flags NIA exceeding the GIA allowance estimate. Legacy efficiency remains NIA / GFA.
- FAR = concept GFA / plot area. Coverage = union of projected footprints / plot area. Open plot percentage is the complement of that coverage.
- Parking demand retains residential mix/visitor, office/retail area and hotel-key rates. Basements = ceiling of unmet demand divided by generated bays per basement. Above-ground parking capacity is still an area-based estimate.
- Basement cost area = basement region area times required levels; an impossible parking layout produces unavailable costs, not a zero-cost result.
- Construction = gross built area times above-ground rate + basement area times basement rate.
- Development cost = construction times (1 + soft percentage + contingency percentage) + land cost.
- Sales estimate = non-parking NIA times assumed sale rate. Surplus = sales - development cost; margin = surplus / sales; break-even rate = development cost / non-parking NIA.
- AED rates are illustrative editable inputs, not market research or a valuation. Finance, tax, transactions, phasing, operating income and time-value calculations are excluded.

### Dubai Municipality scope

Existing adjustable FAR, coverage, height, floor count, setbacks, separation, corridor, travel, basement and parking-rate assumptions are retained. New adjustable minimum open plot percentage, bay width/length and aisle width are checked against geometry settings. Their defaults are concept assumptions, not a verified code schedule. No claim of full DBC, Civil Defence or accessibility certification is made.

Official sources consulted: [DM building publications](https://www.dm.gov.ae/municipality-business/building-publications/) and [Dubai Building Code decree](https://dlp.dubai.gov.ae/Legislation%20Reference/2021/Decree%20No.%20%2845%29%20of%202021%20Concerning%20the%20Dubai%20Building%20Code.html). These establish the authority/code context; numerical project thresholds still require the actual applicable code edition, plot conditions and professional review.

## Future cloud boundary

`ai_adapters.py` prepares fixed-HTTPS OpenAI Responses and Claude Messages adapters, with environment-only keys and explicitly configured models, output bounds, timeouts, redirect refusal, sanitized errors and text-only advisory output. OpenAI storage is disabled in the request. `SPACIO_ENABLE_CLOUD_AI` defaults off. `/api/ai/status` returns only configuration booleans and `enabled: false`, because no advice route is exposed. No API call was made and no real key was requested or used.

Before exposing advice as an interactive feature, add authenticated authorization, user consent to transmit chosen context, request/rate/spend limits, and deployment secret management. The current backend function is a prepared adapter, not a public AI feature.

Sources: [OpenAI authentication](https://developers.openai.com/api/reference/overview), [Claude Messages](https://platform.claude.com/docs/en/api/messages/create), [Claude authentication](https://platform.claude.com/docs/en/manage-claude/authentication). `.env.example` documents environment variables; the standard-library server does not auto-load dotenv files.

## Verification

Passed:

- `node --experimental-default-type=module tests/geometry.mjs`: DXF unit conversions, missing units and overrides, candidate ranking, legacy vertices, curved rejection, known rectangle quantities, feasibility arithmetic, repeatability, stacking/overlaps, parking GFA inclusion, project upgrades, six retained typologies and three-concept selection, basement bay containment, SVG/DXF drawing generation and rule-sensitive signatures.
- `node --experimental-default-type=module tests/autosave.mjs`: actual application save function, delayed request, with and without a concurrent edit.
- `python -m unittest discover -s tests -v`: five tests covering storage CRUD/duplicate/presence/conflicts, bad requests/origin/Host restrictions, safe status, disabled adapters and mocked provider contracts/error redaction. Run outside the network sandbox so isolated temporary loopback servers are reachable. Tests do not alter real project data or contact providers.
- Python compilation and syntax checks of every application JavaScript module.
- Browser: millimetre DXF upload detected PLOT (8,800 m²) and BUILDING (100 m²), selected and applied the plot; new isolated project, three previews, batch saving, persistence after reload, storey edit with live quantity/cost changes, undo, Homes floor cut, Plan view, comparison and editable Brief assumptions. Browser console errors: none during the verified flow.

The first loopback browser/test attempts were blocked by sandbox networking. Approved execution outside the network sandbox resolved it. This was not an application failure.

Not independently certified/tested in this change: real CAD files from the user, native DWG conversion, external geographic/weather availability, authoritative environmental accuracy, downstream IFC/3DM round-trip validation, large-project stress, multiple simultaneous real collaborators and production access security.

## Modified and added files

| File | Change |
|---|---|
| `.gitignore` | Keep tests trackable; ignore secret environment files while allowing the example. |
| `.env.example` | Server-only future provider configuration instructions. |
| `server.py` | Request/security/body/version/geographic validation and safe adapter status. |
| `ai_adapters.py` | Disabled backend cloud advice adapters. |
| `web/index.html` | REA Spacio name and escaped thumbnail attributes. |
| `web/app.html` | REA Spacio shell name. |
| `web/js/app.js` | Three/batch concept flow, CAD selection/units/provenance, Brief fields, GIA and feasibility dashboard/comparison, validation, pending labels and save-race fix. |
| `web/js/model.js` | Migrated feasibility/authority defaults and extra configurable concept thresholds. |
| `web/js/geo.js` | Unit-aware ASCII DXF boundary detection and candidate reporting. |
| `web/js/metrics.js` | Gross/GIA/GFA accounting, feasibility, cache and analysis signatures. |
| `web/js/feasibility.js` | Deterministic assumptions and AED calculations. |
| `web/js/checks.js` | Overlaps, area reconciliation, parking dimensions, open plot and authority-review status. |
| `web/js/parking.js` | Guard invalid bay/aisle dimensions. |
| `web/js/scene.js` | Dispose rebuilt materials and protect holes during vertex edits. |
| `web/js/exports.js` | New Excel summary quantities and consistent level GFA. |
| `web/js/drawings.js` | GIA estimate on the cover. |
| `tests/geometry.mjs` | Geometry/CAD/quantity/layout/drawing regression suite. |
| `tests/autosave.mjs` | In-flight edit regression. |
| `tests/test_backend.py` | Backend and mocked provider regressions. |
| `README.md` | Updated workflow, assumptions, tests and report link. |
| `docs/comparison-preview.png` | Browser verification screenshot. |
| `docs/PROJECT_INSPECTION.md` | This inspection, formulas, verification and file manifest. |

Runtime verification also created `data/projects/58d07ea66597.json`, named Spacio workflow verification, containing three disposable sample alternatives on the default 110 × 80 m rectangle (also verified through a synthetic millimetre DXF import). The pre-existing project and climate cache were not modified. Python compilation creates ignored `__pycache__` files.

## Remaining limitations and next increments

- ASCII DXF straight closed polylines only. No direct DWG/binary DXF, block INSERT transforms, arc tessellation, PDF/raster boundary inference or OCR. Export a flattened straight-polyline DXF from CAD. No local AI is installed.
- GIA is an allowance estimate. GFA exclusions beyond above-ground parking, balconies/terraces/services, wall thickness, basements and authority-specific measurement need a later explicit area schedule. Overlapping masses are flagged, but totals remain the sum until corrected.
- Typical layouts repeat over each mass; there is no room/door/window detailing, structural grid, MEP routing, route-based egress solver or detailed accessibility certification. Travel is a straight-line screening estimate. Core sizing is heuristic.
- Basement parking reserves a geometric ramp but does not prove vehicle turning, aisle/ramp connectivity, slope/headroom, accessible/EV/loading requirements or structural clearance. Above-ground parking uses an area capacity estimate. Required basements can exceed the configured maximum and then fail checks; costs still show that required scenario.
- Three concepts may miss target/limits or fail to fit unusual/narrow plots. They are alternatives, not an optimizer guaranteeing a feasible scheme. Mixed uses favor the dominant residential/office use plus retail rather than exactly satisfying every requested programme share.
- No production authentication, role controls, TLS deployment, durable database, audit logging, rate limiting or full imported-project schema validation. Default loopback is appropriate for local work; trusted LAN sharing remains an existing optional mode. Do not expose it directly to the public internet.
- Vendored dependencies were preserved. Environment analyses remain the existing approximations; daylight thresholds and fire checks are not approvals. Rule provenance is a free-text project reference, not a versioned regulation library.
- The application controller remains large. A subsequent scoped step can separate project persistence and UI panels after the current behavior is covered by broader browser regression tests.
