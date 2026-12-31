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
- **Working together:** the owner invites with a link that carries a role (`teamwork.py`). The server decides from the owner's file:

  | | owner | editor | viewer |
  |---|---|---|---|
  | open, studies, files, own copy, see who takes part | yes | yes | yes |
  | save, comments, go back to an earlier version | yes | yes | no |
  | invite, roles, remove, stop links, client links, Confidential, delete | yes | no | no |

  Removing somebody ends all open links; making somebody a viewer ends the open links for editing. Members and links from before there
  were roles count as editors. A viewer's page saves nothing and puts back what changed (`web/js/view-only.js`). An invite link never
  reaches the sign-in page: a number that works once within 30 minutes stands for it.
- **Credits:** the free credits, the price of every action and the plans stand in one table of the account service
  (`platform/account/app/plans.py` and its settings); the browser gets them with `/api/hosted` and holds no number of its own.
  Heavy actions are:
  - an analysis run;
  - an export (IFC, Excel, DXF, Rhino, image, concept package, drawing DXF/SVG);
  - generating towers, floor plans or fixed-size homes.

  Editing, viewing and saving are free. The subscription (Paddle) covers both apps. The browser asks the
  server (`POST /api/credits/use`), and the server asks the account service with its service key.

  Every paid button goes through `paid(action, make)` in `web/js/util.js`: (1) could it be paid, without taking anything, (2) the
  work, (3) the credit, (4) the result is handed over. Work that is refused or fails takes nothing. The same press is counted once,
  also when its answer got lost. When the result cannot be shown after all, `POST /api/credits/undo` gives the credit back. A live
  link is charged by the server inside `/api/shares`; when it is not sure whether the charge went through, it asks for the credit back
  (`data/undo/`, tried again after a restart). A new paid action needs a line in `docs/paid-actions.json` and in `plans.py`.
- **Off in the web version:** features that use this PC's files or local programs:
  - the Masterplan Twin bridge;
  - CAD samples and the ODA converter;
  - ExpoDesignAI;
  - ComfyUI;
  - every AI function: the page hides them, asks the server nothing about AI (`web/js/ai-consent.js`), and the server refuses
    `/api/ai/*`. Words instead: "AI is available in the desktop version".
- **Outside map and climate services** (OpenStreetMap, Open-Meteo) are limited to 30 calls per person per minute.
- **Subscription states** come from the account service with `/api/hosted` (`subscription.state`: none, active, ending, past_due, paused,
  ended). The account button and its menu say a failed payment, a pause, the last day and the end (`planState` in
  `web/js/account-menu.js`). Somebody whose payment failed is led to the card, never to a second subscription.
- **Account deletion** is asked for on the account page and carried out here by the account service (service key only):
  - `POST /internal/account-summary`: how many projects, links and answers would go, and which projects other people work in.
  - `GET /api/account/copy.zip`: the person's own copy of their projects (signed in, 3 a minute).
  - `POST /internal/delete-user`: removes the person's folder (projects, trash, earlier versions, pictures), client links with their
    answers, invite links, memberships, presence and remembered sign-ins. It can be asked again and answers 500 when anything is left.
  - What the person wrote in other people's projects stays under the words "Former member". `traces.py` notes for shared projects which
    account wrote a comment or saved a version (`users/<owner>/authors/`, never sent to a browser). For what was written before
    this was noted, only the name tells.
  - Tests: `tests/test_account_deletion.py`, `tests/browser_subscription_states_playwright.js`, and with all three services
    `platform/account/tests/browser/deletion_playwright.js` in the Hub's repository.

## A new version while people have the app open
- `GET /api/version` (no sign-in) gives `{"build": "..."}`: a hash over `web/` and the server files. It changes when a served file changes.
  Hosted pages carry the same value in `<meta name="app-build">`.
- An open tab asks when it loads, when it comes to the front (at most every 30 seconds) and every 5 minutes (`web/js/new-version.js`).
  When the values differ it shows a notice with one button, Reload, in English or Arabic. The notice cannot be closed.
- The app never reloads by itself. The button saves first; if saving fails or two versions meet, it stays on the page and says so.
- The desktop version never asks. Test: `tests/test_new_version.py`, `tests/browser_new_version_playwright.js`.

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

Confidential projects stay on the desktop version. Never copy `data/` to a hosted server.

## Sending a design to ArchiTwin Hub

- `POST /api/twin/publish` needs `source_id` (the project) and `project_id` (the Hub project). Nothing is chosen for the person.
- The server signs the person in at the Hub with their account session (`GET /api/auth/rea`), keeps the Hub session in memory for ten
  minutes, follows no redirect, reads at most 4 MB and never shows the inner address. 30 requests a minute for each person.
- A confidential project only goes to a Hub project that is marked confidential. Both servers check it: this one reads the saved
  project, the Hub reads the mark in the package (`project.confidential`).
- `TWIN_INTERNAL_URL` and `TWIN_PUBLIC_URL` must be set (both compose files do). Without them the window says that the Hub is not connected.

## AI (desktop version only)

- Off unless `SPACIO_ENABLE_CLOUD_AI=1` and a key are set on the computer.
- One gate for every request (`aiGate`): refused for a confidential project; asked once for each project, service and kind of data,
  until the page is loaded again. The server refuses a request that names no project.
- An answer is only a proposal: figures before and after, then Apply. A new layout is added beside the other designs.
- The assistant that talks to a program on the same computer asks before every change, and gets nothing of a confidential project.
