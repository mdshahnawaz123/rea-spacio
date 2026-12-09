# Ramp grade transitions and clearance screening — 26 October 2026

## Implemented

Basement ramp now has editable easing length at each end of the maximum-slope segment. Zero preserves the previous abrupt profile. A positive length creates parabolic vertical transitions with grade changing linearly from flat to the maximum slope, then back to flat. The specified basement drop is preserved, so adding easing increases the total ramp footprint and can change its fit and connected bay count.

For drop h, inclination 1:n and transition length t at each end:

- Main constant-grade horizontal run = h × n − t.
- Total horizontal sloping extent = h × n + t.
- Total plan reservation = that extent + both level landings.

Transitions longer than the available drop/slope permit are rejected. The displayed maximum grade remains 100/n percent. A-103 now renders the eased profile and its assumptions.

Optional clearance screening adds:

1. **Underside screen:** a rigid body supported at two axles is moved across the ramp profile. Declared ground clearance and underside margin are compared with the sampled profile under the body, including overhangs. Wheelbase is treated as horizontal axle separation; no suspension, tyre or 3D body model is used.
2. **Declared headroom:** entered clear height is compared with vehicle height plus roof margin. It does not measure an overhead slab, beam, service or portal.

The profile screen typically samples body positions at 0.1 m, bounded to 3,000 positions for longer profiles, and samples the body underside at intervals up to 0.1 m. It is not a continuous collision proof. Clearance results are diagnostic checks and do not independently reduce bay capacity; easing itself changes the reserved footprint.

## Verification

All **36 JavaScript suites** and source syntax checks passed. After clarifying the section's “main run” label, the affected profile suite passed again.

New tests cover preservation of drop and slope continuity, calculated lengths, improved underside clearance, insufficient declared headroom, invalid transition lengths/wheelbase, opt-in behavior and checks/drawing annotations.

Browser demo 4c37ce046af2:
- With abrupt 1:7 profile: minimum underside allowance after margin is approximately −23 mm (review required).
- With 2 m easing at each end: approximately +15 mm (passes this sampled model).
- Drop remains 3.4 m; main slope run becomes 21.8 m and total length 31.8 m, including two 3 m landings. Full reservation fits, with 72 aisle-connected bays.
- Declared clear height 2.4 m, vehicle height 1.8 m and roof margin 0.2 m leave 0.4 m declared allowance. A test clear height of 1.9 m fails; Undo restores 2.4 m.
- Easing and screening settings persist after reload. A-103 displays the eased profile and explicit no-overhead-survey note.

[Settings](ramp-easing-clearance.png), [profile](ramp-eased-profile.png). Failed test inputs were undone. Only the existing demo settings were saved; original user projects and Spacio were not changed.

## Modified files

- `web/js/parking-ramp.js`: eased profile/elevation and underside/declared-headroom screen.
- `web/js/parking.js`: attaches clearance results to dimensioned ramps.
- `web/js/model.js`: backward-compatible settings defaults.
- `web/js/checks.js`: separate underside and declared-headroom checks.
- `web/js/app.js`: easing/vehicle/clearance inputs, validation and status.
- `web/js/drawings.js`: eased section and clearance annotations.
- New `tests/ramp-profile-clearance.mjs`.
- This report, README and workflow-ledger links, two screenshots and demo settings.

## Remaining limitations

Not engineering swept-path or vertical-clearance approval. Real wheel/axle geometry, suspension, tyres, body underside details, vertical curvature design criteria, grades across turning connectors, drainage, measured overhead obstructions, multi-level ramps and structural thickness remain pending. The centre-path steering approximation remains unchanged. Default vehicle and clearance settings are unsourced concept assumptions and must be replaced with applicable project data. Passing a sampled screen or a declared-headroom comparison is not evidence that a real vehicle can safely use the ramp. No actual 3D ramp or semantic IFC ramp product was added.
