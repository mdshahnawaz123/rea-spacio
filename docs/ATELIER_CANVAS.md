# REA Spacio - Atelier Node Canvas, First Version (2026-11-15)

App: `C:\3EH\rea_spacio`. Backup before the change: `output/_claude_backups/rea_spacio_pre_atelier_2026-11-15.tar.gz`.

## What it is
Atelier is REA Spacio's own canvas of connected blocks, built on the same working principle as node-based AI canvases such as FLORA: blocks hold text or images, an output is wired to an input, running a block uses what flows in and passes its result on. It is an original design with its own name, look and wording.

Open it with **✦ Atelier** in the top bar.

## Blocks
| Block | What it does | Runs on |
|---|---|---|
| Text | A brief, a prompt or a note | – |
| Image | A sketch, photo or drawing you add (choose, drop or paste) | – |
| 3D view | Captures the current 3D view of your design | this computer |
| Design figures | The design's measured figures as text (GFA, FAR, homes, storeys, checks) | this computer |
| Brief to massing | Reads a written brief by fixed rules and proposes a massing; "Create this design" adds it as a new design option | this computer |
| Generate image | Makes 1 to 4 images from text and an optional reference image, in one of five looks | the local image engine (ComfyUI) |

## How it works
- Drag from the dot on the right of a block to a dot on the left of another. Grey wires carry text, gold wires carry images. A wrong connection is refused with the reason.
- Several text blocks into one input are joined top to bottom. An image input takes one image.
- **Generate** on a block runs it, running anything upstream that has not been run. **Run all** runs the whole board in order.
- If you edit something upstream, finished blocks after it are marked "Out of date" until run again.
- If a block fails, the reason stays on the block and blocks after it are not run. No picture is ever made up.
- Pick one of several variations to pass on. **Present** shows the board's pictures full screen.
- Workflows (ready-made boards): Brief to concept package; One view, three moods; Sketch to render.
- Drag the background to pan, wheel to zoom, Delete removes the selected block, click a wire to remove it.

## Where things are kept and what leaves the computer
- Nothing leaves the computer. Image generation calls only the local engine (`provider: local`), so it is allowed for confidential projects.
- Boards are saved in this browser (IndexedDB), one per project. **Export** writes a board file; **Import** loads one.

## What is not in this first version
- Video generation, and the 50+ cloud models a commercial canvas offers. Only the local image engine and its five looks.
- Text written by an AI model (summaries, prompt rewriting). Text blocks are typed; figures and the brief reader are rule-based.
- Team features: live collaboration, comments, shared libraries.
- Undo on the canvas, grouping, copy and paste of blocks.
- Boards are not stored with the project on the server, so they do not follow the project to another computer without Export.

## Verification status
- Model and run engine: `tests/atelier-graph.mjs`, 46 checks.
- Browser check `tests/browser_atelier_playwright.js` passes: dragging, wiring, refusing a wrong wire, a failed generation shown as failed, variations, out-of-date marking, the full "Brief to concept package" workflow, creating the design, presenting, and the board surviving a reload.
- In that browser check the image engine was replaced by a stand-in at the network edge (the test machine has no ComfyUI). **Image generation has not yet been run against the real ComfyUI on the owner's computer.** The call used is the existing `/api/ai/render` local path that the AI Studio already uses.
- `node tests/run_all_mjs.js`: 82 of 82 suites pass.

## Code
- `web/js/atelier-graph.js`: board model, wiring rules, run engine, workflows, save and load.
- `web/js/atelier-ui.js`: the canvas screen. `web/js/app.js`: `setupAtelier` wiring, `window.__atelier`. `web/app.html`: `#btn-atelier`.

## Added 2026-11-15: Floor plans from a prompt, on your own building outline
New block **Floor plans** and workflow **Floor plans from a prompt**.

How to use it
1. Open Atelier, choose the workflow "Floor plans from a prompt" (or add a Text block and a Floor plans block and connect them).
2. Write what homes you want, e.g. "Mostly 2-bed with some 1-bed, about 12 apartments per floor". Choose the building in the block.
3. **Draw floor plans** gives up to four different plans inside the building outline, each a drawing with its figures: Closest to your brief, Closest unit mix, Most homes, Most efficient, Largest homes (duplicates are dropped).
4. Pick one and press **Create design option with this plan**. A new design option is added; the outline, the original option and the project unit mix are not changed.

What the prompt can say
- Unit mix: "60% 2-bed, 30% 1-bed, 10% studio"; "mostly 2-bed with some studios"; "only 1-bed and 2-bed"; "no studios"; "family apartments"; "compact units".
- Home sizes: "2-bed 110 m2", "studios of 35 sqm".
- "about 8 apartments per floor"; "corridor 2 m"; "unit depth 8 m"; "maximum apartments"; "best efficiency"; "good daylight".
- Anything else is listed as "Not understood (ignored)".

How the plans are made
- The prompt is read by fixed rules on this computer (`floor-plan-prompt.js`: `parsePlanPrompt`). No AI service is used.
- The existing layout engine draws each plan in the real outline at several home depths with the prompt's mix; every figure (homes, efficiency, escape distance, stairs, lifts) is measured from the drawn plan (`planOptions`, `planSvg`).
- The chosen plan is stored on the building as `planFit` (home depth, and the unit mix and corridor width if the prompt set them).

Limits
- The plans are at apartment level: homes, corridor and cores. Rooms inside an apartment (bedrooms, kitchens, bathrooms, doors, furniture) are not drawn.
- The core is the layout engine's concept core (a reserved zone sized for the stairs and lifts), not a detailed stair and lift layout.
- Residential buildings only; buildings with a hand-drawn core plan are kept as drawn.
- Options differ by home depth and mix. Different corridor types or core positions are not tried.
- Homes at the ends of a block can come out larger than asked and are labelled by their real size.

Tests: `tests/floor-plan-prompt.mjs` (56 checks), `tests/atelier-graph.mjs` (54), browser `tests/browser_atelier_plans_playwright.js` (real plans drawn, picked, made a design option, saved). `node tests/run_all_mjs.js`: 83 of 83.

## Added 2026-11-15: Rooms inside each apartment, checked against DBC Table B.3
Every floor plan option now shows the rooms inside each home and reports how many homes meet the Dubai Building Code room sizes.

How rooms are set out (`web/js/apartment-rooms.js`)
- Each home is split into a corridor-side band (entry hall, kitchen, bathrooms: no window needed) and a facade-side band (living room and bedrooms).
- Bedrooms are given the code minimum width (3 m, or wider if needed to reach 10.5 m²); the living room takes the rest of the facade.
- Bathrooms: 1 for studio and 1-bed, 2 for 2-bed and 3-bed, 3 for 4-bed, as a 1.9 m module. Entry hall 1.4 m. These two modules are concept values, not code values.
- The kitchen is "Kitchen" when it reaches the enclosed-kitchen minimum, otherwise "Open kitchen".
- Rooms are clipped to the home's real outline, so all areas are measured.

Checks, each with its clause (DBC 2021, read in the official text)
- Living room and bedrooms: at least 10.5 m² and 3 m wide (Table B.3).
- Studio: at least 21 m² including bathroom and kitchen (Table B.3).
- Enclosed kitchen: at least 5.4 m² and 1.8 m wide (Table B.3).
- Room depth at most 3 × the window wall width (B.6.5.2.2).
- "Bedrooms that fit": if a 2-bed home is too narrow for two code-size bedrooms, only the ones that fit are drawn and the shortfall is reported.

What you see
- The plan drawing shows rooms with names and areas; homes that do not meet the sizes are outlined in red, and the title line says "N of M homes meet the DBC room sizes".
- The Atelier block shows the same count and which checks were not met.

Limits
- Homes with an irregular outline (under 80% of their bounding rectangle, typically corner and end homes) get no room layout and are flagged; they are not given made-up rooms.
- No doors, no wall thickness, no furniture, no windows. Bathrooms and the entry hall are fixed modules.
- Rooms appear in the plan drawings in Atelier. The 3D floor view in the workspace still shows homes without rooms.
- In the 72 × 21 m test slab, 10 of 13 homes met the room sizes; the 3 others were irregular end homes.

Tests: `tests/apartment-rooms.mjs` (70 checks: hand-checked rectangles, rotation, each unit type, honest failures, and real generated plans). `node tests/run_all_mjs.js`: 84 of 84. Browser check `browser_atelier_plans_playwright.js` passes.
