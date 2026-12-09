# Roof-space candidate generation

Implemented 26 October 2026 as the next Buildings increment. Independent deterministic implementation based on the previously observed Spacio roof-spaces workflow; no new Spacio edits or private algorithm extraction. This is a candidate envelope/plan, not a habitable attic-room generator or full parity claim.

## Workflow

Select a rectangular gable/shed building and enable **Generate candidate roof space** in Building generator. Open **Roof spaces** to adjust minimum clear headroom (default 2.1 m), vertical lining allowance (0.2 m) and floor build-up (0.15 m). These are editable concept assumptions, not Dubai authority requirements.

The result reports candidate plan area, projected core reservation, clear envelope volume and finished floor elevation. The design dashboard totals candidate area separately. **Open roof-space plan** opens the selected building's A-191 sheet; multiple buildings receive separate A-191.x sheets. The blue candidate region and grey core reservations export through normal SVG/PDF/DXF drawings. **Roof-space CSV** exports enabled buildings with status and assumptions. The model/mesh exports include a thin blue candidate floor guide beneath the roof.

## Deterministic calculations

The finished plane is the existing body-top elevation plus floor build-up. Roof underside follows the existing roof elevation less the declared vertical lining allowance. The headroom contour is solved analytically for each rectangular gable/shed slope, intersected with the inner facade region and reduced by projected top-floor cores. Clear volume integrates the linear slope planes with signed polygon moments, including holes. Roof-axis and slope reversal controls are respected.

Roof-space candidates are intentionally excluded from GFA/GIA/NIA, homes, parking demand and feasibility. Their occupation, access and area-measurement treatment are unresolved. Checks distinguish a geometrically available headroom region from the pending access/use review. Dormers do not add candidate area or volume; projections remain conservative to the base roof.

IFC attaches REA_ConceptRoofSpace properties to the pitched roof, including validity, area, volume, core reservation and assumptions. It does not create a habitable IfcSpace, extra storey or stair connection. A structural IFC consistency check passes; independent round-trip validation remains pending. Flat/nonrectangular/insufficient roofs produce an explicit inactive status.

## Verification

All **48 JavaScript suites** and application syntax checks passed. The roof-space suite additionally passed after adding multiple-roof sheet pagination and mesh-guide tests. Coverage includes analytical gable area/volume, asymmetric core holes, rotation/translation, lining/floor allowances, shed reversal/cross-axis, insufficient roofs, unchanged floor/feasibility totals, pending access status, formula-safe CSV, drawings/DXF, IFC properties, mesh generation and JSON persistence.

Browser demo 4c37ce046af2: at 2.1 m headroom, generated 197.2 m² candidate area with 80 m² projected cores excluded and 618.3 m³ clear volume, at floor +20.15 m. Raising headroom to 3.1 m reduced area to 99.9 m². A-191 opened directly to the selected building's plan. The actual downloaded CSV reconciled to 99.88 m² candidate area, 52.02 m² core reservation and 370.21 m³ clear volume at 3.10 m headroom. GFA 3,600 m², GIA 3,364 m², NIA 2,291 m², 19 homes and existing feasibility stayed unchanged. Undo restored the original disabled state and saved the demo.

## Modified files

- web/js/roof-space.js (new): headroom region, core deductions, exact slope-volume integration and safe CSV.
- web/js/parametric.js: opt-in/default assumptions and editable fields.
- web/js/metrics.js: per-building candidates and separate design total.
- web/js/building-view.js: candidate floor guide in the model/mesh exports.
- web/js/app.js: toggle, status, separate dashboard figure, selected plan and CSV actions.
- web/js/drawings.js: one candidate plan sheet per building.
- web/js/checks.js: envelope validity and pending access/use checks.
- web/js/exports.js: concept roof-space IFC property set.
- tests/roof-space.mjs (new): analytical, integration and export regressions.
- README.md, docs/CURRENT_WORKFLOW_GAPS.md and this report: status and limitations.

No backend changes, dependencies, local AI models or external AI calls.

## Remaining scope

Habitable room/unit layouts, actual roof-level stairs/lifts and egress, terrace/core headhouses, structural floor/roof construction, services, daylight/fire/accessibility review, semantic IfcSpace export and authority-specific GFA treatment remain pending. The projected core subtraction does not prove access. Irregular roof forms and dormer headroom gains are not included. The blue model plate is a concept guide, and no dedicated roof-space 3D cutaway or editing handles are provided. Full Spacio parity remains incomplete.
