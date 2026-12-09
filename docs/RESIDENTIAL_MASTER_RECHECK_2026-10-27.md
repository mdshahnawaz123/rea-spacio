# Independent residential workflow recheck — 27 October 2026

Scope: latest source, automated syntax/JavaScript/backend checks, independent geometry and workflow-state probes. This recheck did not rerun a browser session, the ODA conversion executable, or external AI integrations. No application source was changed.

## Result

Keep the product labelled a schematic concept prototype. The current evidence does not support the readiness report's Architect Beta Ready conclusion.

Verification: 149 syntax checks passed; 53 JavaScript suites passed; 15 isolated backend tests passed with temporary project storage and external services disabled or mocked. The external Expo integration test was excluded. Backend warning about a simulated disk quota failure was expected by a recovery test.

## Remaining findings

1. **Floor plans do not fit actual footprints.** `FloorPlanGenerator.generateLayout` uses the world-axis bounding box and renders a rectangular outline. An L-shaped 500 m² polygon is supported but reported/rendered as 900 m²; a rotated 810 m² rectangle is reported as 1,624.1 m². Holes and additional footprint regions are not handled by this layout path.
2. **Home counts disagree.** On the actual parcel geometry with the actual utility polygon supplied explicitly, targetHomes=10 and maxFloors=6 produces reported homes=10 for all options, while the floor-plan generator totals 58, 92 and 70 homes across their respective masses. An 18 m-wide block declares 2 homes per typical floor but draws four HOME labels; a 70 m-wide block declares six but also draws four.
3. **Circulation and daylight checks lack supporting geometry.** Lift/shaft rectangles are centred across the corridor; their 2.4 m depth spans its 2.2 m nominal width in the tested example, obstructing through circulation. Nevertheless corridorWidthMet, dualEscapeStairs and allHabitableRoomsHaveLight are true. Balcony geometry overlaps living space and is added into apartment net area. Claimed travel distance is a simple half-span estimate, not a measured navigable route.
4. **Parking remains an estimate.** `floor(parkingArea/28)` creates parkingBays without placing stalls, aisles, access or manoeuvring geometry. Removing the old minimum count is an improvement, but does not make these drawn or verified bays. Building separation is still assigned constants in checks rather than measured.
5. **Original CAD ingestion remains incomplete.** Running detectDXFPlots on the unmodified ODA-converted original `output/parcel-review/cad-output/masterplan.dxf` with allowCurved=true returns 43 candidates and three exclusions, but no candidate with selected parcel handle 27B348 (MP_MSCP, independently extracted area 37,710.624811 m²). Nearby returned MP_MSCP candidate 269CD2 is a different 34,347.21 m² polygon and has no attached exclusions. Parser source explicitly limits boundary extraction to LWPOLYLINE/POLYLINE; source utility HATCH 26117A is not extracted. The current boundary-only DXF fixture contains an added UTILITY_CORRIDOR polyline with handle 27B349, which is not proof of original HATCH ingestion. Supplying the real utility polygon directly does correctly yield zero overlap in all three generated options.
6. **Regeneration overwrites edited generated options.** populateSpacioProject preserves an unrelated manual alternative but replaces matching fixed IDs such as 02-pavilions even with replaceAll=false. Independent regeneration probe confirms an edit marker disappears.
7. **State/export consistency needs repair.** Floor-plan and DXF/sheet paths read cached generatedData; live project alternatives can subsequently be edited separately. The workflow saves summary data into project.residentialWorkflow, but its constructor sets generatedData=null and there is no restoration read of residentialWorkflow in the reviewed app/workflow source. Active IDs now use the central switchAlt path, which addresses the previous activation defect.

Evidence: `residential-master-recheck-probes-2026-10-27.json`. Existing passing tests miss these cases; extend them using independent geometry invariants and unmodified CAD inputs before upgrading the readiness claim.
