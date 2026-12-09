# REA Spacio: draw a plot or building in any shape (2026-11-13)

**Backup taken before the change:** `output/_claude_backups/rea_spacio_pre_shape_chooser_2026-11-13.tar.gz`.

## The problem

The bottom toolbar's Plot and Building buttons only started the rectangle tool. The polygon tool and the line-building tool already existed, but they were reachable only by the D key, the pencil icon or the Building side panel, so they were easy to miss.

## What changed

Clicking **Building** or **Plot** on the bottom toolbar now shows a small shape bar above it.

| Shape | How to draw | Plot | Building |
|---|---|---|---|
| ▭ Rectangle | Drag on the ground | ✅ | ✅ |
| ⬠ Any shape | Click each corner; double-click, Enter or the first corner finishes | ✅ | ✅ |
| ╱ Line | Click the start and each turn; double-click or Enter finishes. The building follows the line at the width you set. | — | ✅ |

- **Line width:** set it in the box next to Line. The default is 12 m.
- **Remembered choice:** the last shape you used for each tool is selected the next time.
- **While drawing:** Esc cancels, and Backspace removes the last point of a line.
- **When finished:** the shape bar closes. Undo removes the building or restores the old plot.
- **Toolbar tooltips** now say what each of these buttons does. The chain-link button starts a line building directly.

## Files and tests

- **Changed:** `web/js/app.js` (shape bar, about 60 lines) and `web/app.html` (three tooltips).
- **New test:** `tests/browser_shape_tools_playwright.js`. With real mouse clicks it draws a six-corner L-shaped building, a bent line building 10 m wide and a five-sided plot, then checks Esc and saving.
- **Results:** the browser check passes, 75 of 75 JavaScript suites pass, and the syntax check passes.
- **Screenshots:** `docs/screens_landscape2/shape_*.png`.
