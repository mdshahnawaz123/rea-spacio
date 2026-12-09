# Spacio and REA verification

26 October 2026, Dubai time. Requested reference: [the user's Spacio sketch](https://app.spacio.ai/teams/930a48d9-1257-4eda-a220-001736119c02/projects/23880752-1e90-49d1-8443-c13f087a09c0/sketches/6b0d013f-4cd6-43ca-9f9d-75131de60d2c). Requested investigation tool: [morluto/rea](https://github.com/morluto/rea).

## Conclusion

The covered local application workflows pass the checks below. **This is not confirmation that every Spacio feature has been reproduced, every external workflow works, or the design meets all approval conditions.** Live Spacio UI inspection and actual REA static analysis were both performed, with their scopes kept separate.

| Verification | Result |
| --- | --- |
| JavaScript regression suites | 16 passed |
| Backend tests | 5 passed |
| Application/simulation JavaScript syntax | Passed |
| REA sidebar navigation | All 11 panels opened with matching headings |
| Captured local browser console errors during panel sweep | None observed |
| Retained IFC subset samples | 6 passed; not full schema/MVD validation |
| Current home-access demo | 19 homes, zero detached homes on all six floors, ground entry connected |
| REA static application inspection | 38 files inventoried; 37 parsed; 1 skipped by analyzer resource failure |
| Direct REA/CDP capture of authenticated Spacio sketch | Not performed: no existing browser debugging port available |

## Actual use of the requested REA tool

A cached `rea-agents` installation was found at `C:/npm-cache/_npx/9b9809298fe40d2c/node_modules/rea-agents`, and its CLI reported **6.7.0**. No installation, agent registration or dependency change was needed. Its static analyzer was run on `C:/3EH/rea_spacio/web/js`, first with eight selected sources and then with the entire directory, including simulation modules. Vendor libraries, the Python backend and Spacio's server/source code were outside that static scope.

The complete inventory contains 38 JavaScript files. REA reports 37 parsed files, no invalid UTF-8 files, no reported parse failures, no integrity contradictions and 618 static findings. Findings are observations, not 618 software defects. `layout.js` was skipped because REA's analyzer hit `Maximum call stack size exceeded`. A focused retry with the existing Node 24.22.1 runtime and larger requested parent stack hit the same analyzer limitation. Node syntax and the actual layout/geometry regression suites pass independently.

The graph's coverage is partial, and bounded semantic output is truncated at the configured limits. Dynamic properties/calls and unresolved relationships remain unknown. This is static reconstruction evidence, not runtime equivalence proof. The original evidence retains those limitations.

The initial invocation failed when the tool could not access its generated temporary source file. Setting temporary-file paths to a project-local directory allowed the analysis to complete. This was a tool-execution issue; application source was not changed to accommodate it.

REA's [website-observation documentation](https://github.com/morluto/rea/blob/main/docs/browser-observation.md) describes passive inspection through a user-owned Chrome-family debugging connection. A read-only process check found no existing explicit debugging port, so the current authenticated in-app browser was inspected through the available browser controls instead. No new debugging port, browser security setting, authentication transfer or account connection was introduced. **Do not describe the live Spacio observations below as an REA/CDP capture.** A GitHub integration was suggested before the exact repository was identified; it was not installed or connected and was unnecessary for running the cached CLI.

## Live Spacio observations

The authenticated sketch loads its 3D building scene, BuildingInstance selection, shared building-type library, street-section library and pinned figures. The library shows a twelve-storey residential type with one placement and a one-storey type not placed in this sketch. The unplaced-type message is a state indication, not an application error. No captured console errors were observed in the inspected tab.

The property hierarchy exposes BuildingInstance, Building, Roof, Story, Space, Aperture, Balcony, Wall and Core. The aperture panel again showed sill 0.60 m, width 1.30 m, height 1.80 m, opacity 0.75, depth 0.50, frame color #5c5c5c and dormer-side/top controls. The core panel showed dimensions, access type, ground access side, direction, spacing, parking access and flat-roof access controls. Screenshot: [live aperture panel](spacio-verification-current.png).

No Spacio geometry or property values were changed. Creating/editing/importing/exporting every Spacio object, backend behavior, billing and account administration were not exercised. Observed UI controls do not establish that every option's resulting geometry works.

## Local runtime and design status

Site, Brief, Design, Building, Objects, Schedule, Analyse, Checks, Drawings, Compare and Export all opened with the expected headings. This navigation sweep did not run every environmental study or every export format. It found no captured application-console errors.

The current [home-access demo](http://127.0.0.1:8779/app.html?p=f2712188f91d) shows nineteen homes, six fragment merges, zero access-adjacency failures, no unsupported/outside core envelopes, no disconnected corridors and connected ground entry. The target-GFA check still fails because the demonstration is smaller than the project target. Authority/plot conditions remain unreviewed. These are project/design checks, not evidence of a broken application.

The sixteen JavaScript suites cover CAD/DXF geometry and plot handling, building creation, curves and shape presets, building paths, floor overrides, unit programming, manual/automatic access, home repair, hierarchy, schedules, autosave and supported export behavior. Backend tests cover project lifecycle/conflict handling, request security, disabled AI defaults, adapter contracts, sanitized errors and status responses that do not expose keys. Live OpenAI/Claude API requests were not made.

Six retained IFC examples—straight, curved, courtyard, browser aperture, browser automatic-access and home repair—pass the existing subset checker. Independent BIM round trips, full EXPRESS/MVD validation, every viewer/importer and all external data services remain unverified.

## Remaining feature gaps

Roof apertures/dormers; parking/basement and roof access; corridor-to-door routing; detailed stairs/lifts; complete building-instance arrays; per-floor facade appearance; Spacio-style face extrusion/splitting and numeric interaction; richer asset imports and hierarchy; and independent analysis/approval validation remain pending. The current application is not a complete Spacio clone.

## Files created by this verification

- `docs/verification/rea-static.json`, `rea-static-errors.txt`: first selected-source evidence and progress log.
- `docs/verification/rea-static-all.json`, `rea-static-all-progress.txt`: full-directory static evidence and progress log.
- `docs/verification/rea-layout.json`, `rea-layout-progress.txt`: focused retry evidence and progress log, retaining the limitation.
- `docs/verification/rea-summary.json`: compact scope/results/limitations summary.
- `docs/verification/ifc-audit.jsonl`: six IFC subset-check results.
- `docs/verification/rea-temp/`: project-local temporary analysis directory.
- `docs/spacio-verification-current.png`: reference-panel screenshot.
- This report.

No production source, project definition, backend setting, credential, installed package or local AI model changed during this verification.
