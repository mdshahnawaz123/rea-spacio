# Stair persistence validation — 6 November 2026

Closed the specific server-side stair input gap reproduced in the 5 November audit. Project creation and updates already share the project validator; it now rejects malformed corePlan containers, non-object core/route rows, more than 24 core/route items, non-boolean concept stair toggles, unsupported directions, non-object stair settings and non-finite/out-of-range stair dimensions. Absent plans and legacy partial settings remain supported; missing dimensions inherit existing generator defaults.

This adds persistence-boundary validation, not geometry generation or approval. Complete validation of core geometry, served ranges, routes, door plans and every other nested project field remains pending. Existing saved files were not migrated or edited. The historical audit remains a record of the earlier reproduction; this report supersedes its stair-settings/container subfinding only.

Modified files: server.py (shared validator helper/call), tests/test_stair_validation.py (three regressions), docs/CURRENT_WORKFLOW_GAPS.md, README.md and this report.

Verification: all 19 backend unittest tests passed, including the three new malformed-input/legacy tests and the existing project lifecycle, conflict, recovery and mocked-provider tests. The disk-quota warning is the intentional recovery test. Frontend source was unchanged; JavaScript/browser tests were not rerun. No user projects, keys or Masterplan Twin files were changed; no paid AI calls, dependency/model installation or external deployment occurred.
