# REA Spacio - Towers on Large Plots, Best-Fit Floor Plans, DBC and IBC Rule Sets (2026-11-14)

App: `C:\3EH\rea_spacio`. Backup before the change: `output/_claude_backups/rea_spacio_pre_planfit_2026-11-14.tar.gz`.
Team: design head (Fable 5.2) set the design and reviewed; architect associate (Opus) researched the codes; draftsman associate (Sonnet) wrote the tower placement module to specification.

## What was added

Open with the ▦ button in the bottom tool bar, or **Towers and floor plans…** in the plot drawer.

### Code basis
A selector at the top of the panel (also Brief → Rule set) now offers two code-based sets beside the existing concept sets:
- **Dubai Building Code 2021 + UAE Fire Code (screening)**
- **International Building Code 2021 (screening)**

| Rule in the app | DBC set | Clause | IBC set | Clause |
|---|---|---|---|---|
| Escape distance to a stair | 61 m | UAE FLS Table 3.16, apartments, sprinklered | 76.2 m (250 ft) | IBC 2021 Table 1017.2, Group R, sprinklered |
| Corridor width | 1.8 m | DBC Table B.5, homes on both sides | 1.12 m (44 in) | IBC Table 1020.2 |
| Stairs above 3 storeys | 2 | UAE FLS Table 3.14 | 2 | IBC Table 1006.3.3 |
| Fire-fighting lift above | 23 m | DBC D.8.3.1 | 36.6 m (120 ft) | IBC 403.6.1 |
| Distance between buildings | 15 m | DBC Table B.1 + Fig. B.12 (2 × 7.5 m) | 12.2 m (2 × 20 ft) | IBC Table 705.8 |
| Parking bay / aisle | 2.5 × 5.5 m / 6.0 m | DBC Table B.11 | (concept value) | not an IBC value |

Each value shows its clause, how it was read and its caveat under "Where these values come from". Daylight, noise and basement values in these sets are concept values, not code values.

### 1. How many towers fit on the plot
- Inputs: distance between towers (starts from the rule set) and tower floor plate.
- Every tower count that fits inside the setback line at that distance is listed with storeys, GFA, FAR, coverage, smallest measured gap, and whether the target GFA is met.
- Proposed option: the fewest towers that reach the target GFA within the height limit; if none does, the one with the most floor area.
- Floors never push the design above the FAR limit. **Create** adds the option as a new design; the current design is kept.

### 2. Floor plans: best-fit test
- Each building's typical floor is laid out by the existing layout engine at several home depths (6.5 to 12.5 m; offices 9 to 15 m) and measured: homes per floor, efficiency (net home area / plan area), unit-mix deviation, homes outside their size range, escape distance, stairs and lifts.
- Ranking: plans that work and meet the escape distance first; then score = efficiency % − 0.5 × mix deviation − 0.2 × share of homes outside their size range.
- **Apply and show floor plans** stores the chosen depth on each building (`planFit`), switches the plans on and opens the floor-plate view. The project default depth is unchanged. Ctrl+Z undoes it.
- Not tested: retail, parking, hotels (fixed room depth) and buildings with a hand-drawn core plan (kept as drawn).

## Limits to know
- Screening only. In Dubai, setbacks, height, FAR and coverage come from the plot's affection plan / development control regulations, which take precedence over DBC defaults (DBC B.4.2.3).
- Escape distance in the app is a straight line from the middle of each home to the nearest core; the codes measure the walking route. Common path and dead-end limits (15 m in the UAE fire code) are not checked.
- The 15 m DBC distance is the cautious reading (two setbacks added); Figure B.12 was not checked visually and may mean 7.5 m. Lower buildings need less (Table B.1: 3 m up to G+3, rising 0.75 m per floor to 7.5 m at G+9).
- The best-fit test varies home depth only. It does not try different core positions or corridor types.
- Lift numbers still use the app's concept rule; the DBC lift charts (Figures D.13, D.14) are not implemented.
- New projects start with the DBC Table B.13 parking rates (B.7.2.6.1): studio to 2-bed 1 bay; 3 and 4-bed 2; office 1 per 50 m²; retail shops 1 per 70 m². Saved projects keep their own rates. The app applies the office and retail rates to gross area, the code to net area, so it asks for slightly more. Table B.13 lists no visitor bays for homes; visitor bays are added only when the user says yes (since 31 December 2026). The affection plan or development control regulations take precedence.

## What could not be verified
- The ICC's own 2021 IBC text (paywalled). IBC figures were read in Washington State WAC 51-50 (official adoption of the 2021 IBC) and the 2025 California Building Code (2024 IBC base).
- The UAE Fire and Life Safety Code 2018 edition. Only an unofficial copy of the 2017 text was readable; the two values taken from it (escape distance, number of stairs) are marked "verify" in the app.
- UAE fire code figures for offices (travel distance, common path, dead end); DBC fire-lift car size; a DBC maximum plot coverage (none is given; it is per plot).

## Other figures read (reference, shown in the app under the rule set)
- DBC Table B.3 room sizes: living room or bedroom 10.5 m² and 3 m wide; studio 21 m²; enclosed kitchen 5.4 m².
- DBC Table B.4 clear heights: living and bedrooms 2.7 m; offices and retail 2.5 m; corridors and parking 2.3 m.
- DBC Table B.8: window area 10% of room area; room depth at most 3 × window wall width.
- DBC B.6.4.1.3 stair width 1,200 mm. DBC D.7.3.1: at most 4 lifts per core; Table D.1: lift lobby to home door at most 60 m.
- DBC B.8.5.7: refuse chute in residential buildings above G+3 where a storey exceeds 250 m².
- IBC 1007.1.1 exit separation 1/3 of the diagonal when sprinklered; IBC 1011.2 stair width 44 in; IBC Table 1004.5 occupant load 200 sq ft per person residential.

## Sources
- DBC 2021 (official PDF): https://u.ae/-/media/Documents-2023/Dubai-Building-Code_English_2021-Edition_compressed-(1).pdf
- UAE FLS 2017 text (unofficial copy): https://pdfcoffee.com/uae-fire-amp-life-safety-code-of-practice-2017final-pdf-free.html
- WAC 51-50 (2021 IBC adoption): https://lawfilesext.leg.wa.gov/Law/WACArchive/2024/pdf/WAC%20%2051%20-%2050%20%20CHAPTER/WAC%20%2051%20-%2050%20%20COMBINEDCHAPTER.pdf
- WAC 51-50-10170 (travel distance): https://lawfilesext.leg.wa.gov/law/WACArchive/2022/htm/WAC%20%2051%20%20TITLE/WAC%20%2051%20-%2050%20%20CHAPTER/WAC%20%2051%20-%2050%20-10170.htm
- WAC 51-50-0705 (exterior walls): https://lawfilesext.leg.wa.gov/Law/WACArchive/2024/htm/WAC%20%2051%20-%2050%20%20CHAPTER/WAC%20%2051%20-%2050%20-0705.htm
- CBC 2025 corridors: https://gocodebook.com/us/california/california-building-code/means-of-egress/exit-access-travel-and-corridors/corridors-aisles-and-egress-balconies
- CBC 2025 number of exits: https://gocodebook.com/us/california/california-building-code/means-of-egress/exit-access-travel-and-corridors/exit-access-and-number-of-exits
- CBC 2025 fire service access elevators: https://gocodebook.com/us/california/california-building-code/elevators/emergency-and-fire-service/fire-service-access-elevator-requirements

## Code
- `web/js/tower-proposal.js`: `proposeTowers(ctx, opts)`, `towerCapacity(ctx, opts)`.
- `web/js/floor-plan-fit.js`: `fitBuilding`, `fitDesign`, `applyFit`, `measureLayout`.
- `web/js/code-rules.js`: `CODE_BASIS`, `CODE_REFERENCE`, `dbcSideSetback`, `codePreset`; presets `dbc` and `ibc` in `model.js`.
- `web/js/plan-fit-panel.js`: panel `#fit-panel`. `layout.js` reads `m.planFit`; `metrics.js` exports `typicalLayout`.

## Tests (2026-11-14)
- `node tests/run_all_mjs.js`: 80 of 80 suites pass (new: `tower-proposal.mjs` 240 checks, `floor-plan-fit.mjs` 31, `code-rules.mjs` 58).
- Browser: `browser_planfit_playwright.js` passes (tower options, creation, plan test and apply, rule-set switch); the requirements, face-range, face push/pull and shape-tool browser checks still pass.
- Screenshots: `docs/screens_massing/`.

## Corrected on 31 December 2026 (review by test architects)
- Stairs: by homes and people on a floor (`web/js/exits.js`), not by "above 3 storeys" only. IBC Tables 1006.3.3, 1006.3.4(1), 1004.5; Dubai: one stair up to 15 m, 500 m2 and 4 homes (older editions of the fire code, cautious reading).
- IBC clause numbers: dead ends 1020.5, corridor width Table 1020.3. Travel is measured from the farthest corner of the home (1017.3); with one stair 125 ft.
- Dead end and stair distance: tolerance 0.05 m (was 0.5 m). Setbacks: by distance over the line (was: area under 0.5 m2 ignored).
- Dubai: distance between buildings from Table B.1 by the storeys of each pair; car ramp at most 12% and 2.4 m clear (Table B.9, read in the official text through a text extraction).
- Accessible bays: 2%, at least 1 (IBC 1106.3 for homes; DBC Tables C.17, C.18). Asked for as "not verified" until they are set out.
