# Confidential projects (2026-11-09)

Click the **Confidential** chip next to the project name in the top bar. A confidential project is never sent to cloud AI.

There are two locks:

1. **Browser.** `api()` in `web/js/util.js` refuses every cloud AI call (`/api/ai/chat`, `optimize`, `redraw`, `render`, `copilot`) for a confidential project before anything is sent. Every AI call names the open project in `project_id`.
2. **Server.** `server.py` reads the saved project named in `project_id` and answers 403 before any outbound call. A bad id gives 400, and an unknown project gives 404.

Local rendering on this PC (`provider: comfyui/local`) is still allowed, because nothing leaves the machine.

The flag is `project.confidential` (true/false; anything else is refused when saving). Undo does not change it, and the switch saves at once.

**Limit:** a request with no `project_id` is not checked against a project. The app always sends one. The server only listens on this PC (127.0.0.1) and refuses cross-site requests.

Also in this change: the Gemini key is sent in the `x-goog-api-key` header, no longer in the URL.

**Tests:**
- `tests/confidential.mjs`: the browser lock.
- `tests/test_confidential.py`: the server lock; no outbound call for a confidential project; the key is not in the URL; local render is allowed.
- `tests/browser_confidential_playwright.js`: the chip, an immediate save, the block, and the flag surviving a reload.
