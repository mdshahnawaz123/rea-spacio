# Industry readiness work, 2026-12-08

Follows the gap review against Hektar and Spacio (project note "Industry Readiness against Hektar and Spacio").

| Gap | Done | Where |
|---|---|---|
| 1. Proof against real projects | In-app "Against approved figures" (Studio → Checks) and the batch tool `tools/validate-approved.mjs`; approved figures stay in `data/` | docs/VALIDATION.md |
| 2. Automatic site setup | GIS plot import (GeoJSON, KML; WGS 84, Dubai Local TM, UTM 39N/40N) filling FAR, GFA, height, storeys (G+n), coverage and setbacks; map coordinates corrected to the WGS 84 ellipsoid (about 0.5% plot-area error before) | web/js/plot-import.js |
| 3. Permit-grade IFC | Internal party, corridor and core walls, indicative columns, element types, materials, Qto base quantities; IfcOpenShell finds no schema errors, and every element's geometry builds | web/js/ifc-walls.js, tests/ifc-walls.mjs |
| 4. Simulations that stand up | Benchmarks against NOAA/Meeus (sun) and BRE 209 (VSC); sun declination replaced (up to 0.4° drift before); clock time shown | docs/SIMULATION_BENCHMARKS.md |
| 8. Courtyard daylight | BRE 25° screen across courtyards and between bars in the fixed-size homes options | web/js/module-fit.js |

Not done here:
- 5. Hosting and sign-in: the owner's decision, against the local-only rule.
- 6. Several people editing at once.
- 7. Onboarding videos and Arabic.
- 8. Point-tower corner homes; carbon factors for glass and aluminium (need a cited source).

Screens: docs/screens_industry/.
