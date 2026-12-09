# Home access repair — tenth increment

25 October 2026. Resolves the five flagged upper-floor homes from the previous automatic-core-access demo through deterministic home reallocation, rather than hiding the warnings or inventing a corridor through another home.

Open [the repaired-layout demo](http://127.0.0.1:8779/app.html?p=f2712188f91d), select Building 1, and expand **Core and access plan**. Homes cut-through and Plan view show the revised floor layouts. The browser-created project is a separate copy of the prior demonstration; its plot, building footprint, heights, windows, door, core and entry settings are retained.

## Change and result

The facade-strip layout assigned an upper-floor corner home whose boundary stopped about 1.5 m short of the circulation. Automatic layouts now split disconnected home regions into individual connected pieces before checking access. An inaccessible or undersized fragment can merge with an accessible neighbor only if their union is one connected region and the combined gross area fits the maximum size of an active project unit type. Point-only contacts, gaps and oversized combinations are rejected. Candidate selection is deterministic, preferring the smallest qualifying accessible neighbor. The remaining geometry is preserved, and types/sizes are measured again afterward.

This also exposed a disconnected ground-floor fragment that had been hidden inside another home definition. It joins a suitable neighbor instead of being counted as a separate tiny home. Internal-wall offsets are then applied as before. Component-by-component post-offset adjacency checks prevent one accessible piece from masking a detached room in the same automatic home. Unrepairable cases remain flagged.

The verified demo now has **19 homes: four on L0 and three on each of L1–L5**, compared with the previous 24. All six floors report zero detached homes; ground entry remains connected, with no disconnected corridors or unsupported/outside core envelopes. The inspector reports six fragment merges across the served floors. Five merges reduce the upper-floor home count; the ground merge reallocates a disconnected fragment.

GFA remains 3,600 m² and GIA about 3,364 m². NIA is about 2,291 m² after the revised internal partitions. Schedules, unit mix, parking demand, drawings, generated spaces and feasibility follow the revised layout. This is an explicit design tradeoff: fewer, larger homes with geometric access adjacency. Share and size deviations remain subject to the existing programme checks.

The repair applies only to the new automatic central/edge modes. Existing automatic layouts and manual core plans retain their previous allocation behavior. The analysis hash includes a layout revision so previously saved studies are marked stale after this geometry change. Source project settings are not rewritten to persist generated unit boundaries.

## Verification

- All sixteen JavaScript suites and five backend tests pass, with application syntax checks.
- The new suite covers area-preserving connected merges, maximum-area rejection, point-contact rejection, disconnected-piece isolation, the nineteen-home regression, per-component post-offset adjacency, unit/corridor exclusion, legacy fallback, live checks and IFC generation.
- Browser verification confirms nineteen homes, zero adjacency failures on all six floors, connected ground entry, revised upper-floor plan and visible merge reporting. No browser console errors were observed.
- `docs/ifc-verification/unit-access.ifc` is a retained test export and passes the generated-file subset checker. No new browser download was needed for this increment; production exporter code was unchanged. Independent IFC schema/MVD and receiving-application validation remain pending.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/unit-access.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/unit-access.ifc
```

## Modified files

- `web/js/unit-access.js`: deterministic component separation and bounded fragment merging.
- `web/js/layout.js`: automatic home-access repair before classification and quantities.
- `web/js/core-plan.js`: automatic per-component adjacency checks and merge counts.
- `web/js/metrics.js`: layout revision in analysis hashes.
- `web/js/app.js`: inspector explanation of fragment merges and quantity changes.
- `tests/unit-access.mjs`: regression suite and optional fixture generation.
- `docs/ifc-verification/unit-access.ifc`: retained nineteen-home IFC test output.
- `data/projects/f2712188f91d.json`: isolated demo copy created through the browser.
- `docs/home-access-repair-demo.png`: upper-floor plan and all-floor coordination proof.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: current workflow and remaining limitations.

No existing project definition, backend source, dependencies, API credentials or local AI installation was changed.

## Remaining limitations

Adjacency is geometric proximity, not a door, accessible route or fire-escape certification. Merging may reduce home counts and change mix, sizes and saleable quantities. If no connected neighbor fits the active type-size ceiling, the fragment remains separate and its access warning remains. Minimum clear frontage, door width, room arrangement and narrow internal necks are not validated. Existing facade metadata for a merged home remains a concept approximation for environmental analysis. Corridor-to-door routing, parking/roof access, detailed stairs/lifts, roof apertures/dormers and the fuller Spacio face-edit workflow remain pending.
