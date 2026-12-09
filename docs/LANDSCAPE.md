# Landscape layer

Date: 2026-11-05.

**Open:** **Landscape** at the top right. Landscape belongs to the **design option** that's open, so each alternative has its own.

## What you can do

- **Zones:** pick a type, then **Draw outline** or **Rectangle** on the plot. The types are:
  - lawn and planting bed (softscape);
  - paving / plaza, road / drop-off, play area and pool deck (hardscape);
  - water feature.

  While you draw, the panel shrinks to its title bar so the plot stays free. Press Esc to cancel.
- **Roof garden on selected building:** lawn or planting over the whole roof, set back 1.5 m from the edge. It moves with the building when you add or remove floors.
- **Trees:** **Place trees** (click each position, at least 2, then Enter) or **Tree row** (click along a street or edge; one tree every N m along the line). The crown diameter is adjustable. **Remove all trees** clears them.
- **Figures** (live):
  - green area % of the plot (ground softscape plus roof gardens);
  - tree canopy % of open ground;
  - number of trees;
  - open ground, softscape, hardscape, water, roof gardens, and what isn't landscaped yet;
  - **landscape cost**.
- **Your rates and targets:** rates per m² for each type, per tree, and a roof-garden extra. They **start at 0**, so you enter your own. Targets are optional: minimum green %, minimum canopy %, and one tree per N surface bays. They appear as checks in the Landscape group, labelled as your own targets, not authority rules.
- **Undo** works for every landscape edit.
- **What if?** also shows green %, canopy, trees and landscape cost, and the landscape rates and targets can be changed from there.

## Rules

- **Areas** are the drawn outlines **clipped to the open plot** (the plot minus building footprints). Any part under a building or beyond the boundary isn't counted, and the panel says so.
- **Overlaps:** a zone drawn later sits on top of an earlier one, so each part of the ground is counted once.
- **Trees** inside a building or outside the plot aren't counted, and the panel says so. **Canopy** is the union of crowns (overlaps counted once), clipped to the open ground. It's geometric cover, not a sun or shade simulation.
- **Cost** is Σ area × your rate + trees × tree rate + roof area × roof extra. It's added to construction cost in the feasibility figures. With no landscape it's 0 and every existing figure is unchanged.
- **Engine:** `landscapeFigures()` runs inside `computeDesign`, so the figures, checks, What-if and schedules all read the same numbers.

## Also fixed

Undo didn't restore the **brief** or the **feasibility rates**. So a What-if change to, for example, the sale price couldn't be undone. The undo snapshot now includes them, plus the landscape settings.

## Files

New:
- `web/js/landscape.js` (engine);
- `web/js/landscape-panel.js` (panel);
- `tests/landscape.mjs`;
- `tests/browser_landscape_playwright.js`.

Changed (small edits):

| File | Change |
|---|---|
| `metrics.js` | 1 line: compute the landscape |
| `feasibility.js` | landscape cost in construction |
| `checks.js` | Landscape checks, only when a target is set |
| `impact-ledger.js` | landscape lines, rates and targets |
| `scene.js` | `setLandscape()`; "free" points for tree placement |
| `app.js` | undo snapshot; drawing hooks; panel start; 3D refresh |

Backup before this work: `output/_claude_backups/rea_spacio_pre_landscape_2026-11-05.tar.gz`.

## Tests

- **`tests/landscape.mjs`:**
  - no landscape means feasibility is unchanged;
  - exact zone areas, with the building part excluded and later zones on top;
  - roof garden;
  - tree counting and canopy;
  - tree-row spacing;
  - refusals;
  - cost added to construction exactly once;
  - target checks;
  - What-if lines;
  - determinism.
- **All JS suites:** 68 of 68 pass.
- **`tests/browser_landscape_playwright.js`:**
  - a lawn drawn with a **real mouse drag**;
  - a tree row of 6;
  - a roof garden and the 3D meshes;
  - rates giving a cost (AED 94,900, matching the hand calculation) and the target check;
  - undo step by step;
  - the What-if sale-price undo;
  - the landscape saved with the design option;
  - no page errors.
- The What-if browser check still passes.

## Not yet

- Landscape in the DXF, IFC and XLSX exports, and in the package sent to Masterplan Twin (Phase 2).
- Editing a zone's corners after drawing it. For now, delete it and redraw, or use Undo.
- Plant schedules by species, irrigation, levels and grading, and a shade/sun simulation of the trees.
- Not yet run on the Windows machine.
