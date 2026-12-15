# REA Spacio web version (hosted)

The same app as the desktop version, started with `SPACIO_HOSTED=1` behind the host's HTTPS. The desktop version on
this PC is unchanged (127.0.0.1, one person, files in `data/`).

## What changes when hosted
- **Sign-in:** one REA account, shared with Masterplan Twin, from the account service (`masterplan_twin/platform/account`):
  - providers: Google (Gmail), Microsoft, Facebook, GitHub; no passwords;
  - app pages redirect to the account sign-in;
  - the API answers 401 with a `login_url`.
- **Projects:** each person's cloud projects live in their own folder (`DATA/users/<account id>/`). Nobody can open
  another person's project, even with its id.
- **Credits:** 500 free per account. One credit per heavy action:
  - an analysis run;
  - an export (IFC, Excel, DXF, Rhino, image, concept package, drawing DXF/SVG);
  - generating towers, floor plans or fixed-size homes.

  Editing, viewing and saving are free. The monthly subscription (Paddle) covers both apps. The browser asks the
  server (`POST /api/credits/use`), and the server asks the account service with its service key.
- **Off in the web version:** features that use this PC's files or local programs:
  - the Masterplan Twin bridge;
  - CAD samples and the ODA converter;
  - ExpoDesignAI;
  - ComfyUI;
  - cloud AI with the server's keys.
- **Outside map and climate services** (OpenStreetMap, Open-Meteo) are limited to 30 calls per person per minute.
- **Account deletion** also deletes that person's cloud projects (`POST /internal/delete-user`, service key only).

## Where a project is kept (both versions)
When creating or importing a project, **Save in**:

| Choice | Where | Notes |
|---|---|---|
| Cloud (web) / This PC (desktop) | the REA server | open from any computer (web) |
| This browser | IndexedDB in this browser | never sent to the server; lost if browser data is cleared; export copies |
| A folder on this computer | `<name>.<id>.rea.json` files in a folder you pick (Chrome, Edge) | never sent to the server; deleted files go to the folder's `.rea-trash` |

Local projects open and save like any other. They are not shared live, and features that need the server copy
(Masterplan Twin concept package) say so.

## Settings
| Variable | Example |
|---|---|
| `SPACIO_HOSTED` | `1` |
| `SPACIO_PUBLIC_ORIGIN` | `https://spacio.example.com` |
| `ACCOUNT_URL` | `https://account.example.com` |
| `ACCOUNT_INTERNAL_URL` | the account service's internal address (optional; defaults to `ACCOUNT_URL`) |
| `ACCOUNT_SERVICE_KEY` | the same `SERVICE_KEY` as the account service (32+ random characters) |
| `SPACIO_DATA_DIR` | a persistent volume, e.g. `/data` |
| `PORT` | given by the host |

The server refuses to start in hosted mode if any of these are missing.

## Tests
- `tests/test_hosted.py`: sign-in required, per-person isolation, credits, desktop-only features off, cross-site and
  host checks, account deletion hook, rate limit.
- `tests/browser_local_storage_playwright.js`: browser and folder projects; nothing reaches the server.

Confidential projects (C3085 and others) stay on the desktop version. Never copy `data/` to a hosted server.
