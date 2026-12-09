# REA Spacio - Face Push/Pull on Selected Floors and Written Requirements to Massing (2026-11-14)

App: `C:\3EH\rea_spacio`. Backups before the change: `output/_claude_backups/rea_spacio_pre_face_range_2026-11-13.tar.gz` and `rea_spacio_pre_requirements_2026-11-14.tar.gz`.

## 1. Face push/pull on selected floors

Use case: a 10-storey building where only the 5th floor and above should be extended.

How to use it
1. Select the building (click the roof). A bar appears above the tool bar: **Push / pull a face on: the whole building / floors [from] to [to]**.
2. Choose **floors**, enter 5 and 10 (1 = ground floor).
3. Hover a wall: only those floors of the wall are highlighted. Drag the wall out or in. On release the building becomes stacked volumes in one group (here: floors 1–4 unchanged, floors 5–10 larger).
4. Ctrl+Z undoes it in one step.

Rules (the same ones the existing floor-range tool uses)
- Straight walls only; the move must be at least 0.1 m.
- The stacked parts must keep more than half of the footprint overlapping (support check).
- Refused, with the reason shown, when there are doors placed on the edited floors, when the roof is not flat and the top floor is edited, or when a manual core or corridor would be cut.

Code
- `web/js/floor-range-footprint.js`: `pushFloorRangeFace(source, from, through, edge, depth, id)` (floors 0-based, inclusive); shares `editFloorRange` with the existing partial-edge tool.
- `web/js/scene.js`: `setFaceRange`, `faceRangeActive`, `dragFaceRange`, drag kind `facerange`, range-aware highlight.
- `web/js/app.js`: `updateFaceBar` (bar `#face-range`), `pushFaceOnFloors`, `applyFloorRangeResult`.

## 2. Describe your building (written requirements to massing)

Open it with the ✍ button in the bottom tool bar, or **Write requirements…** in the plot drawer.

1. Write the requirements, e.g. "20 floor residential tower with a 2 storey retail podium, 30,000 m2 GFA".
2. **Read requirements** lists what was understood, what was assumed, and any words that were not understood (these are ignored and shown, never guessed).
3. It shows the massing that will be created (form, storeys, GFA, FAR, site coverage) and any shortfall against the request.
4. **Create massing** adds it as a new design option named "Brief: <form>". The current design is kept. The understood figures are written into the project brief.

What it reads
- Building form: tower, podium and towers, courtyard, U-block, L-block, slabs. If none is named, the form that fits the figures best is chosen and this is stated.
- Storeys: "12 floors", "G+12" (13 storeys), "up to 15 storeys" (a cap). Podium: "2 storey podium", "no podium".
- GFA in m² or sq ft (converted), "45k sqm"; FAR; site coverage %; max height; floor height; setbacks (all sides or front/side/rear); tower floor plate.
- Uses: residential, office, retail, hotel, with or without percentages.
- "200 apartments": converted to a target GFA using the project's own unit mix and an 80% net-to-gross assumption, which is shown to the user.
- Plot size in the text is ignored; the drawn plot is used, and the user is told.

How the massing is made
- The same typology generator as the one-click options (`generate.js`), so results stay inside the buildable area, FAR, coverage and height limits.
- When an exact number of storeys is asked for, the footprint is slimmed until the building reaches that number within the GFA.
- When only storeys are given, the building is as large as the plot limits allow.
- If the request cannot be met (for example 60,000 m² in 3 storeys) the nearest result is built and the shortfall is stated.

Privacy: the text is read in the browser by fixed rules. No AI service is called and nothing leaves the computer, so it works for confidential projects and with cloud AI switched off. The existing AI Chat (cloud, own API key) is unchanged.

Limits
- It reads the patterns listed above, not free language. Anything else appears under "Not understood".
- The number of towers cannot be forced; the generator places one or two depending on the podium size.
- Hotel plus residential in one text is drawn as one use.

Code
- `web/js/requirements-massing.js`: `parseRequirements(text, brief, units)`, `massingFromRequirements(req, ctx)`.
- `web/js/requirements-panel.js`: `setupRequirements`, panel `#req-panel`.
- `web/js/app.js`: `previewRequirements`, `createFromRequirements`; `web/app.html`: `#btool-describe`, plot drawer card.

## Tests (2026-11-14)
- `node tests/run_all_mjs.js`: 77 of 77 suites pass (new: `floor-range-face.mjs` 24 checks, `requirements-massing.mjs` 52 checks).
- Browser checks pass: `browser_face_range_playwright.js`, `browser_requirements_playwright.js`, and the earlier `browser_face_pushpull_playwright.js` and `browser_shape_tools_playwright.js`.
- Screenshots: `docs/screens_massing/`.
