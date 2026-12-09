# Unit types and mix targets — third increment

25 October 2026. Adds editable unit programme bounds and measured comparisons to the deterministic residential layout workflow.

## Use

Open **Brief → Unit types and mix targets**, or select **Edit project unit types** from a building. Five types are supported: Studio and 1–4 Bed. Expand a type to edit minimum/target/maximum share and minimum/target/maximum net size. Draft edits do not change the model until **Apply unit types**.

Targets must total 100%. For every type, minimum share ≤ target share ≤ maximum share, within 0–100%; minimum size ≤ target size ≤ maximum size, within 10–1,000 m². A zero target disables a type after applying the bounded programme. Invalid drafts remain editable and do not replace saved settings. Edits clear the previous validation message.

Settings apply to residential floors in all alternatives. They are project-wide, not building-specific. Undo/Redo restores the applied programme when a design is open. Navigating away discards an unapplied draft. Hotel key definitions remain separate and unchanged.

## Planning and measured results

The planner uses target net sizes to derive frontage widths and bounded integer type counts near the target capacity. It repairs frontage overrun by moving counts toward narrower types while respecting count bounds. It searches up to 1,000 planned homes per floor layout. This is a deterministic heuristic, not a global optimisation solver.

Some small floor plates cannot represent all requested shares with whole homes. In that case, the planner falls back to the existing target-share allocation. Strips, corners, merges and type classification can also change the final mix. Size bounds inform classification and reporting; they do not guarantee a geometrically feasible room layout or force a measured area to pass.

**Generated vs target** counts actual residential homes across actual floor uses, after wall offsets. It shows actual/target shares, share bounds, average measured net size, out-of-size counts and share status. The right dashboard summarises deviations. Programme checks flag configured share/size failures; no residential homes means Not assessed. Excel adds bounds, measured means and deviations to the existing Homes worksheet. IFC labels and plan colours include 4 Bed. Four-bedroom parking defaults to an editable concept assumption of 2.5 bays/home.

Legacy projects gain a zero-target 4 Bed definition and its parking assumption on load. Without explicit bounds, the existing allocation and classification of the original four types remain intact; the zero-target new type does not reclassify legacy homes. Legacy target weights are normalised for comparison; applying new controls requires an explicit 100% total.

## Browser verification

[Demo](http://127.0.0.1:8779/app.html?p=284c056049b9): a six-storey, 60 × 30 m building with target shares 10/35/25/10/20%. The measured result is 102 homes: 12 Studio, 48 one-bed, 18 two-bed, 12 three-bed and 12 four-bed. The one-bed share is 47.1%, above its 45% maximum, and is visibly flagged. No homes fall outside this demo's configured size ranges.

Verified invalid 110% total rejection without changing the model; 100% four-bed generation (including explicit size deviations); programme Undo/Redo; live results when storeys change; mixed target generation; save/reload; five-type plan legend and viewer controls. A stale Brief results panel found during Undo was fixed. Metric pins now sit below the actual floor-cut legend instead of obscuring its colours.

All nine JavaScript regression suites pass: geometry, autosave, schedule, parametric, curves, shapes, building path, individual floors and unit programme. JavaScript syntax checks and all five backend tests pass. The new suite covers migration, original layout preservation, four-bed generation/parking, invalid bounds and totals, deterministic bounded planning/frontage repair/fallback, actual size/share deviations, mixed floor scopes, checks, persistence and IFC/Excel content.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/unit-program.mjs
```

## Modified files

- `web/js/unit-program.js`: new bounds, validation and measured programme report.
- `web/js/model.js`: 4 Bed definition, default target and editable parking assumption.
- `web/js/layout.js`: bounded integer planning with explicit fallback and bounded type classification.
- `web/js/metrics.js`: measured report attached to design quantities.
- `web/js/checks.js`: concept programme share/size checks.
- `web/js/app.js`: draft editor, application/validation, actual comparisons, project-mix undo, live results and unobscured floor-cut legend.
- `web/js/exports.js`: bounds and actual deviations in Excel.
- `tests/unit-program.mjs`: new regression suite.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and audit follow-up.
- `data/projects/284c056049b9.json`: isolated demo created through the application.
- `docs/unit-types-demo.png`: browser proof.

Existing user project geometry was not edited. No backend source, dependencies, credentials or local AI installations changed.

## Remaining limitations and next step

The five type names are fixed; arbitrary custom types, absolute count targets, per-building/per-floor programme overrides, room-level plans and a globally exact mix solver are not included. Geometry may miss requested ranges and reports those misses. Bounds are design intentions, not Dubai authority standards. Construction/sale rates remain common project assumptions.

Next increment: deeper core/access editing and vertical coordination, followed by property hierarchy.
