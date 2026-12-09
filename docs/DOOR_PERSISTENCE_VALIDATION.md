# Door and entry persistence validation — 9 November 2026

Added server-side validation for explicit facade doors and selected building entry references at the project create/update boundary. The validator now rejects malformed plans, duplicate/empty door IDs, invalid floor/facade references, non-finite or out-of-range dimensions, too many doors, and entry IDs that do not reference a saved door. The dimensional limits match the existing editor controls; footprint length, facade topology, slab clearance, geometric door overlap, and corridor reachability still require generated geometry and remain checked in the deterministic client workflow.

Legacy projects without door plans remain valid. A selected entry door without a door plan is rejected because it cannot resolve to real access geometry. Existing project files were not migrated or edited.

Modified files: `server.py`, `tests/test_door_persistence_validation.py`, `docs/CURRENT_WORKFLOW_GAPS.md`, `README.md`, and this report.

Verification: full Python unittest discovery passed all 22 tests, including the three new persistence cases, existing stair validator cases, and HTTP integration tests. The HTTP suite required loopback access to bind its ephemeral test server. Existing recovery coverage prints an expected injected disk-quota warning and passes. No AI providers, project data, credentials, or external deployments were used.

Limitations: this is shape/range and reference validation, not proof that a saved door fits a particular facade or connects to an accessible public route. The project validator still does not exhaustively validate every nested project field. Stair/lift structural design, semantic IFC interoperability, and authority approvals remain unverified.
