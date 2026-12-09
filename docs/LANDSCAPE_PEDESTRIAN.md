# REA Spacio: pedestrian pavement designed from the 3D model (2026-11-13)

**Role:** Claude Fable 5.2 as project architect.

**Backup taken before the work:** `output/_claude_backups/rea_spacio_pre_pedestrian_2026-11-13.tar.gz`.

## What it does

In the Landscape panel, the section **Pedestrian pavement · from the 3D model** has a **Design pavement** button. It reads the model of the open design option and lays out the walking network.

**What it reads from the model**
- Building footprints.
- Ground-floor doors on outer facades. The building's entry door is its main entrance.
- The street side of the plot (the front edges).
- The surface car park.

**What it draws**
1. **Sidewalk** along the street side, just inside the plot.
2. **A route from every entrance to the street.** Routes take the shortest way around the buildings and the car park, never through them. The main entrance of each building gets the main width; other doors get the secondary width.
3. **Shortcuts between buildings,** where walking via the street would be clearly longer.
4. **A route to the surface car park** from each building's main entrance.
5. **An apron** at each door.

**Settings (yours to choose)**
- Main width, default 3 m, and secondary width, default 1.8 m. These are designer inputs, not authority rules.
- Route style: curved corners or straight runs.

**Other buttons**
- **Shade trees along paths:** places trees beside the routes, alternating sides, using the species and spacing chosen under Trees. Sidr is used when no species is chosen.
- **Remove:** takes out the designed pavement and its shade trees, and leaves the rest of the landscape.

**How it fits with the rest**
- Designing again replaces only the earlier pedestrian pavement.
- It works on top of an organic concept: generate the concept first, then design the pavement.
- Undo works for every step, and the pavement is saved with the design option.

## Figures and checks

- **Entrances connected,** for example "3 of 3".
- **Walk from each entrance to the street,** in metres, with the path width.
- **Total pavement length** and paved area. Overlapping paths are not counted twice.
- **Share of the walking length under tree canopy.** This is geometric cover, measured along the path centre line.
- **Your own targets:** longest walk from an entrance to the street, and minimum shade on the routes. Both appear in the concept checks.

## What it tells you instead of guessing

- **A building with no ground-floor door on an outer facade:** an entrance facing the street is assumed and reported. Add the door to the building to fix its position.
- **An entrance with no clear ground in front of it** (another building, the car park or the boundary is too close): reported as not reachable. It is not routed through a wall.
- **No street side set on the plot:** the first plot edge is used, and the panel says so.
- **A building moved onto a route after the design:** the panel says to design the pavement again.

## Limits

- **Flat ground:** no slopes, ramps, steps or level changes.
- **No kerbs, crossings, tactile paving or drop-off bays.**
- **Width and accessibility rules** of the authority are not checked. Set the widths your project needs.
- **Shade** is canopy cover at mature crown size, not a sun study at a given hour.
- **Routes inside the car park** are not designed. The route stops at the car park edge.
- **Not yet in the exports** (DXF, IFC, Excel) or in the package for Masterplan Twin.

## Files and tests

- **New:** `web/js/landscape-pedestrian.js`.
- **Changed:** `web/js/landscape.js` (figures, two targets), `web/js/landscape-panel.js` (the section).
- **Tests:**
  - `tests/landscape-pedestrian.mjs`: 52 checks. They cover door positions from the model, routes that never cross a building, hand-checked lengths, shade, redesign, the stale check and blocked entrances.
  - `tests/browser_landscape_pedestrian_playwright.js`: the browser check.
- **Results:** 74 of 74 JavaScript suites pass. The three landscape browser checks pass.
- **Screenshots:** `docs/screens_landscape2/pedestrian_*.png`.
