# REA Spacio — full application release audit

**Date:** 28 October 2026, Asia/Dubai.  
**Conclusion:** **Do not approve a public release or professional design sign-off.** The application is suitable for continued internal prototype evaluation on loopback with disposable or backed-up projects. A supervised architect pilot should follow the high-priority fixes below.

This is a broad source and functional audit, not a security certification, authority approval, structural assessment or proof of every possible execution path. No application source was changed during this review. Audit scripts, synthetic fixtures, evidence and this report were added under `docs/`. Browser/backend probes used temporary project storage; normal user projects were not edited.

## Scope and verification

The inventory covers 71 first-party files: 62 JavaScript modules, three Python modules, three HTML entry points and three stylesheets. Review covered server routes and persistence, local profile/security boundaries, CAD import and coordinate handling, generators, model upgrades, live metrics/checks, editing/undo, floor layouts, parking/access, environmental analysis, schedules, export writers and test infrastructure. Targeted manual inspection and independent probes concentrated on cross-module correctness and trust boundaries; automated suites exercise the wider geometry/building subsystems. This does not mean every line was manually proven correct.

Files changed externally during the audit. CAD HATCH support and floor-plan improvements supersede several findings in the 27 October report. The residential generator, workflow and app also changed while checks were running. Findings below use the later independent probes where available, including the new preservation/export code. The browser comparison screenshot records an earlier intermediate generator; it is not a screenshot of the final generator calculations. Test totals refer to the latest completed runs, not a guarantee about subsequent edits. Source hashes are recorded in `full-audit-source-manifest-2026-10-28.json`.

| Verification | Result and scope |
|---|---|
| Syntax checks | **149 passed**, repeated after the generator changes |
| JavaScript suites, latest completed run | **53 passed, 0 failed**. An intermediate run had 52 passes and one failure at `tests/residential_workflow.mjs:72` (`optCourt.counts.homes >= 15`) while files were changing; the final rerun passed. Independent audit probes still reproduce the defects below. |
| Isolated backend tests | **15 passed**. Real Expo subprocess integration excluded; cloud/provider/GPU calls disabled or mocked as appropriate. Expected simulated disk-quota recovery warning occurred. |
| Backend security probes | Invalid Host and cross-origin writes return **403**; cloud AI disabled returns **403**. Project read without credentials returns **200**, as expected for this unauthenticated local server. |
| Browser smoke | Disposable project opens; direct residential toolbar opens; generation displays three options and preserves an unrelated existing alternative; normal tested workflow had no console errors. Building selector/floor tabs are present. |
| Adversarial browser probes | Inert HTML supplied through a numeric project field becomes page markup. A server-accepted empty plot crashes application startup. |
| Actual original CAD | Original converted masterplan now returns parcel **27B348 / MP_MSCP**, area **37,710.6251 m²**, and attached utility HATCH **26117A**. Original ingestion failure is now resolved in this tested file. |
| Fresh export smoke | Synthetic IFC and 3D DXF generated. IFC passes the application's facade/subset validator and contains 40 spaces. No full external EXPRESS/MVD or receiving-application validation was performed. |
| Independent probes | Reproduced inconsistent quantities, ignored exclusions, optimizer setback bypass, residual floor geometry defects, parking/access defects, incomplete undo and asynchronous analysis attribution. |

## High-priority findings

### F01 — Shared/public deployment has no user or project authorization

**Evidence:** `server.py:392`, `server.py:429`, `server.py:613`, `server.py:1245`, `server.py:1289`; `web/login.html:245`; `run_lan.bat`.

Host/origin checks protect the loopback service from several browser attack paths, but they are not user authentication. There is no authenticated identity, membership or ownership check on project read/write/delete/history routes. The local profile is explicitly local-only. A direct request without credentials can retrieve the synthetic project. When LAN mode is explicitly enabled, every reachable client can access projects. This is an intentional local-product limitation and a blocker for a shared SaaS or office release.

**Required:** Decide the deployment model. Keep the desktop version loopback-only; before shared hosting, implement authenticated sessions, authorization on every project/recovery/export route and a hardened HTTPS deployment boundary. Do not present a local profile as a secure account.

### F02 — Stored HTML injection through unvalidated numeric fields

**Evidence:** `web/js/app.js:630` interpolates numeric values directly into an HTML attribute; the server validator at `server.py:113` does not validate rules/parking/feasibility comprehensively.

**Reproduction:** POST a synthetic project whose `rules.noise_limit` is `"><span id="audit-html-marker">AUDIT HTML MARKER</span><input value="`. Creation returns **201**. Open Engineering Studio → Brief: the marker is rendered as actual markup. Only harmless markup was used; JavaScript execution was not attempted. The same sink creates an XSS risk if executable event attributes are supplied. Imported/shared projects must be treated as untrusted.

**Required:** Validate complete project schemas and numeric ranges on import/API boundaries; encode every attribute value or construct controls through DOM properties. Add regression tests proving markup stays inert. A content security policy is additional defence, not a replacement for correct encoding.

### F03 — Accepted projects can crash on reopening

**Evidence:** `server.py:113`, `web/js/model.js:107`, `web/js/sitecalc.js:13`.

**Reproduction:** Project `{name:'Audit invalid empty plot',site:{plot:[]}}` is accepted with **201**. Opening it produces `TypeError: Cannot read properties of undefined (reading '0')` in `edgeRoles`, during startup. Direct validation also accepts a self-intersecting plot, a negative floor height, malformed front-edge metadata and enormous finite coordinates. These cases are not fully covered by existing schema tests.

**Required:** Define a versioned schema for the complete persisted model, including nested building/access/parking data, topology and computational limits. Reject invalid imports before saving; provide a recoverable error when an existing project cannot load. Test API acceptance followed by real application reopening.

### F04 — Multiple models disagree about the same residential option

**Evidence:** `web/js/residential-generator.js`, `web/js/floor-plans.js`, `web/js/metrics.js:68`, `web/js/residential-workflow.js:231`.

**Latest independent reproduction:** actual parcel geometry, actual utility polygon, requested **10 homes / 6 storeys**:

| Option | Residential comparison count | Main design calculation | Floor-plan generator total |
|---|---:|---:|---:|
| Courtyard | 35 | 84 | 35 |
| Pavilions | 23 | 48 | 23 |
| Perimeter | 35 | 84 | 35 |

The newer generator reconciles its own count with the apartment viewer, but the main layout engine still partitions different homes. It also exceeds the requested target. All three options report surface parking capacity while main metrics report **zero surface bays** and calculate an additional basement. Their GFA agrees; their programme and parking do not. This affects schedules, parking demand, feasibility and IFC spaces.

**Required:** Use a canonical set of actual units, cores, circulation and parking objects across the workspace and residential workflow. Clearly distinguish requested targets from achieved yield. Derive every quantity/export from the same revision, rather than independently regenerating layouts.

### F05 — Main buildable/check/edit path ignores imported utility exclusions

**Evidence:** `web/js/sitecalc.js:28`, `web/js/metrics.js:70`, `web/js/checks.js`.

**Reproduction:** Place a 200 m² building wholly inside a recorded utility corridor. Main checks report setbacks **OK / inside**, contain no utility/easement check, and retain **1,360 m²** of corridor inside the buildable region. The residential generator can subtract constraints initially; that protection does not carry through the main editor and checks.

**Required:** Normalize constraints in the shared site model and apply them to every generator, edit validation, parking engine, check and export. Any post-generation edit into an exclusion must invalidate the design immediately.

### F06 — AI candidate optimization bypasses setback geometry

**Evidence:** `web/js/app.js:3286–3306`.

`buildable()` returns `{region,roles,ring}`, but the optimizer tests `trialB.length` and falls back to the entire plot. Its `compliant` flag considers only FAR, coverage and storeys.

**Reproduction:** Using that exact context construction on the default plot generates U, L and slab options with approximately **677.26, 1,108 and 817.76 m²** outside setbacks respectively. They can still meet the optimizer's restricted definition of compliance.

**Required:** Use `trialB.region` and shared deterministic checks. Never rank a boundary/constraint-violating option as compliant. Test candidate generation itself, not just AI response validation.

### F07 — Floor-plan fitting and net-area labels remain incorrect

**Evidence:** `web/js/floor-plans.js:15–87`, `web/js/floor-plans.js:255–319`.

Improvements verified: oriented dimensions now handle rotation; strongly nonrectangular footprints and first-shape holes are rejected; typical drawings now display the declared 2/4/6 units; balconies are excluded from the reported net sum. These replace earlier defects.

Remaining issues: the rectangularity threshold still accepts a notched **785 m²** footprint and draws an **810 m²** rectangle across its missing corner. Additional disconnected shapes are not fitted as one consistent layout. The renderer scales rooms to double width for a two-unit layout or two-thirds width for six units, but retains the unscaled net-area labels. Stairs/cores are drawn before opaque apartment regions, which can obscure their intrusions. Independent room/core containment, overlap and accessible-route checks are absent; daylight and dual-stair booleans remain assigned true.

**Required:** Generate explicit final unit/room/core geometry first, subtract reservations, validate it against the actual footprint and calculate final polygon areas. Support articulated buildings properly or reject them accurately. Derive route/exit/daylight statuses from evidence.

### F08 — New parking placement still counts inaccessible or partly external stalls

**Evidence:** `web/js/residential-generator.js:143–216`.

The newer parking method is an improvement over a pure area proxy, but accepts stalls with only **90%** of their area in the parking region, does not validate a complete aisle/entry route, and returns counts without persistent stall/aisle polygons for drawing/export. It also uses area-based fallback counts and assigns accessible/EV counts without modelling their required geometry or consistently respecting toggles.

**Reproduction:** A **100 × 7 m** strip is labelled `geometrically_placed` with **38 bays**, although a 5.5 m stall plus the stated 6 m aisle cannot fit across its width. The aisle is assumed rather than checked.

**Required:** Validate full stall and aisle containment, entry connectivity, special-bay geometry and allocation totals. Store the actual objects. Keep estimates visibly unverified throughout comparisons and exports.

### F09 — Regeneration selection and undo are incomplete

**Evidence:** `web/js/residential-workflow.js:275–325`, `web/js/app.js:93–97`.

The late workflow revision now preserves edited generated alternatives by appending versioned IDs; an independent edit-marker probe confirms this improvement. However, generation results, comparison IDs and preferred selection still retain the original IDs. After appending `01-courtyard-v2`, selection remains `01-courtyard`, so regeneration can activate/show the old design rather than the new one. Undo snapshots contain alternatives/masses but omit site geometry, CAD metadata, workflow state and the active alternative ID.

**Reproduction of undo source:** snapshot baseline alternative, generate/select a new alternative and change the plot, then undo. Only the original alternative returns, but the active ID still points to the removed generated alternative and the changed plot remains. The workspace can consequently show no active design.

**Required:** Unique generation identities, explicit replacement and an atomic undo transaction containing all affected state. Verify undo/redo across changed parcels, generated designs and subsequent edits.

### F10 — Concept-sheet export crashes, and CAD export omits generated site content

**Evidence:** `web/js/residential-workflow.js:24–45`, `:266–312`, `:501–550`.

The late revision adds workflow restoration and prioritizes live masses, fixing part of the earlier persistence problem. Independent calls to the latest implementation still reproduce two export failures: `exportConceptSheet()` throws **`H is not a function`** because its height constant shadows the imported HTML-escaping function; layered DXF includes `REA_HOMES` but omits `REA_PARKING` and `REA_GARDEN`. Live alternatives do not contain the parking/garden regions the export reads. Their cached counts/checks also are not consistently recomputed after edits, and persisted workflow options contain summaries rather than complete generated geometry.

**Required:** Fix the name collision, persist canonical site content and calculate outputs from the current selected revision. Restore all required geometry, not only summaries. Reject or explain unsupported exports instead of silently substituting another option. Test edit → save → reopen → export and inspect all expected layers, quantities and geometries.

### F11 — Asynchronous studies can be attached to the wrong design as fresh results

**Evidence:** `web/js/app.js:1192–1258`.

The study captures geometry before an `await`, but stores results with `S.altId` and `S.hash` read at completion. An independent VM probe executing the original `runAnalysis` function starts on `original/original-hash`, switches state during the await, and records the old result against `different-alternative/different-geometry-hash`. Existing stale-result checks then see the new hash and can treat the result as current.

**Required:** Capture immutable project/alternative/revision identity at launch, use immutable inputs, and discard or mark stale on completion if anything relevant changed. Test switching alternatives and editing while each long study runs.

## Further confirmed limitations

**F12 — Daylight ignores per-building glazing changes.** `web/js/sim/analysis.js:194` uses the global WWR; `unitReceptors` does not pass effective facade glazing. In a controlled clear-sky receptor probe, changing receptor WWR from 10% to 90% leaves ADF identical at **3.18535%**. Energy now reads building glazing, but daylight does not. Use the effective building/floor/window geometry or label the global assumption prominently.

**F13 — CAD precision and export georeferencing require explicit treatment.** The new source HATCH imports, but its polygon differs from the independent source-derived utility by about **7.68 m²**. In the tested generated options, actual utility overlap stayed below **0.002 m²**, so this audit does not treat that sample as a placement failure. Establish a documented chord tolerance and preserve loops/holes correctly. Parsing the 43.7 MB original DXF took roughly **5 seconds in Node**; browser-scale performance and limits remain to be benchmarked. Fresh IFC ignores `site.cadReference.sourceOrigin` and contains no map conversion; CAD-origin projects need a documented local-to-source transform in exports. The IFC name writer also substitutes non-ASCII characters with `?`.

**F14 — Several UI labels overstate the implemented action.** For example, `web/js/app.js:5129–5138` calls ArcGIS/Carto basemap modes but only changes the scene background colour. Distinguish imagery-provider integration from appearance settings. The earlier CAD fallback for unrecognized file types also adds a preset bar while announcing imported geometry (`app.js:5109–5110`). Unsupported formats should be rejected rather than represented as successful import.

## What is working and worth preserving

- Loopback-by-default startup, explicit LAN opt-in, Host/origin protections and disabled-by-default cloud AI.
- Server-side provider credentials and sanitized adapter errors; normal profile text does not promise authentication.
- Atomic project-file replacement, optimistic version conflicts, rotating history, recoverable trash and visible degraded-backup status. Backend tests exercise these paths.
- Extensive deterministic geometry/building functionality: parametric editing, curved outlines, floor overrides, templates, roofs/openings, access coordination, parking variants, schedules and multiple model exporters. Passing suites provide useful regression protection, although they are not certification.
- Correct source parcel discovery in the latest parser, attached HATCH exclusion, and near-zero utility overlap for the tested generated options.

## Release work that still needs separate verification

These are **untested release requirements**, not additional claims of reproduced vulnerabilities:

- Multiuser load, sustained large-model performance, browser/GPU memory, upload/conversion concurrency and resource limits. The threaded server has no application-level job quota or cloud-spend controls.
- An independently restored backup after actual disk/process failure; the current tests simulate selected failure paths. Same-disk rotating history is not an off-machine backup strategy.
- External IFC schema validation and round trips in the architects' target CAD/BIM applications, including coordinates, names, floors, openings and quantities.
- Independent validation datasets for daylight, wind, energy, noise and terrain. Existing simplifications should stay labelled as concept estimates.
- Keyboard-only and assistive-technology testing. Custom modal patterns need focus management and keyboard containment review; this audit does not assert WCAG conformance.
- Dependency vulnerability/licence review, repeatable release packaging, CI, privacy notices, application logging/monitoring and operational support.
- Supervised tasks completed by practising architects using real project briefs, with acceptance criteria for accuracy, editability and time saved.

## Recommended release gates

1. Resolve F02–F11 and maintain passing regression suites before accepting a supervised architect pilot. Preserve and rerun the independent reproductions; do not simply loosen assertions to obtain green tests.
2. Require consistent quantities and constraints across generation, editing, reopening and exports. Unsupported/unverified results must remain visibly so everywhere.
3. Resolve F01 and implement deployment hardening before shared/public hosting. Configure cloud integrations only after data-transmission and cost boundaries are explicit.
4. Complete the separate operational, interoperability, accessibility and architect-pilot checks above before a public release decision.

Security review framework: [OWASP ASVS 5.0.0](https://asvs.owasp.org/). This report is not a complete ASVS verification. Python explicitly states that [`http.server` is not recommended for production](https://docs.python.org/3/library/http.server.html). Accessibility acceptance should use [WCAG 2.2](https://www.w3.org/TR/WCAG22/), with actual testing rather than a checklist claim.

## Evidence and reproducibility

- `full-audit-probes-2026-10-28.mjs` and matching `.json`: geometry, quantities, original CAD, parking, optimizer, undo and study attribution.
- `full-audit-backend-2026-10-28.py` and `full-audit-backend-probes-2026-10-28.json`: temporary-storage backend/security/schema probes.
- `full-audit-browser-evidence-2026-10-28.json`: tested UI behavior and actual malformed-project console trace.
- `full-audit-comparison-2026-10-28.png`, `full-audit-floor-plan-2026-10-28.png`, `full-audit-invalid-project-2026-10-28.png`: browser captures. Comparison/floor captures precede the last generator revision and are labelled accordingly above.
- `full-audit-sample-2026-10-28.ifc` / `.dxf`: synthetic export smoke artifacts, not designs for submission.
- `full-audit-source-manifest-2026-10-28.json`: first-party source hashes for this review.

Audit browser tabs and the isolated loopback server were closed. Application and user project files were not modified by the audit.
