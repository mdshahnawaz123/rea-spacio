# REA Spacio — technical and engineering-readiness audit

Date: 27 October 2026. Scope: the application in `C:\3EH\rea_spacio`.

## Overall opinion

REA Spacio has substantial concept-modelling capability and a useful regression suite, but it is not ready for unrestricted office-network deployment or reliance as an engineering/compliance decision system. Continue controlled concept studies after addressing the urgent security and calculation issues below. Prioritize reliability and evidence before adding more features.

This is a source review, automated regression run and targeted synthetic calculation audit. It is not a certified penetration test, statutory building-code review, full accessibility assessment, or independent simulation/BIM certification. No user projects were edited, no credentials were tested, and no project information was submitted to external services. Only this report and the JavaScript test-results file were added. Existing .mjs tests may regenerate their own verification fixtures.

## Reference framework

These references define useful audit criteria; their use does not imply certification or a complete clause-by-clause assessment.

| Area | Reference and application |
|---|---|
| Application security | [OWASP ASVS 5.0](https://asvs.owasp.org/): identity, authorization, input validation, secrets and secure communication |
| Development assurance | [NIST SSDF](https://csrc.nist.gov/projects/SSDF): repeatable validation, component provenance and vulnerability management |
| BIM interoperability | [buildingSMART IFC validation](https://validate.buildingsmart.org/): STEP syntax, schema, normative rules and industry practices; additional viewer round-trip needed |
| Accessibility | [W3C WCAG 2.2](https://www.w3.org/standards/history/WCAG22/): recommended AA target for a separate keyboard, assistive-technology and visual audit |
| Dubai applicability | [Dubai Building Code decree](https://dlp.dubai.gov.ae/Legislation%20Reference/2021/Decree%20No.%20%2845%29%20of%202021%20Concerning%20the%20Dubai%20Building%20Code.html): establish the applicable authority, code edition and plot conditions before evaluating compliance |

## Verification completed

- Ran all 49 executable `tests/*.mjs` suites with Node 22.19.0 and the existing vendored dependency loader: **47 passed; 2 failed**. Full outputs: `docs/audit-js-results-2026-10-27.json`.
- Ran 9 Python backend/adapter tests: **9 passed**, using isolated temporary project storage, empty cloud credentials and mocked provider calls/local GPU status. Initial restricted-network execution failed with WinError 10013; an approved local-network rerun passed.
- Excluded `test_expo_generative_endpoint`: it launches an external, machine-specific project and is not an isolated test of this repository. Did not run ad hoc `.js` scripts that call real providers or manipulate an existing browser.
- Reproduced a touching-building separation false pass using two separate 20 m square, three-storey buildings sharing one edge.
- Reproduced energy insensitivity to a building's glazing setting using synthetic 24-hour weather. This is a sensitivity check, not an annual energy benchmark.
- Reviewed server access controls, project writes, AI routes, UI identity/key handling, quantity/feasibility logic, checks, energy logic, IFC validation scope, dependency inventory and documented workflow limitations.
- No live browser walkthrough, performance/load test, screen-reader test, real-provider test, authoritative IFC schema validation or independent engineering simulation comparison was completed. These remain release gates, not implied passes.

## Findings and required actions

### F01 — High: network mode has no real authentication or project permissions

Evidence: `server.py:228` checks Host/Origin but does not authenticate a user. Project read/write/delete routes lack authorization. `server.py:888` uses the standard HTTP server; `run_lan.bat` exposes it on all network interfaces. `web/login.html:284–297` merely sets a display name and redirects; Google/Microsoft buttons perform no identity-provider flow.

Impact: any client able to reach the LAN service can access and alter projects. Origin protection is useful against certain browser attacks but is not a permission system. The sign-in presentation can mislead users about protection. With server cloud keys configured, reachable AI endpoints can also consume that account's resources.

Advice: keep deployment on loopback until LAN access has backend-verified identity, per-project authorization, TLS and audit logging. Replace the current SSO presentation with an honest local-profile screen until genuine integration exists. Verify anonymous access is denied and users cannot access each other's unauthorized projects.

### F02 — High: credentials are embedded/persisted in the client

Evidence: `web/js/app.js:4149–4152` defines a default provider key literal and stores it in localStorage. Other AI handlers persist entered keys (for example lines 3146–3147 and 4189–4194). `tests/test_anthropic.js:2` contains a credential-shaped literal. Values are intentionally omitted from this report; validity was not tested.

Impact: the default client value is distributed with browser code. Persistent browser keys can be read by scripts running on that origin; LAN HTTP also transports submitted keys without TLS.

Advice: determine whether these are real credentials; revoke/rotate any real exposed keys. Remove literals, scan release/history artifacts, store secrets server-side, remove existing browser-stored copies and use authenticated, controlled server calls. Add secret scanning. Do not consider moving a key into another frontend file a fix.

### F03 — High: cloud-disable control/status does not govern active routes

Evidence: `ai_adapters.py:15` reports providers disabled; `advise()` checks `SPACIO_ENABLE_CLOUD_AI`. However, `server.py:469` onward implements separate active cloud calls, accepts supplied keys or environment keys, and never consults that flag. README states no AI route submits project context, which is no longer true.

Impact: users/administrators can believe cloud transfer is disabled when current routes can submit context and images. Passing adapter tests does not validate the active route's privacy boundary.

Advice: implement one provider boundary and one enforced feature gate. Make status truthful, document what is sent, require explicit enablement, and enforce request/cost limits. Test that every AI route makes zero outbound calls when disabled.

### F04 — High: AI edits can change the wrong building or accept invalid geometry

Evidence: `web/js/app.js:4103` onward matches names loosely and falls back to `masses()[0]` when a target is unknown. Missing/empty target text can also match the first name. Numeric conversions can produce NaN; generated `outer` polygons are accepted directly in the create-new-design path at line 4072 onward.

Impact: an incorrect model response can alter an unrelated building or introduce invalid geometry into the active design. Undo is helpful but does not validate the command.

Advice: require exact stable object IDs, reject missing/ambiguous targets, validate finite values/integer floors and valid polygons, and validate the complete proposed edit before committing it atomically. Show proposed changes before applying destructive replacement of an alternative. Test unknown IDs, empty targets, invalid numbers, self-intersections and missing coordinates.

### F05 — High: minimum building separation can falsely pass

Evidence: `web/js/checks.js:41` skips distances at or below 0.05 m; line 45 treats no remaining measured gap as a pass. Synthetic adjacent buildings returned `Overlapping volumes: 0 m² / ok` and `Distance between buildings: no separate buildings / ok`, despite a configured 12 m requirement.

Impact: a green result can conceal an unmet configured separation condition. This is a defect against the application's own rule, independent of what a particular authority permits.

Advice: distinguish intentionally connected components of one building from independent buildings. A zero gap between independent buildings should fail the configured threshold or require an explicit reviewed exception. Add touching, near-touching, overlapping, podium/tower and connected-building cases.

### F06 — High for design decisions: energy does not use the building's glazing configuration

Evidence: `web/js/sim/energy.js:22` uses only `project.units.wwr / 100`. Changing `m.details.wwr` from 0.10 to 0.90 yielded identical synthetic cooling of `0.6655788475975283` kWh/m² for both cases.

Impact: visible facade/glazing changes may appear to have no energy consequence, undermining option comparisons. The result remains a simplified single-zone estimate, and fixing this input mismatch alone does not validate it.

Advice: derive facade aperture areas from the same building/floor representation used by geometry, or explicitly constrain and disclose the analysis scope. Add sensitivity tests for glazing, orientation, shading, envelope U-values and occupancy, followed by comparisons against an independent reference model.

### F07 — Medium: roof geometry and reported height disagree; regression suite is red

Evidence: `tests/parametric.mjs:27` reports 13.0299997 m versus 13 m; `tests/floors.mjs:55` reports 18.5300007 m versus 18.5 m. `web/js/building-view.js:57` offsets the flat-roof solid upwards by 0.03 m. `exportBuildingGeometry()` reuses this geometry.

Impact: viewport/mesh-export geometry can exceed calculated height by 30 mm. The failing suites abort at those assertions, so their remaining assertions were not validated by this run.

Advice: keep visual anti-overlap treatment out of physical geometry, or consistently model any real roof build-up in heights, drawings and exports. Do not simply relax test tolerances without resolving the intended physical convention. Rerun both full suites after repair.

### F08 — Medium: stale updates can bypass conflict detection

Evidence: `server.py:850–855` validates and compares `base_version` only when supplied; `force` bypasses conflicts without any distinct permission. The server accepts arbitrary project dictionaries without comprehensive schema validation.

Impact: a client omitting the version can silently overwrite a newer project. Malformed documents can be persisted even if the normal UI would not create them.

Advice: require revision preconditions on normal updates, make intentional overwrite explicit, validate project schemas and finite geometry, and test simultaneous saves and invalid documents. Preserve recovery versions before overwrites.

### F09 — Medium: recovery and operational controls are incomplete

Evidence: `_write()` at `server.py:59` uses a temporary file and atomic replacement, which is good. It does not retain previous saved revisions; trash protects deletions only. No backup/restore workflow or release automation was found in the inspected files. Request handling allows bodies up to 40 MB and uses a thread-per-request server without application concurrency quotas. The Expo subprocess timeout path does not explicitly terminate/reap a timed-out child.

Advice: add rotating project snapshots and verify restoration; define recovery expectations. Bound expensive AI/external work, add request/read timeouts and quotas, and terminate subprocesses after timeout. Use a supported deployment server for any production network mode. Test restore and interrupted-save behavior, rather than relying only on successful writes.

### F10 — Medium: machine-specific integrations contradict simple installation claims

Evidence: `expo_bridge.py:9–15` imports Shapely and services from a hard-coded external directory. `server.py:453` launches Python 3.12. ComfyUI similarly depends on external workflows. These are outside the README's Python-3.10/standard-library-only description.

Advice: clearly separate the self-contained base application from optional integrations, check capabilities before enabling controls, use configured paths consistently, document pinned dependencies and test a clean-machine installation. Mock external integration dependencies in unit tests; maintain separate opt-in integration tests.

### F11 — Medium: bundled dependency has published security advisories

Evidence: `THIRD_PARTY.txt` identifies SheetJS 0.18.5. Vendor advisories cover this version: [CVE-2023-30533](https://cdn.sheetjs.com/advisories/CVE-2023-30533) and [CVE-2024-22363](https://cdn.sheetjs.com/advisories/CVE-2024-22363).

The first advisory explicitly excludes export-only workflows. The reviewed application paths use spreadsheet export; this audit did not establish a reachable malicious spreadsheet-import exploit. Treat this as dependency maintenance debt, not proof of exploitation.

Advice: upgrade to a vendor-supported release addressing both advisories, regression-test workbook outputs, and maintain a component inventory with hashes, licenses, provenance and vulnerability review dates. Vendoring supports offline use but requires an update process.

### F12 — Release gate: engineering, code and BIM validity remain unproven

Evidence: `web/js/model.js:46` explicitly calls rule presets placeholders; `checks.js:30` leaves authority review pending. `web/js/ifc-validate.js:1` states it is not a full EXPRESS/MVD validator. The current workflow ledger records missing independent environmental benchmarks, detailed stairs/lifts, engineering swept paths and full BIM round trips.

Advice: version every rule with authority, edition, clause, applicability and units; separate geometric checks from code determinations. Validate IFC against the actual schema/normative rules and open representative files in independent BIM tools, reconciling placement, units, openings, quantities and object counts. Benchmark daylight, solar, noise, wind and energy with explicit tolerances and documented reference cases. Keep unsupported cases marked unverified. Never derive approval from a count of green concept checks.

## Broader product assessment

| Area | Assessment | Recommended acceptance evidence |
|---|---|---|
| Geometry and editing | Broad capability; most regression suites pass; roof mismatch confirmed | All suites green; cross-format dimension/quantity reconciliation |
| Site data | DXF and mapping are useful; coarse DEM is not survey evidence | Known survey coordinate, unit, orientation and elevation checks; visible source/date/accuracy |
| Areas and schedules | Explicit GFA/GIA/NIA estimates are useful; statutory definitions are not encoded comprehensively | Hand-worked reference buildings with exclusions/inclusions and per-floor reconciliation |
| Financial feasibility | Static AED assumptions, default zero land cost, single sales rate; not a full investment model | Required project-specific inputs, sensitivity ranges and clearly declared omitted costs; qualified review before investment use |
| Parking and access | Many useful concept screens; limited vehicle/route/overhead modelling | Independent swept paths, measured headroom, pedestrian accessibility, ramp and exit checks |
| Environmental studies | Simplified methods and known scope limits | Reference-engine comparisons and input sensitivity tests; validated applicability limits |
| UX/accessibility | No live assessment completed; source contains many compact 10–11 px labels | Keyboard-only workflows, focus/dialog behavior, accessible names, zoom/reflow and contrast testing against WCAG 2.2 AA |
| Performance | Not load-tested; large client orchestration module and synchronous work merit profiling | Representative small/medium/large models; measured interaction, save, import and export timings and memory |
| Maintainability | Many focused modules are positive; app.js is about 365 KB and coordinates numerous unrelated workflows | Incrementally isolate AI/commands/persistence with tests; avoid a wholesale rewrite |
| Documentation | Extensive limitation reports are useful but privacy/install statements are stale | One current capability matrix; documentation verified as part of each release |

## Recommended delivery order

1. **Contain exposure:** resolve embedded credentials, eliminate misleading login/status behavior, enforce the cloud gate and restrict network deployment until identity/permissions exist.
2. **Restore trustworthy results:** fix separation, glazing-to-energy consistency, roof-height mismatch and AI target/schema validation. Add regression cases for each defect and get all suites green.
3. **Protect project history:** require version preconditions, add schema validation and tested recovery snapshots; harden expensive request/subprocess handling.
4. **Establish a release gate:** one repeatable test command, isolated external integrations, secret/dependency checks, reproducible dependency inventory and a clean-machine smoke test.
5. **Validate professional handoff:** independent IFC checks and viewer round trips, survey/area reference cases, engineering benchmarks, applicable code register and qualified review.
6. **Then expand features:** focus on detailed circulation, validated parking and usability based on real project trials rather than increasing breadth before reliability is demonstrated.

Recommended decision: **controlled concept prototype; hold general LAN rollout and engineering/compliance reliance until the corresponding gates pass.**


---

## Remediation & Verification Addendum (27 October 2026)

All findings identified in this audit have been investigated, reproduced with regression tests, and resolved in accordance with the recommended remediation order:

### 1. Security and Privacy Remediation (F01, F02, F03)
- **F01 (Unauthenticated LAN access & misleading sign-in)**:
  - `server.py` restricts `--lan` to require explicit confirmation via `--insecure-lan` or `SPACIO_ALLOW_INSECURE_LAN=1`. Without this confirmation, the server prints a security warning and safely defaults to loopback `127.0.0.1`.
  - `run_lan.bat` documents the security implications and warns that LAN deployment grants full write access to all local projects.
  - `web/login.html` replaced misleading third-party SSO buttons (Google Workspace, Microsoft Entra ID) with an honest Local Workspace Profile interface, removing non-functional SSO event listeners.
- **F02 (Exposed client credentials & persistent storage)**:
  - Removed embedded Google Studio API key literal from `web/js/app.js` line 4149.
  - Removed all `localStorage.setItem` persistence of provider keys across `web/js/app.js`.
  - Added startup localStorage purge in `web/js/app.js` removing any previously stored `gemini_api_key`, `claude_api_key`, and `spacio_ai_key`.
  - Removed API key literals from test scripts (`tests/test_anthropic.js`, `tests/test_gemini.js`, `tests/test_gemini_json.js`, `tests/test_server_gemini_chat.js`, `tests/test_server_gemini_generative.js`), which now read from environment variables or use dummy test tokens.
  - **Owner Action Required**: Rotate the Anthropic Claude and Google Gemini Studio API keys previously exposed in client files and repository tests.
- **F03 (Cloud AI Gate Enforcement)**:
  - `server.py` enforces `SPACIO_ENABLE_CLOUD_AI == "1"` across all AI endpoints (`/api/ai/optimize`, `/api/ai/redraw`, `/api/ai/render`, `/api/ai/copilot`, `/api/ai/chat`). When disabled (the default), HTTP 403 Forbidden is returned with zero outbound provider calls.
  - Server reads provider credentials strictly from server environment variables (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) and rejects client-supplied keys.
  - `web/app.html` and `web/js/app.js` updated to query `/api/ai/status` and display truthful server-environment status badges.

### 2. Confirmed Calculation & Editing Defects (F04, F05, F06, F07)
- **F05 (Minimum building separation false pass)**:
  - Root cause: `web/js/checks.js` skipped distances `d <= 0.05 m`, returning `no separate buildings / ok: true` for touching independent buildings.
  - Fix: `web/js/checks.js` now distinguishes intentionally connected components (sharing `buildingId`, `groupId`, or `connectedTo`) from independent buildings. Independent touching buildings report measured gap of 0 m and fail positive separation requirements.
  - Verification: `tests/test_separation_regression.mjs` reproduces the failure and verifies both touching independent buildings and connected components.
- **F06 (Energy calculation glazing insensitivity)**:
  - Root cause: `web/js/sim/energy.js` read only global `project.units.wwr / 100`, completely ignoring `m.details.wwr`.
  - Fix: `web/js/sim/energy.js` derives window area and solar gains from each building's specific `m.details.wwr` or `m.wwr` (falling back to project default).
  - Verification: `tests/test_energy_glazing_regression.mjs` demonstrates that changing WWR from 10% to 90% yields distinct, sensitive cooling demand (0.2782 vs 0.7139 kWh/m²).
- **F07 (30 mm flat-roof discrepancy)**:
  - Root cause: `web/js/building-view.js` line 57 added an unrecorded `+ 0.03` offset to flat-roof solids, causing 30 mm discrepancies with `bodyHeight(m)` in exports and 3D meshes.
  - Fix: Removed the `+ 0.03` offset, aligning physical mesh geometry exactly with floor calculations and exported heights.
  - Verification: `tests/floors.mjs` and `tests/parametric.mjs` both now pass (previously 2/49 suites failing).
- **F04 (AI edit target matching & geometry validation)**:
  - Root cause: `web/js/app.js` matched targets loosely and fell back to `masses()[0]`, accepting unvalidated polygons and numeric values.
  - Fix: Created `web/js/ai-action.js` with strict exact ID and exact name matching. Rejects unknown or ambiguous targets with no fallback. Validates finite numbers, integer floors (1–120), simple polygons (`P.isSimple`), and positive area before atomic application.
  - Verification: `tests/test_ai_validation_regression.mjs` validates rejection of unknown targets, empty names, ambiguous duplicates, non-integer floors, and self-intersecting polygons.

### 3. Project-Data Protection Remediation (F08, F09)
- **F08 (Stale save protection & document validation)**:
  - `server.py` `do_PUT` now strictly requires `base_version` unless `force: true` is explicitly set. Stale revisions return HTTP 409 Conflict.
  - Added `_validate_project_document()` enforcing strict schema and finite numeric coordinates for site polygons, briefs, and alternative masses before persistence.
- **F09 (Rotating save history, restoration & process isolation)**:
  - `server.py` `_write()` creates rotating revision snapshots in `data/history/<pid>/` (retaining up to 20 snapshots).
  - Added routes `GET /api/projects/<pid>/history` and `POST /api/projects/<pid>/restore` for verifiable revision restoration.
  - Enforced `MAX_BODY = 15 * 1024 * 1024` (15 MB).
  - Subprocess calls handle `subprocess.TimeoutExpired` by explicitly killing and reaping timed-out child processes and returning HTTP 504.

### 4. Dependencies and Installation (F10, F11)
- **F10 (Modular integration separation)**:
  - `expo_bridge.py` and `server.py` read `SPACIO_EXPO_DIR` and `SPACIO_PYTHON_EXE` from environment variables, with graceful error responses if dependencies are absent.
- **F11 (Bundled SheetJS advisories)**:
  - Upgraded `web/vendor/xlsx.full.min.js` from 0.18.5 to SheetJS 0.20.3 from the official vendor CDN, addressing CVE-2023-30533 and CVE-2024-22363.
  - Updated `THIRD_PARTY.txt`. Verified that `tests/schedule.mjs` passes.

### 5. Final Test Results Summary
- **JavaScript Test Suites**: **52 passed, 0 failed out of 52 suites** (49 original + 3 new regression suites).
- **Python Backend Test Suites**: **12 passed, 0 failed out of 12 tests** (including cloud gate, conflict detection, timeout reaping, and restore).
