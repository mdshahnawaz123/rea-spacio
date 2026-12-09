# Building mirror and floor split

Implemented 26 October 2026 as the next Buildings batch. These are independently implemented deterministic editing operations; exact Spacio interaction/algorithm parity is not claimed.

## How to use

Select a building in Design or the model. The inspector now contains:

- **Mirror building**: Mirror left/right reflects the site X coordinate about the selected building centroid; Mirror front/back reflects site Y. Supported volumes standing on it use the same mirror centre. One Undo restores the operation.
- **Split at floor**: enter the first floor of the upper volume (L0 is ground), then Split into stacked volumes. A six-floor building split at L3 becomes two three-floor volumes. One Undo restores the original building and affected array definitions.

## Mirror scope

Reflected footprints retain normalized outer/hole winding. Curved controls retain their bows with reversed edge ordering; left/right path alignment swaps. Manual core rectangles and corridor coordinates reflect. Explicit facade doors remap their facade index and station; door IDs and entry-door selection remain. Floor overrides persist. Roof frame orientation adjusts so shed elevations reflect consistently. Presets and shared template/type links detach because their existing placement definitions do not encode reflection handedness. Generated spaces, cores, windows and balconies regenerate and may have a different arrangement; access and site checks must be reviewed. Unsupported/invalid door references reject the entire edit before commit.

## Floor split scope

Both parts retain the footprint. The lower retains the source ID; the upper receives a new ID and fixed base at the exact original split elevation. Floor heights, uses and appearance overrides divide and reindex. Doors divide by floor and reindex; an entry-door reference remains only with its owning part. Manual core/corridor served-floor ranges clip and reindex, with no fabricated upper entry connection. The lower roof becomes flat; the upper retains the source roof. Shared types/templates and saved arrays involving the source detach. Existing array copies remain independent.

The upper base is deliberately fixed; changing/moving the lower later does not automatically move the upper. This is not a plan-line footprint cut or a linked building group. Generated spaces and circulation recalculate. GFA, GIA, floor elevations, physical storey stack and top roof height reconcile; NIA, home counts and feasibility may change. Roof-space generation remains pending.

## Verification

All 44 JavaScript suites and application syntax checks passed. The mirror suite additionally passed after adding explicit corridor-coordinate and courtyard-door cases. No backend code, dependencies or AI providers changed.

New mirror tests cover rectangles, L/U/T/H/Cross/Courtyard shapes, curved outlines and path buildings, both axes, side alignment, manual core/route coordinates, facade door stations, floor overrides, roof direction, double reflection, quantity reconciliation, structural IFC checks, persistence and atomic rejection.

New split tests cover cuts at several levels, mixed floor heights/uses, exact elevations and GFA/GIA/height/storey reconciliation, door/core range partitioning, detached links, IFC/drawing generation, persistence and invalid cut rejection. Existing support-based storey calculation was retained.

Browser demo project 4c37ce046af2: split six storeys at L3 into two volumes with upper base 10.4 m; GFA stayed 3,600 m² and GIA 3,364 m². NIA recalculated from 2,291 to 2,276 m², as expected from regenerated layouts. Mirrored a temporary L-shaped building with 264 m² footprint / 1,584 m² GFA. Undo restored the original single six-storey gable building, including its preset: 3,600 m² GFA, 3,364 m² GIA, 2,291 m² NIA, 24.7 m height and 19 homes. The restored demo was saved.

## Modified files

- web/js/building-mirror.js (new): pure reflection, door/core/path handling and roof direction.
- web/js/building-split.js (new): pure floor-range split and reference partitioning.
- web/js/app.js: inspector controls, candidate validation, Undo and supported-rider/array handling.
- tests/building-mirror.mjs (new): geometric, semantic, persistence and export regression checks.
- tests/building-split.mjs (new): floor/quantity/reference and export regression checks.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: supported scope and remaining work.

## Remaining Buildings work

Footprint-line splitting, general persistent group transforms, partial-storey face subdivision/extrusion and roof-space generation are still pending. Mirroring does not retain a shape-preset parameter editor or exactly reflect every procedural facade/space layout. Split volumes do not yet have a merge operation or linked stacking controls. Independent IFC round-trip and professional access/compliance validation remain separate requirements.
