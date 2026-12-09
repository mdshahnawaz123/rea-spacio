# Residential served-floor core cache correction — 3 November 2026

While continuing vertical circulation, reproduced a calculation bug in the floor layout cache: residential buildings used the same cache key for every upper floor before checking whether a manual core plan depended on served-floor ranges. A core on L1 could therefore be reused on L2/L3 even when those floors had a different core or no core. This affected the shared source used by plans, quantities, coordination, shaft continuity, stairs and roof-core projection.

Changed only the floor-key selection: manual core plans and non-legacy automatic access layouts now use the actual floor index for residential buildings as they already did for other uses. Legacy residential layouts retain their existing ground/typical grouping. No saved project data or user settings were edited. Reopening an affected project recalculates its actual served-floor geometry, which may correct areas/home counts and feasibility previously derived from the wrong layout; those figures are intentionally not frozen to the erroneous values.

## Modified files

- web/js/metrics.js: prioritize floor-dependent cores/access when selecting the layout cache key.
- tests/residential-core-floor-cache.mjs: regression for two separated served-core ranges, a missing upper-floor core, alignment/shaft/stair results and repeated computations.
- docs/CURRENT_WORKFLOW_GAPS.md, README.md and this report.

## Verification and limits

The new regression first failed because L2 reused the L1 core, then passed after the one-line fix. Full-suite results are recorded below when complete. No paid AI calls, model/dependency installation, backend changes or user-project edits occurred. Browser interactions were not rerun. This correction does not add roof doors/headhouses, lifts, route approval or semantic IFC stairs. Detailed engineering and independent BIM/authority validation remain pending.

Final verification: all 64 current JavaScript suites and all application JavaScript syntax checks passed, including the existing backend markup validation invoked by the release regression.
