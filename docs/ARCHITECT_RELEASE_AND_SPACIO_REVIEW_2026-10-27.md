# Architect capability, public-release and Spacio comparison review

Reviewed 27 October 2026 against the current local files and Spacio's public website.

## Recommendation

**There is a credible product opportunity for early architectural feasibility, but do not publicly release the current build.** Its underlying modules cover a broad workflow, yet the current browser workspace fails to initialize. After restoring startup and completing the gates below, recruit a small supervised architect pilot. Demonstrate repeatable time savings, reliable quantities and usable exports before promising a general professional platform.

Potential adoption is a judgement about workflow fit, not measured demand. No independent architect user trial, willingness-to-pay study or retention evidence was supplied. A successful launch cannot be predicted from a feature inventory.

## What was actually checked

- Read current architecture/workflow documentation, server controls, app startup, user-facing controls, modelling/analysis/export boundaries and remediation reports.
- Ran all **52 JavaScript module regression suites: 52 passed**.
- Ran **14 isolated Python tests: 14 passed**. The live Expo integration test was excluded because it depends on a separate machine-specific project. GPU status was mocked and no real cloud-provider credentials were used.
- Checked syntax across `web/js` JavaScript files. **The main `app.js` failed**; other checked files did not report parser failures.
- Started a separate loopback-only server on port 8789 using temporary storage and one synthetic residential project. Existing user projects were not used or changed.
- Opened the dashboard and 3D workspace in the browser. Dashboard rendered and listed the synthetic project. Workspace remained a static shell, showing default text instead of the loaded project, with a browser syntax error.
- Read Spacio's homepage, architect, environmental-feature, developer, pricing and privacy pages. This assesses public positioning and published claims; it does not validate their algorithms, customer outcomes or private production application.

Evidence: `release-capability-js-results-2026-10-27.json`, `release-capability-python-results-2026-10-27.txt`, `release-syntax-failures-2026-10-27.json`, and `release-workspace-failure-2026-10-27.png`.

This is broad release due diligence, not an exhaustive click-through of every feature, a certification, or an independent engineering benchmark. The startup failure prevented end-to-end workspace testing. Source/module evidence below must not be read as proof every UI workflow currently works.

## Immediate release blockers

### 1. Main workspace does not start — critical

`web/js/app.js:4048` contains invalid JavaScript:

```text
rejectedError = Generative design rejected: ;
```

The surrounding AI-rejection block also contains other malformed strings. Both the browser and Node syntax checker report `SyntaxError: Unexpected identifier 'design'`. This prevents the module from loading and therefore prevents normal startup, modelling, saving and analysis handlers from initializing.

The browser displayed the static project name `Default (copy)` and zero metrics instead of the synthetic project. This is a public-release stop condition regardless of passing module tests.

Required gate: syntax-check all application and worker entries, then launch the actual browser app and verify project name, rendered geometry and metrics, plus console errors. Check HTML inline modules too. Add these checks to one release command that returns a failing exit status when any required check fails. `tests/run_all_mjs.js` currently prints failures without explicitly setting a nonzero exit status.

### 2. Sample context silently enters ordinary projects — high

`web/js/app.js:1730` fills an empty `site.context.buildings` with three invented neighbouring buildings, including `Context North Block`. Their positions and heights are fixed examples, not imported survey/map evidence.

Once startup is repaired, this path can influence site appearance and context-dependent studies. An empty site must remain unknown/empty until the architect imports or declares context. Keep examples exclusively in an explicit demo project. Show source, date and accuracy for imported or manually assumed context.

### 3. Product presentation still contains misleading or unfinished affordances — high for trust

- `web/app.html:152` hard-codes `17/120` usage and a reset countdown; the dashboard shows a different hard-coded usage figure. These are not evidence of enforced/accounted quotas.
- Dashboard Tracer/Block Builder/Apartment Explorer pills open the new-project dialog with preset names (`web/index.html:976` onward). The Tracer control does not establish a working image-to-floorplan vectorizer.
- Share copies the current URL (`app.js:4867`). A `127.0.0.1` link points to the recipient's own computer and is not a remotely accessible client review link.
- UI/page titles still use **Spacio AI**, the name of the separate product reviewed here. Establish a distinct product identity and describe compatibility honestly before launch. This is a practical product-confusion concern; legal clearance was not assessed.
- README still includes an old statement that no AI route submits project context, although enabled cloud features do transmit context. Replace contradictory privacy statements with one current description.

Required gate: every visible button must perform its stated workflow, clearly indicate a restricted/preview state, or be removed from the launch experience. Remove decorative quota/status figures and replace them with real measurements or no claim.

### 4. Public multi-user deployment remains unsupported

The ordinary launcher now avoids insecure LAN access unless explicitly overridden, which improves containment. The server still lacks authenticated project authorization, TLS deployment, organization ownership and production operational controls. Do not expose the existing local server directly as a public website.

A downloadable local beta and a hosted subscription service need different release work. For a local beta, prioritize packaging, safe defaults, upgrades, recovery and support. For hosted use, add backend identity/permissions, tenant isolation, encrypted transport, backup/restore operations, rate/cost controls, observability and an incident process before accepting client projects.

## Capability assessment for architectural work

All workspace items below are supported by source/modules/documentation, with live UI verification blocked by the startup defect.

| Workflow | Existing capability | Professional-use judgement / remaining evidence |
|---|---|---|
| Project portfolio | Create/import/duplicate projects, favorites, local persistence | Useful foundation; distinguish real teams/accounts from local display profiles and test trash/recovery discoverability |
| Site preparation | Address/map context, DXF boundary detection, plot drawing, underlays and terrain import | Useful for feasibility; DWG needs conversion, coarse DEM cannot substitute for a survey, unknown/missing context must be explicit |
| Planning brief | Target areas, FAR, coverage, setbacks, heights, unit/parking assumptions | Useful brief engine; authority-approved rules and area inclusions/exclusions are not comprehensively established |
| Option generation | Multiple deterministic massing typologies and editable alternatives | Good fit for early option exploration; evaluate architectural quality and manual cleanup on real sites |
| Massing/model editing | Parametric footprints, curves, paths, storeys, selected-floor changes, arrays, groups, templates | Broad capability; reliability and discoverability matter more than adding more operations |
| Areas and schedules | Live gross/GFA/GIA/NIA estimates, building/floor schedules, unit mix and CSV/Excel | Strong candidate core value; reconcile against hand calculations and practice-specific measurement conventions |
| Apartment planning | Generated home zones, cores/corridors and mix targets | Concept zoning, not demonstrated detailed apartment planning with room usability, services and full accessibility/egress resolution |
| Vertical circulation | Core reservations, access links and envelope checks | Does not establish detailed stair/riser/landing/lift capacity and fire strategy design |
| Parking | Surface/basement layouts, allocations, entrances, ramps and sampled clearance screens | Useful capacity screening; engineering swept paths, measured headroom, public-road access and complete accessible routes remain separate |
| Environmental analysis | Sun, daylight estimates, radiation, views, noise, 2D wind and single-zone energy | Useful comparative potential; independent benchmark errors/applicability must be established before professional performance claims |
| Rule checks | Configurable pass/fail screening and pending authority review | Green means the configured concept check passed; it cannot imply permit or life-safety approval |
| Feasibility economics | Area-based AED cost/revenue assumptions and margins | Scenario arithmetic; excludes finance, tax, phasing and transactions. Not an investment appraisal |
| Drawings | A3 plans, sections/elevations and DXF | Potential client-concept output; verify scales, dimensions, annotations and sheet consistency on representative projects |
| BIM/CAD handoff | IFC, Rhino, DXF, OBJ, dotBIM and spreadsheet outputs | Valuable if receiving applications preserve the information; independent schema/geometry/viewer validation still needed |
| Collaboration | Presence, periodic version checks and conflict handling | Basic coordination only; unsuitable as a hosted team platform without identity/permissions and operational support |
| AI | Server-controlled optional cloud features and local rendering integration | Assistance, not the primary proof of design validity; test rejection, rollback, provenance and predictable cost limits |

Important BIM limitation: the IFC writer generates new GlobalIds on export. Investigate persistent element identity before promising repeatable coordination/model updates. The custom IFC checker explicitly is not a full EXPRESS/MVD validator. Producing a file with an IFC header does not establish a clean Revit/ArchiCAD handoff, editable native families or stable synchronization.

## What Spacio's public website establishes

Spacio markets an early-design workflow with rapid modelling, live metrics, analysis and BIM handoff. Its homepage also contains mixed maturity signals: live checks and drawings have beta labels, while some compliance messaging says coming soon. Its FAQ names Swedish BBR and Norwegian TEK17 support; that is a published claim, not evidence of Dubai-code support or independently verified compliance. [Homepage](https://spacio.ai/)

Its architect page emphasizes immediate site setup, automated layouts, metrics, browser access and export into established BIM workflows. Its website comparison is vendor marketing rather than an independent benchmark. Your competitive evaluation should use the same real project tasks instead of copying its checklist. [Architect workflow](https://spacio.ai/why-spacio)

Its environmental page describes TMY-based radiation, CNOSSOS-EU traffic noise and wind simulation addressing downwash. REA's documented methods are clear-sky radiation, CRTN noise and 2D wind without tall-building downdraught. Results cannot be assumed equivalent. Spacio labels wind/noise/energy beta and several other analyses coming soon. [Environmental features](https://spacio.ai/sustainable-design/features)

The pricing page currently displays Free, Starter at €21/month billed €250/year, Pro at €79/month billed €948/year, and Business starting at €3,995/year. Starter/Free exports involve a €30 day pass; Business lists organization ownership and two floating users. These are the displayed annual-billing offers, not a quote or proof of buyer willingness to pay for REA. [Pricing](https://spacio.ai/pricing)

Its developer page explicitly distinguishes feasibility/briefing from an architect's signature and a full financial model. That restraint is a useful precedent for your own claims. [Developer workflow](https://spacio.ai/developers)

Its privacy page describes data handling, processors, analytics/recording choices and data location. An explicit data-handling policy is part of a professional product offer; a local-first architecture still needs a clear explanation of mapping/weather requests and optional AI transfer. No assessment of Spacio's actual compliance with its policy was performed. [Privacy](https://spacio.ai/privacy)

## Practical competitive comparison

| Dimension | Spacio public offer | REA opportunity and gap |
|---|---|---|
| Entry to use | Browser-based, no installation marketed | Local/offline work can differentiate; Python setup and external paths add adoption friction |
| Core promise | Faster feasibility and design iteration | Choose one reliable site-to-options-to-report workflow and demonstrate it |
| Professional evidence | Public use cases/testimonials and onboarding claims | Obtain independent architect pilots and permission to publish actual outcomes |
| Regulations | Region-specific support claims, mixed maturity labels | Build one sourced, versioned local rule pack rather than generic worldwide compliance claims |
| Analysis | Several named methods with beta/roadmap labels | Validate your actual methods; more analysis buttons do not establish equivalent accuracy |
| Handoff | Structured BIM export marketed | Demonstrate real recipient-tool imports, stable coordinates/IDs, units and reconciled quantities |
| Teams/commercial delivery | Organization ownership, collaboration and paid plans | Decide local product versus hosted service; implement the corresponding ownership/support model |
| Brand | Existing distinct Spacio business | Establish independent REA identity and a clear differentiation |

I did not test the paid Spacio application, contact its staff, create an account or submit any project data. There is insufficient evidence to rank the two products' overall quality or algorithmic accuracy.

## Will architects use it?

**Potentially, for a narrow and dependable feasibility task. Adoption is not yet demonstrated.**

The likely first users are design principals preparing initial options, small practices handling site feasibility and teams checking areas/parking before committing to detailed BIM. They will care about answering a specific client question quickly, staying in control of the geometry and handing the work onward without redoing it.

The current breadth is less persuasive than five outcomes:

1. An architect can start from a real survey/plot and understand all assumptions.
2. A height or footprint edit updates areas, units, parking and drawings consistently.
3. The model survives closing, reopening, invalid edits and interrupted saves.
4. Another person can understand the comparison report and trace its quantities.
5. The receiving BIM/CAD tool opens the result in the correct location and units with useful editable semantics.

An illustrative recommended niche is **local concept feasibility for UAE residential projects**, subject to customer interviews confirming that need. Differentiate through local workflow knowledge, transparent area/parking assumptions, local project storage and dependable handoff. Avoid attempting full BIM authoring, worldwide compliance and every environmental discipline in the first launch.

Do not set pricing from feature count. Spacio's published price establishes a competitive reference only. First measure support cost, hosting/provider cost if applicable, repeat use and willingness to pay. Test one simple offer after pilot participants demonstrate repeated value.

## Proposed pilot and release gates

The following are recommended acceptance targets, not measured results or industry-mandated thresholds.

### Gate A — usable build

- No syntax errors in any entry, imported module or inline script.
- Browser smoke test opens a known project with the correct name, geometry and expected area; no uncaught errors.
- Create, edit, undo/redo, save, reopen, compare and export work end to end.
- Remove unlabeled demonstration data, dummy quotas and misleading controls.
- Ship a repeatable supported installation/update path and a first-project walkthrough.

### Gate B — trustworthy workflow

- Hand-check 10 representative sites/buildings, including irregular plots, courtyards, mixed uses, rotated/curved geometry and basement parking.
- For supported simple area cases, aim for agreement within 0.5% of an independently computed reference using identical measurement definitions; explain differences rather than hiding them in a tolerance.
- Verify history rotation, restoration, failed-save warnings and project migration. Keep an independent backup outside the current machine.
- Independently validate representative IFC files and inspect them in the target Revit/ArchiCAD/Rhino workflow. Record units, coordinates, openings, storeys, quantities and model-update limitations.
- Define analysis applicability and acceptable reference-case differences with a qualified reviewer before offering quantitative performance claims.

### Gate C — architect adoption evidence

- Recruit 5–10 architects from several practices for a supervised pilot using permitted real or anonymized projects.
- Observe each user's first session without coaching them through every step. Measure task completion, errors and abandoned actions.
- Target a first useful option/report within 30 minutes after onboarding, subject to project complexity.
- Compare the same agreed task against each practice's existing workflow; seek at least 25% time savings as an initial product target.
- Require zero unexplained project loss or critical quantity errors during the pilot.
- Measure repeat use on a second project and actual willingness to pay. A positive demonstration alone is weak evidence of adoption.

### Gate D — public commercial release

- Choose local installation or hosted service deliberately and complete the corresponding security/operations work.
- Provide independent branding, clear limitations, data-handling terms, support contact, release notes and a reproducible example project.
- Make unsupported import/export/code/analysis cases visible before work begins.
- Publish only claims supported by the tested build and permitted customer evidence.

## Suggested next investment

First repair startup and introduce browser-level release checks. Then eliminate misleading sample/UI behavior and prove the areas–parking–drawings–export workflow on real architect tasks. Invest in independent validation and onboarding before adding more geometry or AI features.

Recommended release path: **repair → internal verification → supervised local architect pilot → measured improvements → limited beta → wider release when the gates pass**.
