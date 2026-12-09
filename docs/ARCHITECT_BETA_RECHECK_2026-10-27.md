# Independent architect-beta recheck

Date: 27 October 2026. Current files reviewed after the release-readiness prompt.

## Decision

The previous critical startup defect is fixed. The tested local modelling/save/export path now works in the actual browser. This supports progressing toward a supervised local architect pilot after addressing the remaining persistence and product-truthfulness issues below. It does not establish public-release, hosted/team, engineering or statutory readiness.

## Independently verified

- **142 syntax checks passed**, covering application modules, workers, HTML inline scripts and test files (`python tests/check_syntax.py`).
- **52/52 JavaScript regression suites passed** (`node tests/run_all_mjs.js`). The runner now returns a failing exit status when suites fail.
- **14/14 isolated Python tests passed**; output saved in `beta-recheck-backend-2026-10-27.txt`. This includes malformed-document, history rotation, recovery failure and restore/conflict checks. The separate real Expo integration was excluded. Provider calls and local-GPU status were mocked.
- Opened an independent loopback audit server on port 8789 with temporary storage and a synthetic 30 × 25 m, eight-storey residential building. Existing user projects were not used or altered; cloud AI was disabled.
- Browser loaded the correct project name and rendered the building. GFA was **6,000 m²**, consistent with 30 × 25 × 8. Displayed GIA was 5,653 m².
- Used the visible Inspector and a native numeric-input edit to reach ten storeys: GFA changed to **7,500 m²** and GIA to 7,066 m². No uncaught browser errors were reported.
- Undo returned to eight storeys and **6,000 m²**; autosave reached **Saved**. Reload retained the correct project and original quantities.
- Downloaded IFC through the actual export button. Local subset validation reported valid, including eight storeys, 32 walls, 288 windows and linked openings. This is explicitly not full EXPRESS/MVD or receiving-application validation.
- Browser screenshot: `beta-workspace-recheck-2026-10-27.png`.

## Previous release blockers

| Item | Recheck status |
|---|---|
| Main app syntax/startup failure | Fixed; syntax and browser startup verified |
| Automatic fictional context insertion | Removed from startup; missing buildings initialize to an empty array |
| Hard-coded quota figures/countdown | Removed from the reviewed workspace/dashboard presentation |
| Dashboard Tracer/other misleading pills | Removed from the visible launch navigation; unused handler code remains |
| Local URL described as remote sharing | Improved: Copy Local Project Link and machine-only message |
| Customer-facing identity | Main dashboard/workspace now use REA and beta labelling; some old strings remain |
| Test-runner failure status | Fixed in the module-suite runner |
| General LAN/public hosting | Still unsupported; insecure mode requires deliberate opt-in, and identity/TLS/project permissions are absent |

## Remaining issues

### 1. High: browser silently force-overwrites on a save conflict

`web/js/app.js:147` onward handles HTTP 409 by reading the current version, setting `S.version`, and calling `save(true)` automatically. Thus the server's optimistic concurrency check can be bypassed by the standard UI without asking the user which version to keep.

This is confirmed by source inspection, not a two-browser conflict reproduction in this run. It directly contradicts the documented choose-which-version workflow. Require an explicit conflict decision; preserve both local and server copies and do not automatically overwrite a colleague's intervening changes. Add a browser-level conflict regression.

### 2. Medium: recovery degradation is not surfaced by the browser

The backend exposes `recovery_degraded` and `warning`, and its tests exercise these responses. The app save handler reads only the returned version and shows Saved; it does not inspect those warning fields.

Required outcome: clearly distinguish successful current-document persistence from failed recovery snapshot protection. Surface a persistent actionable warning without falsely reporting that the current document was lost. Test the response through the UI.

### 3. Medium: Shared with me and Trash still imply unsupported workflows

`web/index.html:940` onward implements Shared with me by filtering projects with alternatives, not by permissions or sharing identity. The Trash filter always returns an empty list, although deleted project files can exist in the server trash directory.

Required outcome: hide/disable shared-project navigation in the single-user beta or implement honest semantics. Implement a usable trash/restore flow or clearly explain the supported recovery procedure. Do not imply that an empty UI tab proves no deleted files exist.

### 4. Medium: AI data-transfer documentation is still incomplete

README now acknowledges enabled cloud transfer, an improvement. However, its description says plot boundary coordinates and feasibility metrics are transmitted strictly to the configured provider. The active chat request at `app.js:4030` onward additionally includes the user's message, conversation history and a viewport snapshot (`image_b64`). Gemini is also a configured provider but omitted from that paragraph's example of valid keys.

Required outcome: document the actual payload categories and provider selection, including images and chat history; make the enablement/data-transfer notice understandable before a user submits a client project to AI. No real cloud call was made in this recheck.

### 5. Product/handoff claims still exceed verified scope

- Export drawer says models go directly into Revit, while independent receiving-application verification remains pending. Use wording such as concept IFC export for review/import until an actual supported round trip is demonstrated.
- IFC GlobalIds still regenerate via random IDs on each export. Document this limitation and implement stable identities before promising model-update coordination.
- Some render/error strings still mention Spacio AI. Finish the visible REA naming cleanup; internal CSS/class names need not be changed merely for branding.
- Detailed stairs, engineering swept paths, full access/egress checks, independent environmental benchmarks and authority-rule provenance remain outside the established evidence.

## Limits of this recheck

This was a focused regression and live browser smoke review, not a complete click-through of all tools. It did not independently validate every typology, every drawing, Rhino round trips, full IFC schema conformance, performance at large scale, accessibility, public security or architect adoption. The supplied standalone browser test was inspected; this run used the available browser-control interface for actual UI interactions instead of that script's internal-state mutation approach.

## Next recommendation

Fix conflict handling and visible recovery warnings first; remove misleading shared/trash states and finish AI-transfer/export wording. Then conduct a supervised local pilot with permitted test projects and several architects, measuring task completion, time saved, quantity accuracy, export cleanup and repeat use. Keep general LAN/public hosting and engineering/compliance claims on hold.

No application source was changed during this review. The temporary audit server is shut down after testing. The downloaded IFC is synthetic verification output, not a client project.
