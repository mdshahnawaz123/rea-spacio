# Aperture appearance — eighth increment

25 October 2026. Implements the opacity, depth and frame-color controls directly observed in the live Spacio aperture panel. Reference evidence and the remaining differences are recorded in [the live comparison](SPACIO_LIVE_CONFIRMATION_2026-10-25.md).

Open [the isolated aperture demo](http://127.0.0.1:8779/app.html?p=6c4f7cbb45e8), select Building 1, and use **Building generator → Windows** for Glazing opacity and Recess through wall. Window frame color sits above the generator switches. The demo uses opacity 0.75, recess 0.5 and color #a63b21. Numeric/color edits update immediately, support Undo and autosave, and follow shared generator parameter types.

Opacity ranges from 0 (transparent) to 1 (opaque). Recess is a fraction: 0 places the frame against the outer wall face, 1 against the inner face. Its center is `-0.04 - (wallThickness - 0.08) × recess` along the outward facade normal. This is REA's explicit implementation convention; the exact internal Spacio formula was not inspected. New buildings default to 0.75 opacity, 0.5 recess and #5c5c5c frames.

Each generated window gets four fixed 60 mm border pieces, 80 mm deep, and a centered 40 mm concept pane. The frame extends 20 mm in front of the pane, avoiding coincident surfaces that hid its color in the first visual check. The pane remains a full nominal rectangle behind the frame; this is an overlapping concept assembly, not fabrication geometry. Recess and frames follow tangent planes on sampled curved/courtyard facades. The existing window-opening station/dimensions and door-overlap suppression are retained.

Existing detailed designs with none of the three new fields retain opaque 80 mm panes at their original outer offset and have no new frames. Editing unrelated generator fields does not opt them in. Editing one of the three aperture controls enables the concept frame treatment and saves all three settings. Undo restores the original definition. Legacy volumes without generator details remain unchanged. Disabling windows removes their panes and frames together.

The viewer applies glass transparency and frame color. Elevation drawings include the frame geometry. Detailed mesh exports include the recessed panes and frames. IFC adds four frame solids to each configured `IfcWindow` body, alongside its pane, retaining host/opening/filling relationships. Custom `REA_ApertureAppearance` properties record opacity, recess fraction, frame color, fixed border and visual-only status. IFC presentation styles/material assignments were not added, so receiving applications do not automatically reproduce these colors/transparency from the custom properties. Existing formats that export only mass envelopes retain their previous scope.

GFA, GIA, NIA, parking and feasibility quantities are unchanged. Opacity and recess are visual parameters; daylight, WWR, energy and thermal glazing assumptions remain separately configured. Changes conservatively invalidate existing analysis hashes through the generator details.

## Verification

- All fourteen JavaScript suites and five backend tests pass, with application/simulation syntax checks.
- The new aperture suite covers bounds/invalid inputs; recess 0/0.5/1; opacity 0/0.35/1; frame color/material; frame/pane surface order by raycast; straight, curved and rotated placement; IFC body solids/properties; mesh exports; legacy geometry; unchanged areas; windows-off behavior; shared types and analysis hashes.
- The existing IFC test helper was corrected to use a replacement callback: random IFC IDs containing `$` could otherwise be interpreted as replacement-string syntax and corrupt a deliberately modified test file. Production export behavior was unaffected by that test issue.
- Browser verification covered all three controls, frame-color Undo, saving/reloading, visible colored frames, unchanged area figures and an actual IFC download.
- The browser sample contains 192 windows, 768 frame solids, one door and 193 openings. The browser sample and deterministic test fixture pass the generated-file IFC subset checker. This remains a subset check rather than independent EXPRESS/MVD or receiving-application validation.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/apertures.mjs
node --experimental-default-type=module tools/validate-ifc.mjs docs/ifc-verification/apertures.ifc docs/ifc-verification/browser-apertures.ifc
```

## Modified files

- `web/js/parametric.js`: defaults, legacy compatibility, validation, recess positions and frame boxes.
- `web/js/building-view.js`: pane transparency and colored frame meshes.
- `web/js/ifc-facades.js`: frame profiles in host coordinates.
- `web/js/exports.js`: compound window bodies and appearance properties.
- `web/js/drawings.js`: frame elevation outlines.
- `web/js/app.js`: controls, guidance and preservation of legacy settings on unrelated edits.
- `tests/apertures.mjs`: new regression suite and fixture generator.
- `tests/ifc-windows.mjs`: literal replacement callback in corrupt-file tests.
- `docs/ifc-verification/apertures.ifc`, `docs/ifc-verification/browser-apertures.ifc`: retained fixture and actual browser download.
- `data/projects/6c4f7cbb45e8.json`: separate demonstration project copied through the browser.
- `docs/aperture-appearance-demo.png`: verified browser proof.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and remaining limitations.

The browser also downloaded `Aperture_appearance_demo_Design_1.ifc` to the user's Downloads folder. Existing user projects, backend source, credentials and dependencies were not edited. No local AI was installed.

## Remaining limitations

Frames are fixed-size concept borders without mullions, detailed profiles, hardware, material layers or thermal properties. Curved apertures remain tangent approximations. Instanced transparent panes can have normal transparency-sorting limitations. IFC appearance is metadata, not styled rendering; independent BIM verification remains pending. Roof apertures/dormers, per-floor facade appearance, complete building-type arrays, the fuller face extrusion/splitting workflow and core access options remain missing. Door-to-corridor routing remains a separate pending task.
