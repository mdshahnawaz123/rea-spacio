# REA Spacio: code audit and product direction

5 November 2026. Read-only application review; no application source or user projects changed.

## Verdict

REA Spacio is a substantial local architectural concept-design prototype, with a credible path to a specialist feasibility product. Its strongest future is a trustworthy CAD-to-feasibility workspace for architects and developer teams, initially tailored to a narrow Dubai/UAE project type. It is not yet ready to be presented as a secure multi-tenant SaaS, an approval engine or a replacement for detailed BIM authoring.

The next investment should be reliability and product focus, followed by a controlled office pilot. Continuing to add isolated features without acceptance gates will increase maintenance faster than product confidence. This assessment is technical judgment, not proof of market demand, revenue or a guaranteed business outcome.

## Audit coverage and evidence

Reviewed the current architecture, persistence/security boundary, AI paths, geometry/layout pipeline, CAD/dependencies, analyses, viewer/drawings/exports, current gap ledger and earlier audit/fix reports. Inventoried and hashed application JavaScript, root Python and test sources in AUDIT_SOURCE_MANIFEST_2026-11-05.json. Current first-party JavaScript inventory: 66 files, 15,042 lines; app.js alone: 5,716 lines, about 38% of those lines.

Reran all 66 JavaScript suites, application source syntax checks and all 16 discovered Python backend tests: all passed. The reported disk-quota warning was deliberately injected by the recovery test, not evidence of a full real disk. Backend tests use temporary project directories and mocked cloud responses. No paid AI calls or models were used. Direct, non-persistent validator probes confirmed that malformed corePlan/doorPlan objects and invalid stair settings are accepted by the server validator.

This is a codebase-wide architecture/risk audit with targeted source review and executable probes. It is not a claim that every line, user workflow, saved project or hostile input has been independently verified. No fresh browser walkthrough, load test, external BIM round trip or engineering benchmark was performed. Earlier browser reports are historical evidence only. Test counts are regression coverage, not a quality score or certification.

## Architecture and existing value

Browser ES modules provide modelling and calculations; Three.js handles the 3D view, Leaflet site maps, Clipper polygon operations, SheetJS spreadsheet output and rhino3dm interchange. These are vendored dependencies listed in THIRD_PARTY.txt rather than a normal package-manager build. Python's standard-library threaded server supplies project JSON storage, revision history, recovery, map/weather proxies and integrations.

The main calculation pipeline in web/js/metrics.js combines building floor layouts, quantities, parking, feasibility and checks. There are already reusable domain modules for buildings, curves, cores, doors, stairs, parking and roof candidates. This separation is worth preserving. The recent residential floor-cache defect demonstrates why every derived quantity must use the same floor-specific model revision.

Working supported scope includes site/CAD setup, parametric massing and alternatives, curved and L/U/courtyard forms, floor overrides, rigid groups/templates/arrays, generated units/cores/corridors, parking, GFA/GIA/NIA and feasibility, drawings and several exports. Recent stairs have configurable dimensions/directions, concept plates, slab cuts, optional flat-roof extension and limited overhead screening. These are useful capabilities, though each has documented limits.

## Findings in priority order

### A1 — Shared deployment lacks identity and project permissions: release blocker

Evidence: server.py Handler project routes and _allowed_request around line 494; run_lan.bat. Origin/host protection, revision conflicts, atomic replacement and recovery are positive controls. They do not identify the user or enforce project ownership. LAN exposure requires explicit insecure opt-in but remains unauthenticated.

Action: retain loopback use for now. Before any shared release, add authenticated sessions, project membership/roles on every data route, HTTPS, audit events, backup restore drills, quotas and migration/rollback procedures. Keep AI permissions separate from project editing permissions.

### A2 — Nested project validation is incomplete: high priority, reproduced

Evidence: server.py _validate_project_document around line 141. Non-persistent calls returned None (accepted) for corePlan='invalid', doorPlan='invalid', and a core with stairSettings.width=0 and unsupported stairDirection. UI-side core validation is stronger, so imported or API-created documents can bypass those assumptions. Acceptance alone is confirmed; exact reopen behavior for each malformed case was not browser-tested.

Action: introduce a versioned, complete persisted-project schema with bounded counts, valid nested types, coordinate/topology limits and a recoverable import report. Validate on both import and server save. Test accepted document -> save -> reopen -> edit -> export, including deliberately malformed nested objects. Preserve valid legacy migrations.

### A3 — AI integration has two inconsistent boundaries: high priority

Evidence: ai_adapters.py versus server.py around lines 977–1344. Both keep keys server-side, and cloud routes are disabled by default. However, the advice module describes an advisory-only boundary, while server routes also support redraw/chat geometry actions. The local ComfyUI render branch executes before the cloud enable guard. This means disabling cloud AI does not disable all AI activity. Existing local rendering code was observed, not installed or executed during this audit.

The future Claude advice adapter sets a Bearer Authorization header but omits the x-api-key header used by the server's Claude route. This is an implementation inconsistency requiring a provider-contract test; live authentication was not exercised. The server provider path also accepts a client-selected model and uses unbounded response reads, unlike the bounded/no-redirect advice adapter.

Action: consolidate adapters, use separate explicit enable flags for cloud and local rendering, allowlist models, cap request/response sizes and spend, require per-project consent and validate structured proposals deterministically before commit. Keep AI optional; the geometry engine should remain usable without it. Test the real outgoing request contract with mocks, not only response parsing.

### A4 — UI orchestration is a maintenance bottleneck: high priority

Evidence: web/js/app.js has 5,716 lines and mixes inspector rendering, design commands, AI UI, analyses and workflow coordination. Several sizeable layout/generation modules coexist.

Action: extract by workflow incrementally: site/import, building commands, parking, analyses, export, AI. Keep a stable command/Undo boundary and one canonical design revision. Do not perform a wholesale framework rewrite. Add a repeatable test/syntax/import check command and a supported dependency/update manifest.

### A5 — Geometry is deterministic but precision and engineering scope are limited

Evidence: web/js/poly.js uses integer clipping at 1 mm; new stair checks require explicit numerical tolerances. Geometry tests are valuable but are largely authored against this implementation. Parking connectivity and rigid-body screens do not establish steering dynamics, complete access or headroom. Stair plates do not establish enclosed, guarded or accessible circulation.

Action: add externally derived reference fixtures for rotated, curved, holed and near-degenerate geometry; large survey coordinates; narrow gaps; and damaged CAD. Establish supported coordinate/size limits and benchmark large models. Keep engineering assumptions visible and distinguish fit, review-required and verified results.

### A6 — BIM handoff needs independent acceptance

Evidence: exports.js calls assertIFC, but ifc-validate.js explicitly states that it is not a full EXPRESS/MVD validator. Semantic facade openings exist; stairs/ramps/dormer windows and georeferencing remain gaps. Stair mesh exports and the existing IFC core representation can differ.

Action: define a supported export contract, test with an independent IFC parser and at least one receiving BIM application, check placements, units, areas, openings and element identities, and record unsupported objects. An export download alone is not successful BIM handoff.

### A7 — Analyses and Dubai checks need benchmark/provenance work

Evidence: sim/energy.js describes an hourly single-zone model; wind.worker.js describes a two-dimensional flow estimate. model.js labels Dubai values as concept assumptions; checks.js leaves authority review pending. These labels are appropriate. They must remain clear in presentations and exports.

Action: validate each analysis against reference cases before promising professional accuracy. Store each rule's source, edition, applicability, plot exceptions and reviewer. A configurable number is not evidence of a currently applicable Dubai requirement. No regulatory rule correctness was certified in this audit.

### A8 — Dependency and integration delivery is not yet self-contained

Evidence: THIRD_PARTY.txt, web/vendor, external DWG conversion route, Expo bridge and ComfyUI route. Vendor files support offline UI startup, but maps, climate, conversion and integrations have availability and licensing obligations. Live provider behavior is not proven by mocked tests.

Action: document supported versions, checksums/licenses and update policy; add an integration health screen and deterministic fallback/error behavior. Separate optional external tools from the minimum installation. No dependency vulnerability scan was performed, so no CVE-free claim is made.

## What has improved since the earlier audits

Current tests and code show prior fixes for basic malformed plots, hostile parking markup, residential non-rectangular fallback, preserved parking after temporary overlap, utility/easement checks and floor-specific core caching. These should not be repeated as unfixed findings simply because an older report listed them. Residual validation and independent verification gaps remain as described above.

## Recommended future

Position the product as: import a site/CAD plot, test three buildable concepts, inspect units/parking/area/financial assumptions, compare alternatives and hand off a traceable concept package. Keep the audience initially to architects and development feasibility teams. Select one project archetype with real users, such as a residential mid-rise, instead of attempting every typology at once.

Spacio publicly positions itself around early design/feasibility and labels some checks/drawings as beta or coming soon (https://spacio.ai/). That supports focusing on this workflow category; it does not establish REA feature parity or a market forecast. REA needs its own value proposition: reliable local calculation, transparent regional assumptions and a reviewable handoff. Do not make cloning every Spacio feature the release criterion.

### Gate 1 — Trustworthy local pilot

Complete nested schema/import validation and adapter policy cleanup; establish deterministic geometry/quantity fixtures and save/reopen/Undo/export browser acceptance. A pilot case should trace one revision through alternatives, schedule, parking, drawings and export without conflicting totals. Add backup/restore evidence. Exit only when the whole selected workflow is repeatable on representative plots.

### Gate 2 — Architect-reviewed feasibility package

Pilot with a small group of practising architects/developer analysts on real, permissioned projects. Compare calculated areas, unit yield, parking, routes and feasibility assumptions with manually checked references. Log time saved, corrections required, unsupported inputs and repeat use. Finish stairs/lifts/roof assemblies needed by the selected archetype before expanding typologies.

### Gate 3 — Validated handoff and shared office use

Independently validate the export contract, then add identity/permissions and operational controls. Choose local-first office deployment or hosted SaaS explicitly; JSON plus process-local locks is suitable for a limited local tool, not evidence of a multi-process/cloud persistence design. Introduce transactional storage and job management when that deployment requires them.

### Gate 4 — Commercial expansion

Only after repeat pilot use demonstrates value: refine onboarding, support, licensing and paid packaging. Expand CAD formats, regions, collaboration and analyses according to actual user demand. Add optional AI for explanation and bounded proposals after deterministic acceptance and cost controls are reliable. Revenue, price and delivery dates require user research and team estimates; this audit cannot justify numerical forecasts.

## Bottom-line recommendation

Continue the application, but switch the development target from feature accumulation to a dependable end-to-end feasibility product. The technical foundation justifies a controlled pilot. Secure commercial deployment and authority-grade outputs require additional work. Highest next priorities: nested schema validation, a single explicit AI policy boundary, browser acceptance tests and independent geometry/BIM checks. Roof/lift detail should progress against the selected pilot archetype, rather than as disconnected additions.
