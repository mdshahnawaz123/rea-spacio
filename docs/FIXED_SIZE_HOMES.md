# Homes of fixed sizes, fitted to the plot outline — 8 December 2026

Towers and floor plans (plan-fit button) → **3. Homes of fixed sizes, fitted to the plot outline**.

## What you set

| Home type | Length (along corridor and facade) | Width (corridor to facade) |
|---|---|---|
| 1 Bedroom | 8.5 m | 9.3 m |
| 2 Bedroom | 12.8 m | 9.3 m |
| 3 Bedroom | 18.0 m | 9.3 m |

These are the defaults. Rows can be edited, added (up to 8 types, e.g. a 6.2 m studio) or removed; each type says
which bedroom count it counts as (for parking rates and the unit mix) and can have a target share. The sizes are
saved with the project (`units.modules`).

## What it does (`web/js/module-fit.js`)

0. **Step 1 · Boundary analysis** (shown first): plot and buildable area, extent and shape of the buildable outline,
   corners and longest edge, facade length available, plate depth needed (2 × deepest home + corridor), whether a
   double-loaded plate and a courtyard fit, how many bars fit side by side, the FAR's most GFA and the storey limit,
   and the bar directions that will be tried. If nothing fits it says why (for example: narrower than two homes and a
   corridor).
1. Takes the plot outline inside the setbacks.
2. Sets out floor plates with a double-loaded corridor, plate depth = 2 × the deepest home + the corridor:
   a **perimeter block** following the outline with a courtyard; **parallel bars** (along the long side, the short side
   and every long edge of an irregular outline, each set placed against either side or centred,
   the "between bars" distance apart, default the rule set's distance between buildings); **one slab**; and, for
   comparison, **your current buildings** with homes fitted into their drawn footprints.
3. Splits each plate into straight stretches of corridor frontage (corners and bar ends are kept for stairs and
   lifts) and fills every stretch with whole homes: every combination of types that fits is tried, and the one kept
   gives the **most homes**, the **most floor area**, or the mix **closest to the target shares** (you choose).
4. Homes keep their exact size, their back wall on the corridor (a shallower type leaves its difference at the
   facade). What is left at a stretch is split between its two ends and reported as "left over", never stretched.
5. Storeys follow the brief: maximum storeys, maximum height ÷ floor height, and the maximum FAR.
6. **Rank by** one floor (how well the plate uses the boundary, default) or all floors (homes within the height and
   FAR limits). **Create the best fit** analyses, fits and creates the top option in one click.

Your own sizes: any length 3–40 m and width 4–20 m per type (for example 1 bedroom 8.0 × 9.0 m); types of different
widths share a strip as deep as the deepest one, and a shallower home keeps its back wall on the corridor.

**Create** adds the option as a new design. Each building carries its plan (`modulePlan`), so every floor has these
exact homes; drawings label them "2 Bedroom 12.8×9.3", and Checks test escape distance, dead ends and stairs as for
any plan. Moving or editing the building drops the plan (a Check says so) and the general layout is used again.

## Example

140 × 110 m plot, default setbacks, 30 / 50 / 20 % target, 10 storeys max, FAR 3.5 — perimeter block: 52 homes per
floor (16 × 1 bed, 26 × 2 bed, 10 × 3 bed), 78.2 % efficiency, 6 storeys by FAR. Floor plan:
`docs/screens_fixed_homes/fixed_homes_floor_plan.png`.

## Limits

Concept plates only: courtyards drawn into a footprint and curved outlines are simplified; corner zones are all
reserved for cores (not every corner needs one); no daylight check of the courtyard width.

## Tests

`tests/module-fit.mjs` (67 checks, including the boundary analysis, the user's own sizes and an irregular outline;: exact sizes, no overlaps, no home in the corridor, every door on the corridor,
plates inside the setbacks, storeys within the brief, the slab worked by hand, objectives, irregular outline, the
plan on a building and dropped after an edit, drawn buildings) and `tests/browser_module_fit_playwright.js`.
