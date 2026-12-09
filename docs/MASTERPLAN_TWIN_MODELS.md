# Using a Masterplan Twin model in REA Spacio (contract 1)

16 November 2026. REA Spacio does not read IFC files. Masterplan Twin already holds, reads and versions them,
so REA Spacio asks it for the part early design needs: storeys, their plan footprints, and the rooms and
homes on them.

Backup before this change: `output/_claude_backups/rea_spacio_pre_mtbridge_2026-11-16.tar.gz`.

## Setting it up, once
1. In Masterplan Twin, an administrator makes a read-only key (`POST /api/api-tokens`). It is shown once.
2. In REA Spacio, press **⇄ Model**, enter the address of Masterplan Twin (for example
   `http://127.0.0.1:8810`) and paste the key, then **Connect**.

The key is held by REA Spacio's own server in `data/bridge/settings.json` and is never sent to the browser.
Only an address on this computer (127.0.0.1 or localhost) is accepted.

## Using a model
- **Read** a model: its storeys, footprints, rooms and homes come across, and the panel reports what arrived
  and anything that could not be read.
- **Place it**: it is centred on your plot, keeping the model's own rotation. Adjust east, north and turn by
  hand, or press **Centre on plot** again.
- **Create a design from it**: storeys with the same footprint are stacked into one building, so a 10-storey
  tower with a setback becomes two editable buildings. Everything in REA Spacio then works on it: footprint
  editing, face push and pull, floor plans, landscape, parking and the code checks.
- **Add as context**: the building footprint and height become a read-only neighbour for shadow and views.

Each imported design records which model, which version and which file checksum it came from, and the rooms
measured in the model are kept beside it.

## Working when Masterplan Twin is off
Every outline read is saved in `data/bridge/cache/`. The panel lists those under **Saved on this computer**
and opens them without calling out. Removing the connection keeps them.

## Limits
- **Storeys and footprints, not the model.** No walls, doors, windows or materials; for the full model, use
  Masterplan Twin.
- **No site boundary yet.** Masterplan Twin does not read IfcSite geometry, so the plot is not set from the
  model; draw or keep your own.
- **No coordinate matching.** The model's georeference is reported, but a REA Spacio plot has no survey
  position, so placement is by centring and by hand, and the panel says so.
- **Rooms are measured, not used for layout.** They are kept beside the design; the layout engine still
  generates its own homes.
- **Importing needs Masterplan Twin running** and signed in with a key; designing afterwards does not.
- **One-way.** Changes made here do not go back into the model. Handing a concept the other way is the
  existing concept package (`CONCEPT_PACKAGE_V0.md`).

## Contract
Both sides state a contract number and refuse one they do not know, rather than reading the wrong thing:
`CONTRACT` in `web/js/mt-bridge.js`, `BRIDGE_CONTRACT` in `server.py`, and `CONTRACT` in Masterplan Twin's
`backend/app/concept_outline.py`. Its full shape is in Masterplan Twin's `docs/MODEL_BRIDGE.md`.

## Code
- `web/js/mt-bridge.js` — the outline turned into REA Spacio geometry: `contractProblem`, `stackStoreys`,
  `outlineToMasses`, `outlineToContext`, `outlineRooms`, `autoPlace`, `outlineSummary`.
- `web/js/mt-panel.js` — the panel. `web/js/app.js` — `createDesignFromModel`, `addContextFromModel`.
- `server.py` — `/api/bridge/settings`, `/api/bridge/models`, `/api/bridge/outline`, `/api/bridge/cache`.

## Verification (16 November 2026)
- `tests/mt-bridge.mjs` (55 checks): the contract, stacking storeys, buildings that remember their model,
  rotation and movement, gaps in a model reported rather than invented, context, rooms with their home,
  placement and what it says about why.
- `tests/test_bridge.py` (12 tests): the key kept out of the browser, an address off this computer refused,
  a bad key and an unreachable Masterplan Twin reported, a contract it cannot read refused, a working
  connection surviving a failed change, reading and caching, the saved copy used when Masterplan Twin is off,
  and removing the connection keeping the saved models.
- `tests/browser_mt_bridge_playwright.js`: the whole flow in the browser, with Masterplan Twin stood in for at
  the network edge — connect, read, place, create a design, edit its footprint, add context, work offline from
  the saved copy, and refuse an unknown contract.
- `node tests/run_all_mjs.js`: 86 of 86 suites pass.
