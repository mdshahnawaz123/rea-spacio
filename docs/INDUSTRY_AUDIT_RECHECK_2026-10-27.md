# REA Spacio — remediation recheck

Date: 27 October 2026. Follow-up to `INDUSTRY_AUDIT_2026-10-27.md`.

## Decision

The remediation has materially improved the application. All currently available JavaScript regression suites and the isolated backend tests passed. Nevertheless, the work is not complete: unrestricted LAN access remains possible through the supplied launcher; recovery rotation discards the wrong versions; project and AI validation remain incomplete. Continue local concept work with those limitations; hold general LAN deployment and professional compliance reliance.

This is an independent source and automated-test recheck, not a live browser usability assessment, penetration-test certification or engineering approval. Application code and user projects were not edited. Test outputs and this report were added. Credential validity/revocation was not tested.

## Test results

| Verification | Result |
|---|---|
| Original JavaScript suites | 49/49 passed, previously 47/49 |
| Three new AI/separation/glazing suites | 3/3 passed |
| Total JavaScript suites | **52/52 passed** |
| Isolated Python backend/adapter tests | **11/11 passed**, previously 9/9 |
| Live Expo integration | Excluded; depends on a separate local project and runtime |
| Provider/GPU integration | Provider calls and GPU status mocked; real credentials not used |
| Additional synthetic recovery/validation probes | Defects reproduced below |

Results are recorded in `audit-recheck-js-results-2026-10-27.json` and `audit-recheck-python-results-2026-10-27.txt`. The green suite does not cover all the newly discovered edge cases.

## Original findings: current status

| Original finding | Status | Evidence / remaining scope |
|---|---|---|
| F01: no LAN identity/permissions | **Open; partial mitigation** | Direct `--lan` requires an override, but `run_lan.bat` automatically sets it. No backend authentication, project permissions or TLS added. SSO buttons removed and profile screen relabelled. |
| F02: client credentials | **Code remediation verified; owner action unverified** | Default provider key removed; startup purges three legacy localStorage key entries. Targeted provider-pattern scan found no matching literals in inspected application/test text. This does not verify revocation or cleanse previous copies/history. |
| F03: ineffective cloud-disable setting | **Route gate verified** | Active routes now enforce `SPACIO_ENABLE_CLOUD_AI` and read credentials from server environment. Status includes Gemini and reflects enablement. Separate provider implementations in server.py and ai_adapters.py still exist. |
| F04: unsafe AI edits | **Partially fixed** | Unknown/empty/ambiguous targets now rejected; modifications are validated before application. Exact unique names remain supported, rather than stable IDs only. Invalid input edge cases and silent use coercion remain. |
| F05: touching buildings pass separation | **Original case fixed** | New regression passes for independent touching buildings. Connected-component exemptions need stricter semantics and coverage; see follow-up note. |
| F06: glazing ignored by energy | **Original sensitivity defect fixed** | Building-level WWR now affects the simplified energy calculation. This remains a ratio approximation, not measured facade-aperture heat transfer or independently benchmarked energy modelling. |
| F07: roof 30 mm above height | **Fixed in tested scope** | Roof solid offset removed; original floors and parametric suites now pass. |
| F08: stale save bypass/schema weakness | **Partially fixed** | Normal PUT requires a version; explicit force overwrite remains. Validation was added but accepts malformed geometry and can throw. Restore does not require a current-revision precondition. |
| F09: recovery/operations | **Partially fixed** | History and restore endpoints added; timeout termination test passes; body limit reduced. Snapshot rotation is incorrect, and snapshot errors are swallowed. No comprehensive concurrency quotas/operational release evidence. |
| F10: optional integration configuration | **Improved** | Expo path is configurable and import failure handled; interpreter can be configured. Independent clean-machine installation not verified. |
| F11: SheetJS advisories | **Version update verified** | Executed vendored bundle reports **0.20.3**; inventory updated; existing spreadsheet tests pass. Comprehensive component provenance/update automation still pending. |
| F12: engineering/code/BIM validation | **Open** | No new independent EXPRESS/schema/BIM round-trip, authoritative code register or environmental benchmark evidence established by this recheck. |

## Outstanding reproducible defects

### R01 — High: LAN launcher automatically enables insecure network access

`run_lan.bat:10` sets `SPACIO_ALLOW_INSECURE_LAN=1` before launching the server. Although the script displays a warning, double-clicking it still exposes all project endpoints without authentication. The server's new opt-in guard therefore does not protect the normal LAN-launch workflow.

Required outcome: the ordinary supplied launcher must stay local or refuse LAN operation until identity and project authorization exist. If a separate explicitly insecure test mode is retained, keep it distinct and unmistakable; a warning does not implement access control.

### R02 — High for recovery: history rotation retains the wrong revisions

`server.py:89` sorts snapshot filenames lexicographically before deleting the first entries. Numeric versions have no zero padding, so `v10` sorts before `v2`.

Reproduction: 35 synthetic saves in an isolated temporary folder retained:

`[2,3,4,5,6,7,8,9,24,25,26,27,28,29,30,31,32,33,34,35]`

The intended newest 20 are:

`[16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35]`

Required outcome: rotate using numeric revision/timestamp metadata, test across digit boundaries, and make failed snapshot creation visible. Preserve the existing current project if recovery storage fails, but report that recovery protection is degraded.

### R03 — Medium: project validator accepts malformed data and throws on null geometry

Direct calls to `server._validate_project_document()` reproduced:

| Input | Actual result |
|---|---|
| Mass `shapes: "invalid"` | Accepted (`None` error) |
| Mass shape `outer: null` | Throws `TypeError` |
| Mass `floors: 2.5` | Accepted |
| Nested detail `wwr: Infinity` | Accepted by the validator |

The final row tests the validator boundary directly; `_body()` rejects literal JSON Infinity, so this row alone is not evidence of a successful HTTP exploit. The validator still lacks comprehensive finite/type validation, including malformed shapes and nested data. The routes call it outside the body-parsing exception guard.

Required outcome: malformed documents return a controlled 400 response, and every accepted document satisfies the application's geometry/type/integer invariants. Validate shapes, outer/holes, floor counts, nested parameters and booleans used as numbers. Add adversarial cases, not only valid save/restore tests.

### R04 — Medium: AI validation still silently repairs invalid model commands

`web/js/ai-action.js:108` reads `b.name` before checking that `b` is an object. A new-design array containing `null` throws `TypeError`.

Coordinate validation at line 140 uses `Number()` coercion. A rectangle with a `null` x-coordinate was accepted and converted to x=0. This invents geometry rather than rejecting missing data.

Use validation at line 81 silently maps an unsupported `warehouse` command to `residential`. Reproduction returned `valid: true` with a residential patch for an existing office building.

Required outcome: validate object types before field access, require actual finite numeric coordinates, reject unsupported uses, and require exact IDs for mutation. Keep the active design unchanged on any rejected command. Add tests for null entries, null/empty coordinates and unknown use categories.

## Additional follow-up checks

- `checks.js:36–40` exempts matching `buildingId`, `groupId` or connection pointers from both overlap and separation checks. A generic editing group must not imply a reviewed same-building exception. Confirm these fields are persisted and authorable intentionally; the application's regular editing groups use `alternative.buildingGroups`. Test overlapping components and unrelated grouped buildings.
- New history restore (`server.py:499`) updates the current project without a base revision. A colleague's intervening save can therefore be overwritten by a restore. Add a revision precondition and test it.
- The AI chat UI can display the provider's original “changes applied” reply after rejecting its proposed changes (`app.js` after validation). Make the final displayed outcome match whether the edit actually committed.
- Confirm capability checks in the UI for optional integrations and verify a clean installation. Source configuration improvements alone do not prove portability.
- No independent engineering, authority or IFC conformity claims can be inferred from the passing regression suites. The reference frameworks and limitations from the original report still apply.

## Recommended next pass

1. Close R01–R04 and add regression cases for the reproduced failures.
2. Add restore concurrency protection and explicit recovery-failure reporting.
3. Rerun all 52 JavaScript suites and isolated Python tests, plus snapshot rotation beyond 100 saves and malformed HTTP document submissions.
4. Perform a live application smoke test for editing, rejected AI commands, saving/restoring, export and local/LAN startup behavior.
5. Complete independent IFC and engineering validation before expanding professional-use claims.

Conclusion: **substantial improvement; remediation remains incomplete. Local concept testing is appropriate with the stated limits. General LAN rollout and compliance reliance remain on hold.**

---

## Second-Pass Remediation & Closure Addendum (27 October 2026)

All outstanding reproducible defects (R01–R04) and follow-up architectural checks identified in the recheck audit have been reproduced with regression tests, resolved, and verified.

### 1. Summary of Implemented Fixes

#### R01 — LAN Protection & Startup Isolation
- **Remediation**:
  - Removed `set SPACIO_ALLOW_INSECURE_LAN=1` from `run_lan.bat`.
  - Added an opt-in check: `run_lan.bat` now verifies whether `SPACIO_ALLOW_INSECURE_LAN=1` is set in the environment or `--insecure-lan` is passed as a command argument.
  - If neither is present, `run_lan.bat` displays a security warning explaining that REA Spacio lacks backend authentication and project authorization, blocks LAN access, and safely launches the server on local loopback (`127.0.0.1`).
  - Insecure network exposure now requires explicit, deliberate operator action.
- **Files Modified**: `run_lan.bat`.

#### R02 — History Rotation & Degraded Recovery Reporting
- **Remediation**:
  - Replaced lexicographical filename sorting in `server.py` `_write()` with numeric revision and timestamp sorting: extracts `(int(version), int(timestamp))` via regex `r"^.*_v(\d+)_(\d+)\.json$"`.
  - Preserves exactly the newest 20 snapshots across any number of saves, preventing deletion of newer revisions across digit boundaries (e.g. `v10`..`v20` or `v100`..`v125`).
  - Verified across 125 sequential saves that exactly versions 106–125 are retained.
  - Added degraded recovery reporting: if snapshot writing or rotation fails (e.g. disk quota or permissions), the project document write succeeds to prevent data loss, but the server response sets `recovery_degraded: true` and includes the specific warning detail.
- **Files Modified**: `server.py`.

#### R03 — Complete Project Document Validation
- **Remediation**:
  - Hardened `server._validate_project_document()`:
    - Mass `shapes` must be a list of objects; rejects non-list shapes string inputs.
    - Each shape `outer` must be a list of at least 3 points; prevents `TypeError` crashes on `null` outer rings.
    - Shape `holes` (if present) must be a list of valid point rings with length >= 3.
    - `floors` must be an integer between 1 and 120; rejects fractional numbers (`2.5`) and booleans (`True`/`False`).
    - Coordinates and dimensions check `type(v) is not bool and isinstance(v, (int, float)) and math.isfinite(v)`, rejecting booleans and `Infinity`.
    - Nested parameters in `details` (`wwr`, `ground_height`, `slab`, etc.) and `units` are strictly validated for finite numeric types.
    - `do_POST` and `do_PUT` routes wrap `_validate_project_document()` in exception handling, guaranteeing controlled HTTP 400 responses without crashing request handlers or corrupting storage.
- **Files Modified**: `server.py`.

#### R04 — AI Command Hardening & Chat Bubble Feedback
- **Remediation**:
  - `web/js/ai-action.js`:
    - In `validateNewDesignBuildings()`: verifies `b && typeof b === 'object'` before accessing properties, eliminating `TypeError` crashes on `null` building items.
    - Footprint coordinates require strict `typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)`, eliminating silent coercion of `null`, `""`, or booleans to zero.
    - Canonical supported uses enforced: `residential`, `office`, `retail`, `hotel`. Rejects unsupported uses (e.g. `warehouse`, `industrial`) with a clear error rather than silently mapping them to residential.
    - In `validateAiModifications()`: validates `patch.floors` strictly as integer, rejects booleans, validates patch numbers, and rejects unsupported uses. Requires exact stable IDs or unambiguous exact names.
    - Complete modification batches are validated atomically before application; any invalid item rejects the entire batch without mutating the active design.
  - `web/js/app.js`:
    - Updated Copilot chat handling: when an edit is rejected, `app.js` suppresses the model's misleading "changes applied" reply.
    - Displays a clear single bubble: `⚠️ Edit rejected: <error>\nActive 3D design was left unchanged.`
    - Records the rejection honestly in `chatHistory`.
- **Files Modified**: `web/js/ai-action.js`, `web/js/app.js`.

#### Restore Concurrency Protection
- **Remediation**:
  - In `server.py` `POST /api/projects/<pid>/restore`:
    - Requires `base_version` in the request body unless `force: true` is passed.
    - Validates `base_version` against the current project version on disk. If another save occurred in the meantime, returns HTTP 409 Conflict with the current document.
    - Records `pre_restore_version` and `restored_from_version` in document metadata, incrementing version to `cur_ver + 1` and saving the pre-restore and post-restore versions to history.
- **Files Modified**: `server.py`.

#### Review of Connected-Building Exemptions
- **Remediation**:
  - In `web/js/checks.js`: removed `groupId` from `isConnected()`. Temporary editor selection groups (`groupId` / `alternative.buildingGroups`) no longer bypass separation or volume overlap checks.
  - Only explicit same-building relationships (`buildingId` or `connectedTo` / `connected_to`) exempt components from the separation requirement.
  - Interpenetrating solid volumes at the same elevation are flagged as volume collisions even if declared as parts of the same building complex.
- **Files Modified**: `web/js/checks.js`.

---

### 2. Verification Results

| Verification Suite | Target | Result | Status |
|---|---|---|---|
| JavaScript Test Suites (`tests/run_all_mjs.js`) | 52 suites | **52 passed, 0 failed** | Pass |
| Python Backend Tests (`tests/test_backend.py`) | 15 tests | **15 passed, 0 failed** | Pass |
| History Rotation (125 saves) | Newest 20 revisions retained (106–125) | Verified | Pass |
| Malformed Document Handling | HTTP 400 without crash / storage corruption | Verified | Pass |
| Restore Concurrency | Rejects stale base_version with HTTP 409 | Verified | Pass |
| AI Target & Geometry Hardening | Rejects nulls, booleans, warehouse use | Verified | Pass |
| Connected-Building Semantics | groupId does not bypass separation | Verified | Pass |
| Live Smoke Test (`tests/live_smoke_test.py`) | Startup, edit, save, restore, AI reject, exports (IFC, .BIM, DXF) | Verified | Pass |

---

### 3. Readiness Recommendation

1. **Local Concept Use: READY**
   - The application is safe, robust, and reliable for local architectural concept studies on loopback (`127.0.0.1`).
   - Project persistence is protected by optimistic concurrency (`base_version`), atomic writes, numeric rotating history, and strict schema validation.
   - AI Copilot operations validate geometry, integer floors, and canonical uses atomically with truthful chat feedback.

2. **Office LAN Deployment: ON HOLD (Blocked by Default)**
   - The application does not implement backend user authentication, TLS encryption, or granular project authorization.
   - Any machine on the local network can read, alter, or delete projects if exposed.
   - `run_lan.bat` now enforces this block and defaults to local loopback unless deliberately overridden for isolated test lab environments. General office network deployment must remain on hold until backend authentication and TLS are implemented.

3. **Engineering & Statutory Reliance: ON HOLD**
   - Concept checks (FAR, setbacks, open space, height) provide useful early-stage screening.
   - They do not constitute statutory Dubai Building Code approval, certified fire/life safety egress, or stamped structural/MEP compliance.
   - Independent verification in certified BIM/engineering tools remains mandatory.
