# Object hierarchy and selection scope — fifth increment

25 October 2026. Adds a read-only object explorer and scoped property inspection without changing the project's geometry or measurement conventions.

## Workflow

Open **Objects** in the sidebar. Select a building to expand its floors, then a floor to expand its core regions, corridor regions and generated spaces. Only one building/floor expands at a time to limit the size of the generated list. Floors show their actual use, elevation and NIA.

Selecting a floor or child activates the matching Homes cut. Selected regions receive blue highlighting; **Zoom to selection** centres the camera on the region. In Homes mode, clicking a core, corridor or space mesh selects that object directly. Existing parent editing handles retain priority when the building is selected.

**Selection properties** shows the building/floor/object breadcrumb and quantities appropriate to that scope. **Design totals**, pinned figures and the main dashboard remain explicitly design-wide. The Design totals button clears the object selection and floor cut.

## Quantity meanings

- Building scope uses the existing building inspector and full building quantities.
- Floor scope reports that floor's GFA, GIA estimate, NIA, homes/hotel keys, actual elevation and floor-to-floor height. Parking GFA inclusion follows the project assumption; floor quantities are not derived by dividing mixed-use building totals equally.
- Space scope reports the measured net area and one home/key when applicable. It does not apportion building GFA/GIA to a generated space.
- Core/corridor scope reports reserved plan area on the selected floor. GFA, GIA and NIA are **Not allocated**. This avoids counting the same floor area twice.
- Manual core counts/dimensions and corridor width/served range are attributed only when the region maps uniquely to one manual definition. Automatic or merged regions retain unallocated values instead of copying a floor total into every region.

Floor properties identify inherited use/height versus floor overrides. Space properties identify the project unit programme as their source. Stair/lift numbers are labelled configured or estimated as appropriate. They remain concept values, not detailed assemblies.

**Selection CSV** exports project/design context, scope, floor, quantities and available dimensions. Blank values mean unallocated/not applicable. Names beginning with spreadsheet formula characters are escaped. The existing full-design and schedule exports keep their original scopes.

## Editing and stale selections

Child inspection is read-only. Building transform handles and Delete/Duplicate/Rotate/storey actions are disabled while a child is selected, including keyboard shortcuts. **Edit parent building** explicitly restores parent editing. Floor and uniquely mapped manual core/corridor selections provide links to their existing editors. Space selections can open the project-wide unit-type editor; they do not imply individual room editing.

Generated space/component indices can change after recomputation. Geometry/layout changes—including Undo—return a child selection to its valid parent floor, or clear it when that floor/building no longer exists. Changing the cut slider selects the corresponding floor rather than retaining a space on a hidden level. Switching off Homes clears the child scope. Schedule Edit explicitly selects the parent building.

Selections are session UI state, not persisted project properties. Reload rebuilds the hierarchy from saved geometry and starts without a child selected. Merely selecting objects does not save or mutate the project model.

## Verification

[Hierarchy and selection demo](http://127.0.0.1:8779/app.html?p=5c7ed0317a0b) is an isolated copy of the core/access demonstration. Open **Objects** to inspect it. The original source demo and user designs were not edited.

Its six-floor building has 3,600 m² GFA and 24 homes. L0 has 600 m² GFA, approximately 560.6 m² GIA and 426.6 m² NIA with four homes. Core 1 reports 80 m² reserved area and its configured 2 stairs/2 lifts; its GFA/GIA/NIA remain unallocated. Space 1 reports approximately 146.2 m² net area and one home. Each corridor region is approximately 15.5 m² reserved.

Browser verification covered hierarchy expansion, floor/core/space quantities, direct viewer core picking, selected highlighting, camera focus, blocked Delete/Duplicate/storey shortcuts, explicit core/corridor edit routing, schedule-to-building editing, floor slider synchronisation, Undo selection recovery, clearing Design totals and rebuilding the hierarchy after reload. No browser console errors were recorded.

All eleven JavaScript regression suites pass, including the new hierarchy suite, with syntax checks and all five backend tests. New tests reconcile floor/building quantities across mixed and parking uses; distinguish reserved/net areas; verify manual/automatic attribution, stale references and missing floors; validate formula-safe CSV; raycast actual viewer meshes with scope metadata; and confirm child scopes hide editing handles.

```text
node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/hierarchy.mjs
```

## Modified files

- `web/js/hierarchy.js`: scope resolution, object lists, quantities, attribution, stale-selection recovery and CSV.
- `web/js/app.js`: Objects panel, scoped inspector, selection transitions, parent edit routing, edit isolation, floor-cut synchronisation and explicit design totals.
- `web/js/scene.js`: clickable scoped floor meshes, highlighting, selection focus and hidden child-edit handles.
- `web/css/app.css`: hierarchy rows and active-selection styling.
- `tests/hierarchy.mjs`: new regression suite.
- `README.md`, `docs/SPACIO_REA_GAP_AUDIT_2026-10-25.md`, this report: workflow and audit follow-up.
- `data/projects/5c7ed0317a0b.json`: separate demo copied/renamed through the application; a storey-change/Undo check restored its original six-storey model.
- `docs/hierarchy-demo.png`: browser proof.

No backend source, dependencies, credentials or local AI installations changed.

## Remaining limitations and next step

This is a derived building/floor/core/corridor/space hierarchy, not a complete persistent BIM object model. It does not yet include parcels, context objects, apertures, walls, individual lift/stair assemblies or ramps as child entities. There is no multi-selection, generic property override editor, custom user property schema, per-space geometry editing or independently scoped metric pins. Core/corridor regions can merge; ambiguous definition attribution remains blank. Generated identifiers are not permanent.

Quantities retain the app's concept assumptions. The main schedule remains building/floor scoped, with the new CSV for individual inspected selections. Next increment: improve BIM handoff with semantic window/opening relationships and corresponding export validation.
