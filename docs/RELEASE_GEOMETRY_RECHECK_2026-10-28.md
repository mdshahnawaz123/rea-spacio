# Latest geometry and release-fix recheck — 28 October 2026

## Verdict

The latest implementation resolves the duplicated-apartment and parking-type defects from the previous recheck. Several other regression fixes remain effective. **Public release and professional design-output approval are still withheld:** the apartment viewer and main-model area calculations disagree, and parking revalidation misses blocked aisles. Shared hosting also remains unauthenticated by design.

No application code or existing user projects were changed. This round used source inspection, independent geometry/export probes and isolated backend tests; it did not repeat live browser interaction, external provider calls or receiving-application BIM validation.

## Verification

- **153 syntax checks passed.**
- **57 JavaScript suites passed.**
- **15 isolated backend tests passed**, excluding the real Expo integration. External/cloud/GPU calls were disabled or mocked. A simulated disk-quota warning is expected in recovery tests.
- Earlier independent reproductions were rerun against current code, including the original CAD and utility, optimizer setbacks, undo, study attribution, regeneration selection and exports.

## Confirmed improvements

1. **Real apartment polygons:** on a 30 × 27 m schematic building, the four upper-floor unit polygons have zero pairwise overlap, zero area outside the footprint and zero overlap with the five core regions. One corridor region is present. Declared unit areas match their polygons within rounding.
2. **Canonical apartment types:** the tested mix now uses `b2` and `b3`. Changing their parking rates changes demand from **29 to 172 bays** in the schematic fixture. The general layout engine also responds, from **51 to 238**.
3. **Legacy layouts preserved:** ordinary unflagged residential masses use the general engine instead of being replaced by the schematic 2/4/6-unit layout. The tested general fixture has separate units, a core and circulation.
4. **Parking HTML path fixed in the tested case:** the local Parking field renderer now escapes values. The backend rejects a markup string in `parking.layout_angle` with `parking.layout_angle must be a finite number`.
5. **Recorded utility conflicts fail checks:** the 200 m² encroachment fixture fails both setbacks and an explicit utility/easement check; the shared buildable region excludes the corridor.
6. **Previous state/export fixes retained:** undo restores site/active alternative; a completed study retains its original alternative/hash and is stale after changes; regeneration preserves old edits and selects the new version. Tested concept-sheet generation completes and residential DXF includes building, parking and garden layers.
7. **Original CAD still works in the tested file:** parcel 27B348 and utility HATCH 26117A are detected; tested generated options have zero overlap with the independent utility polygon.

## Remaining blockers

### R1 — Floor-plan viewer still disagrees with the spatial model

For the same schematic 30 × 27 m building:

| Measure | Result |
|---|---:|
| Viewer apartment net-area label | 138.6 m² each |
| Main upper-floor unit polygon areas | 168.24, 168.24, 162.48, 159.60 m² |
| Main declared unit areas | 168.2, 168.2, 162.5, 159.6 m² |

`FloorPlanGenerator.generateSpatialFloor()` now creates proper unit envelopes with core reservations. `generateLayout()` / `renderSVG()` still use the separate room template and `aptNetArea` label. These are not a single authoritative representation: the main calculation and viewer do not reconcile room space, circulation, balconies and the net-area definition.

**Required:** render the canonical spatial units/cores/corridors, derive rooms and areas within those unit polygons, and reconcile area categories across viewer, main metrics, schedules and IFC. Until then, matching home counts is not evidence that drawings and BIM quantities agree.

### R2 — Parking revalidation checks stalls but misses blocked aisles

`metrics.js` rechecks persisted stalls for building overlap, exclusions and plot containment. It does not revalidate the stored aisle/entry network in that path.

**Independent reproduction:** two recorded stalls with a 72 m² aisle; place an office mass over the **entire aisle** while leaving the stalls untouched. Main metrics still count both bays, label them `geometrically_placed`, and report **Parking provided: OK** for two required bays.

**Required:** validate full-width aisle and entry geometry against plot, exclusions and building footprints; recompute connectivity from the entry to each counted bay. Count only reachable stalls and propagate failures/staleness into checks, drawings and exports.

### R3 — Public/shared deployment remains unauthenticated

The isolated backend still returns a project without credentials. Loopback-only startup remains the appropriate current operating boundary. Public/shared hosting requires authenticated identity, project-level authorization and production deployment hardening. This is an intentional local-product limitation rather than a new regression.

## Remaining verification work

Live browser regression and downloadable-artifact checks; external IFC schema/receiving-application round trips; CAD georeferencing and Unicode names; accessibility; operational backup recovery; multiuser/large-model performance; and independent environmental-study validation remain outside this recheck's confirmed results. Do not infer full release readiness from passing suites.

## Evidence

- `audit-recheck-spatial-2026-10-28.json`: separate unit geometry, area reconciliation, cores/corridors, parking-rate sensitivity.
- `audit-recheck-parking-access-2026-10-28.json`: fully blocked aisle still passes parking provision.
- `audit-recheck-2026-10-28.json`: rerun of earlier independent reproductions.
- `full-audit-backend-probes-2026-10-28.json`: latest isolated backend/schema checks.

Recommended next step: fix R1 and R2, retain current regression coverage, then perform an end-to-end architect pilot on disposable/backed-up projects. Do not deploy publicly until R3 is addressed.
