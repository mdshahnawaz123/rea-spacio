# REA Spacio: community design precedents from Europe and the US (2026-11-13)

**Role:** Claude Fable 5.2 as project architect.

**Backup taken before the work:** `output/_claude_backups/rea_spacio_pre_community_2026-11-13.tar.gz`.

## What the research found

Five well-regarded residential communities were read from published descriptions. The facts below are as the sources state them.

| Community | What makes it work | Figures from the source |
|---|---|---|
| **Vauban, Freiburg (Germany)** | Homes face inward to green play spaces, courtyards and communal gardens. Streets are for walking pace only. Long-term parking is in decks at the edge. | About 5,500 residents; buildings about four storeys; 160 cars per 1,000 residents; no home more than 400 m from a tram stop |
| **Bo01, Malmö (Sweden)** | Every lot must reach a Green Space Factor. Each courtyard has its own stormwater pond, and water runs in open channels. Alleys are narrow and curved, with no straight streets. | About 500 homes on 9 hectares; Green Space Factor at least 0.5 per lot; green roofs count 0.6 (0.8 at first) |
| **Woonerf / living street (Netherlands and others)** | One shared surface with no separate footway. Trees and planting make the route wind and slow traffic. Children may play in the street. | 15 km/h in the Netherlands; walking pace in Germany |
| **Culdesac Tempe, Arizona (US)** | A desert-climate precedent. Narrow, shaded, pedestrian-only paseos; intimate courtyards inside the blocks; a central plaza. Residents have no parking. Shadow studies guided the layout. | 636 homes on about 15.5 acres; about 40% of the site is plazas, paseos and other shared space; buildings of two to three storeys |
| **Village Homes, Davis, California (US)** | Houses face a shared open-space network. The common landscape is mostly edible, with orchards, vineyards and shared gardens. Drainage runs in open channels. | 244 homes on 60 acres |

**Common threads**
1. Homes look onto a shared green, not onto parking.
2. Walking routes are shaded, narrow and car-free, and lead to small places to stay.
3. Play is close to every home.
4. Rainwater is shown in the landscape as ponds and open channels.
5. Greenness is measured, as at Malmö, and not left to taste.

## What was built from it

### Two new layout patterns

The Landscape panel has a new **Layout** list above the planting theme. The pattern arranges the space; the theme decides the planting, so any pattern works with the UAE native palettes.

| Pattern | What you get | After |
|---|---|---|
| Garden | Curved beds and winding paths (the earlier layout) | — |
| **Courtyard commons** | A shared court at the heart of the site with a play area, a small plaza and a ring of shade trees. Every building has a path to it. The court is lawn in the oasis theme and a gravel court in the desert theme. | Vauban, Bo01, Culdesac |
| **Paseo spine** | A tree-lined pedestrian avenue from the street through the site, trees on both sides, two small plazas and a play area along it. Side paths reach each building. | Culdesac Tempe |

### Community experience figures

- **Green Space Factor,** by the Malmö method: each surface area × its factor, added up and divided by the plot area.
  - Factors from the published description: vegetation on the ground 1, open water 1, sealed surfaces 0, green roofs 0.6.
  - Gravel mulch and wadi beds are not in the published list. They count 0 and the panel says so until you enter your own factor.
- **Shared open space:** all landscape except roads, in m² and as a share of the plot.
- **Open space per home,** using the home count of the design.
- **Play:** area, area per home, and the distance from the farthest building to the nearest play area.
- **Your own targets** for all four appear in the concept checks. The panel shows the Malmö 0.5 and the Culdesac 40% for comparison, labelled as precedents and not as rules.

## Limits

- **Sources:** the precedent facts come from secondary sources (articles and reports), not from the projects' own design documents.
- **Not found:** open space per apartment for Hammarby Sjöstad, paseo widths at Culdesac, and street widths at Village Homes. The paseo width in the tool (4 to 7 m by plot size) is a design choice, not a measured precedent.
- **Climate:** these places are in temperate or US desert climates. The patterns are adapted with UAE native planting, but shade, irrigation and summer use still need the landscape architect's judgement.
- **Not built:** shared streets (woonerf) with cars, edge parking decks, edible landscape and orchards, and stormwater ponds sized from rainfall.

## Files and tests

- **New:** `web/js/landscape-community.js`.
- **Changed:** `web/js/landscape-organic.js` (patterns), `web/js/landscape.js`, `web/js/landscape-panel.js`.
- **Tests:** `tests/landscape-community.mjs` (49 checks, with the Green Space Factor checked by hand) and `tests/browser_landscape_community_playwright.js`.
- **Results:** 75 of 75 JavaScript suites pass. All four landscape browser checks pass.
- **Screenshots:** `docs/screens_landscape2/community_*.png`.

## Sources

- Vauban: [An almost car-free suburb, where kids roam free (UNC Charlotte Urban Institute)](https://ui.charlotte.edu/story/almost-car-free-suburb-where-kids-roam-free)
- Bo01: [TCPA report with the Malmö Green Space Factor](https://www.tcpa.org.uk/wp-content/uploads/2021/11/EP6_FINAL.pdf)
- Woonerf: [Living street (Wikipedia)](https://en.wikipedia.org/wiki/Living_street)
- Culdesac Tempe: [Culdesac: Car-Free Community (Congress for the New Urbanism)](https://www.cnu.org/node/9126)
- Village Homes: [Eco-Suburbia: the case of Village Homes (MIT)](https://web.mit.edu/nature/archive/student_projects/2007/justinf/11.308/index.html)
