# Validation against approved projects

Shows how close REA Spacio's figures come to schemes that an authority approved, or that were built and measured. A
developer trusts a concept tool once it can show this table for real projects.

## In the app (one design at a time)

Studio → Checks → **Against approved figures**. Enter the figures from the approved drawings or data sheet: plot
area, GFA, GIA, net area, homes (total and by type), parking required and provided, storeys, height, coverage, FAR,
efficiency. Each is compared with this design's figure, with the difference and whether it is within tolerance.
Blank fields are not compared. The figures are kept with the design (`approved` on the design option) and can be
downloaded as CSV.

## For several projects: `tools/validate-approved.mjs`

1. Create `data/validation/cases.json`. `data/` is never committed, so approved figures stay on this PC:

```json
[{ "name": "Plot 123 tower", "source": "DM approved drawings rev C",
   "project": "../projects/0123456789ab.json", "design": "Option A",
   "approved": { "plot_area": 6450, "gfa": 22575, "nia": 17600, "units": 212,
                 "units_by_type": { "b1": 120, "b2": 80, "b3": 12 },
                 "parking_required": 250, "parking_provided": 262, "storeys": 22, "height": 78.5,
                 "coverage_pct": 48, "far": 3.5, "efficiency_pct": 78 },
   "tolerance": { "gfa": { "pct": 2 } } }]
```

   `project` is a saved REA Spacio project (`data/projects/<id>.json`), relative to the cases file. `design` is the
   option's name or id; leave it out to use the active one.
2. Run:
   `node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tools/validate-approved.mjs`
3. Read `output/validation/<date>/report.md` (also `report.csv` and `report.json`). The summary gives, for each
   figure, how many cases are within tolerance, and the mean and largest difference.

## Default tolerances

These are starting points for a concept-stage tool, not a standard. Change them per case.

| Figure | Tolerance |
|---|---|
| Plot area | ±1% |
| GFA, GIA | ±3% |
| Net area | ±5% |
| Homes, parking | ±5% |
| Homes by type | ±10% |
| Height, FAR | ±3% |
| Coverage, efficiency | ±2 and ±3 percentage points |
| Storeys | exact |

## How to use it well

- Model each approved scheme as it was approved: same plot, setbacks, storeys and unit sizes. Validation measures
  REA Spacio's area and parking engine, not how you guessed the design.
- Note the measurement rules: what the authority counts in GFA (balconies, services, parking) must match the project's
  feasibility settings (Brief → feasibility).
- Five schemes of different types (slab, tower, podium + tower, villas, mixed use) give a fair picture. Publish the
  summary table, not individual confidential figures.

Engine `web/js/validation.js`; tests `tests/validation.mjs` and `tests/browser_validation_playwright.js` (synthetic
project only).
