# REA Spacio: organic landscape with UAE native planting (2026-11-13)

**Roles:** Claude Fable 5.2 as project architect, with a Claude Sonnet associate for the plant research. The Opus associate reached its usage limit before it produced anything.

**Backup taken before the work:** `output/_claude_backups/rea_spacio_pre_landscape2_2026-11-13.tar.gz`.

## What is new in the Landscape panel

### 1. Organic concept (one click)

Pick a theme and press **Generate**. The open ground of the design option gets curved planting beds, winding paths from the plot edge to each building, and tree groves from the theme's species mix. **Shuffle** gives another layout of the same theme. **Undo** brings back what was there before. Roof gardens are kept.

| Theme | What you get | Trees in the mix |
|---|---|---|
| Desert garden (lowest water) | Native planting in gravel and sand, a dry wadi, no lawn | Ghaf, Samr, Sidr |
| Oasis court (shade and palms) | Palms along the paths, a small lawn and water feature, native planting around | Date palm, Sidr, Ghaf |
| Wadi park (naturalistic) | A planted wadi through the open space, groves and winding paths | Sidr, Samr, Shua, Ghaf |

- The wadi is routed where the open ground is longest, clear of the buildings.
- Trees stay at least 2.5 m from buildings and the boundary, and off paths and water.
- The same theme and layout number always give the same result, so a concept can be reproduced and compared.

### 2. Organic drawing tools

- **Curved outline** (on by default): an outline drawn point by point has its corners rounded into curves. Rectangles stay rectangles.
- **Winding path:** click along a route and get a gently winding path of the width you set. It uses the chosen zone type when that is paving, road, gravel, wadi or water, and paving otherwise.
- **Grove (natural mix):** draw an area and trees of the current theme's mix are scattered naturally inside it.
- **Two new zone types:** Gravel / desert mulch, and Wadi / bioswale. They are reported as "Dry landscape": neither green area nor paving.

### 3. Species

- **Palette:** 24 plants, 22 native and 2 adapted, with Arabic and botanical names, typical size, water class and salt tolerance. The table is in `docs/PLANTS_UAE.md`; the data is in `web/js/plants-uae.js`.
- **Choosing a species** when placing trees or a tree row sets the crown size from the species. Palms are drawn as palms in 3D.

### 4. Planting figures

- **Native trees %**, counted among trees that have a species.
- **Tree species schedule:** count per species.
- **Irrigation demand in m³/day,** from trees by water class, lawn area and planting-bed area. Gravel, wadi and paving are not irrigated; trees standing in them are counted per tree.
- **Your own targets:** minimum native-tree share and maximum irrigation demand. They appear in the concept checks, labelled as your own targets.

## What to trust and what to confirm

- **Geometry and counts are exact:** areas, tree counts, canopy and native share.
- **Tree heights** come from published sources, mainly ICBA's *Salt-tolerant Plants of the UAE*.
- **Crown spreads are planning estimates** for 22 of the 24 plants. No published figure was found; the panel says so and the crown can be changed per tree.
- **Irrigation figures are concept-stage indications** from published papers and articles, not authority rates. No readable Dubai Municipality, Abu Dhabi or Estidama rate was found.
  - Weakest figure: planting beds at 6 L/m²/day, quoted in a press article without attribution.
  - Missing figures: planting beds of very low and low water use. These cover most native beds, so irrigation shows as "not complete" until you enter your own under **Irrigation figures**.
- **Excluded or flagged species:**
  - Conocarpus (damas) is left out because of reported municipal restrictions. No primary legal text was found.
  - Confirm neem and buffel grass with the authority.
  - Mangrove (qurm) needs tidal water and probably permits.
- **A generated concept is a starting point** for the landscape architect, not a planting plan.

## Files

- **New:** `web/js/landscape-organic.js` (shapes, paths, groves, generator), `web/js/landscape-planting.js` (species schedule, irrigation), `web/js/plants-uae.js` (palette, by the associate), `docs/PLANTS_UAE.md`.
- **Changed:** `web/js/landscape.js` (two zone types, species on trees, planting figures, two targets), `web/js/landscape-panel.js` (the new controls), `web/js/scene.js` (palms).
- **Tests:** `tests/landscape-organic.mjs` (86 checks), `tests/landscape-planting.mjs` (24), `tests/plants-uae.mjs` (615 data checks), `tests/browser_landscape_organic_playwright.js`.

## Test results

- **JavaScript suites:** 73 of 73 pass. It was 70 of 70 before the work.
- **Browser check of the new tools** (generate three themes, shuffle, undo, own irrigation figure, species, saving): passed.
- **Existing landscape browser check:** still passes.
- **Screenshots:** `docs/screens_landscape2/`.

## Not yet

- Landscape in the DXF, IFC and XLSX exports, and in the concept package for Masterplan Twin.
- Shrub and groundcover quantities per bed. The mix is stored on each bed, but only its water class is used.
- Editing a generated bed's corners, and moving single trees.
- Shade at a given hour; canopy is geometric cover.
- Authority irrigation rates, once a readable source is available.
