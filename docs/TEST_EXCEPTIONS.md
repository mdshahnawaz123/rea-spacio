# Tests outside the automatic suite

Phase 7 (31 December 2026). The suites end with 0 failed: `python tools/checks/run.py unit server browser` here, and the suites of the
Hub's repository (`docs/AUTOMATIC_TESTS.md` there). There are no accepted failures any more.

## Only on the owner's computer

These tests need something that is never in the repository. On any other computer the runner reports them as "not possible here", never as
passed (`tests/only-on-owners-pc.txt`).

| Test | What it needs |
|---|---|
| `tests/residential_masterplan_recheck.mjs`, `tests/residential_workflow.mjs`, `tests/test_release_blockers_recheck.mjs`, `tests/test_corridor_tiling.mjs` | the private drawing of a real plot |
| `tests/test_browser_residential_workflow.js` | the same drawing; started by hand with Chrome on Windows |
| `test_backend.py::test_expo_generative_endpoint` | the separate ExpoDesignAI program (optional) |

## Depends on what is on the computer

`backend/tests/test_api_routing.py::test_api_projects_returns_json_while_web_dist_exists` (Hub) needs the built screen `web/dist`
(`npm run build`). Without it the test fails for that reason only; with it, it passes. Build the screen before the suite.

## Brought up to date in phase 7

- Hub `test_concepts.py` with the real engine (`MT_TEST_SPACIO_DIR`, on Windows by itself `C:\3EH\rea_spacio`): the sample packages were made
  again with today's engine (`tools/rerun-concept-package.mjs`); net area 12,720 m2 instead of 12,695 m2, the same homes, storeys and parking. The
  old samples had hidden two real faults, now corrected in the Hub: parking bays counted as homes, and the roof level counted as a storey.
- `tests/test_browser_beta_regressions.js`: two people saving are joined by themselves; the question "two versions" comes only when that cannot
  work; the AI question of phase 5. It now runs in the browser suite on every computer.
- `tests/test_browser_startup.js`: loads the Excel library before the export, as the app does. Also in the browser suite now.
- Hub `test_mcp_server.py::test_mcp_tools_list` and `test_live_mcp_and_ai.py::test_live_mcp_server_stdio_process`: 18 AI tools, 12 of the Hub
  and 6 of ArchiTwin Concept.
- The Windows-only failure of `tests/test_serving.py` (304 instead of 200) was corrected earlier: the server decides by the content of a file,
  not by its time and size.
