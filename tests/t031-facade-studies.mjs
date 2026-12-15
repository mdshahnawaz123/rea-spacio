// T-031: Per-orientation facade studies (WWR, window module, horizontal/vertical fins),
// live solar/daylight estimates, IFC IfcShadingDevice, costPlan per-orientation glazing,
// and indicative Al Sa'fat green-building screen (blank thresholds -> "not checked").
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildingParts, detailsOf, bodyHeight } = await import('../web/js/parametric.js');
const { evaluateFacadeStudy, orientationFromNormal, FACADE_ESTIMATE_LABEL } = await import('../web/js/facade-study.js');
const { evaluateAlSafatScreen, AL_SAFAT_RULES, AL_SAFAT_LABEL } = await import('../web/js/al-safat.js');
const { costPlan } = await import('../web/js/submission.js');
const { buildSheets, sheetSVG } = await import('../web/js/drawings.js');
const { toIFC } = await import('../web/js/exports.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Orientation classifier
ok(orientationFromNormal(0, 1) === 'N', '+Y normal is North');
ok(orientationFromNormal(1, 0) === 'E', '+X normal is East');
ok(orientationFromNormal(0, -1) === 'S', '-Y normal is South');
ok(orientationFromNormal(-1, 0) === 'W', '-X normal is West');

const project = newProject('T031 Facade Box');
project.site.origin = { lat: 25.2, lon: 55.27 };
project.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];

// Synthetic rectangular 30 x 18 m, 6-storey box (ftf 3.2 m -> height 19.2 m)
// North & South facades: 30 * 19.2 = 576 m² each; East & West facades: 18 * 19.2 = 345.6 m² each
const boxBase = createBuilding([[20, 20], [50, 20], [50, 38], [20, 38]], {
  name: 'Facade Box',
  use: 'residential',
  floors: 6,
  ftf: 3.2,
});

// 2. Per-orientation WWR equals exact glazedArea / facadeArea on synthetic box
{
  const m = structuredClone(boxBase);
  m.facadeStudy = {
    N: { wwr: 55, window_spacing: 3.0 },
    E: { wwr: 30, window_spacing: 3.0 },
    S: { wwr: 35, window_spacing: 3.0 },
    W: { wwr: 20, window_spacing: 3.0 },
  };
  const fsRes = evaluateFacadeStudy(m, project, { buildingPartsFn: buildingParts, detailsOfFn: detailsOf, bodyHeightFn: bodyHeight });
  ok(fsRes.label === FACADE_ESTIMATE_LABEL && fsRes.label.includes('Early-design estimate'), 'labelled Early-design estimate');
  for (const row of fsRes.orientations) {
    const exactWwr = Math.round((1000 * row.glazedArea) / row.facadeArea) / 10;
    ok(Math.abs(row.achievedWwr - exactWwr) <= 0.11, `${row.ori}: achievedWwr (${row.achievedWwr}%) === glazedArea/facadeArea (${exactWwr}%)`);
    ok(row.windowCount > 0, `${row.ori} generated ${row.windowCount} windows`);
  }
  ok(fsRes.byOrientation.N.achievedWwr > fsRes.byOrientation.S.achievedWwr && fsRes.byOrientation.S.achievedWwr > fsRes.byOrientation.W.achievedWwr,
    `WWR ordering N(${fsRes.byOrientation.N.achievedWwr}%) > S(${fsRes.byOrientation.S.achievedWwr}%) > W(${fsRes.byOrientation.W.achievedWwr}%)`);
}

// 3. South horizontal fins and West vertical fins reduce annual solar radiation on glazing in the expected direction
{
  const mUnshaded = structuredClone(boxBase);
  mUnshaded.facadeStudy = {
    N: { wwr: 40 }, E: { wwr: 40 }, S: { wwr: 40 }, W: { wwr: 40 },
  };
  const mFins = structuredClone(mUnshaded);
  mFins.facadeStudy.S = { wwr: 40, hFinDepth: 1.2, hFinSpacing: 1.6 };
  mFins.facadeStudy.W = { wwr: 40, vFinDepth: 0.9, vFinSpacing: 1.5 };

  const r0 = evaluateFacadeStudy(mUnshaded, project, { buildingPartsFn: buildingParts, detailsOfFn: detailsOf, bodyHeightFn: bodyHeight });
  const r1 = evaluateFacadeStudy(mFins, project, { buildingPartsFn: buildingParts, detailsOfFn: detailsOf, bodyHeightFn: bodyHeight });

  ok(r1.byOrientation.S.solarCurrentKwh < r0.byOrientation.S.solarCurrentKwh,
    `South horizontal fins reduce solar radiation: ${r1.byOrientation.S.solarCurrentKwh} < ${r0.byOrientation.S.solarCurrentKwh} kWh/m²·yr`);
  ok(r1.byOrientation.S.solarDeltaPct < -15, `South solar delta is substantially negative (${r1.byOrientation.S.solarDeltaPct}%)`);
  ok(r1.byOrientation.W.solarCurrentKwh < r0.byOrientation.W.solarCurrentKwh,
    `West vertical fins reduce solar radiation: ${r1.byOrientation.W.solarCurrentKwh} < ${r0.byOrientation.W.solarCurrentKwh} kWh/m²·yr`);
  ok(r1.byOrientation.S.adfCurrent < r0.byOrientation.S.adfCurrent,
    `South horizontal fins reduce ADF as expected: ${r1.byOrientation.S.adfCurrent}% < ${r0.byOrientation.S.adfCurrent}%`);
  ok(r1.byOrientation.N.solarCurrentKwh === r0.byOrientation.N.solarCurrentKwh,
    'Unshaded North facade solar radiation is unchanged');

  // 3b. 3D parts, elevation SVG, and IFC IfcShadingDevice with REA_ConceptFacade
  const parts = buildingParts(mFins, project);
  ok(parts.fins.length > 0 && parts.fins.some((f) => f.kind === 'horizontal' && f.ori === 'S') && parts.fins.some((f) => f.kind === 'vertical' && f.ori === 'W'),
    `buildingParts generated ${parts.fins.length} horizontal & vertical shading fins`);

  const D = computeDesign(project, { id: 'f1', name: 'Finned', masses: [mFins] });
  const sheets = buildSheets(project, D, { altName: 'Finned' });
  const elevSvg = sheetSVG(sheets.find((s) => s.num === 'A-200'));
  ok(elevSvg.includes('<svg'), 'elevations render with fins');

  const ifcText = toIFC(project, D, 'Finned');
  ok(ifcText.includes('IFCSHADINGDEVICE('), 'IFC exports IFCSHADINGDEVICE entities for shading fins');
  ok(ifcText.includes('REA_ConceptFacade') && ifcText.includes("'FinDepth'"), 'IFC attaches REA_ConceptFacade pset to shading devices');
}

// 4. Cost plan reads per-orientation glazing instead of single project WWR
{
  const mCustom = structuredClone(boxBase);
  mCustom.facadeStudy = {
    N: { wwr: 20 }, E: { wwr: 20 }, S: { wwr: 20 }, W: { wwr: 20 },
  };
  const Dbase = computeDesign(project, { id: 'b0', name: 'Base', masses: [boxBase] });
  const Dcust = computeDesign(project, { id: 'b1', name: 'Custom20', masses: [mCustom] });
  const cpBase = costPlan(project, Dbase);
  const cpCust = costPlan(project, Dcust);
  const winBase = cpBase.rows.find((r) => r.key === 'windows').quantity;
  const winCust = cpCust.rows.find((r) => r.key === 'windows').quantity;
  ok(!cpBase.usedPerOrientationGlazing && cpCust.usedPerOrientationGlazing, 'costPlan flags per-orientation glazing usage');
  ok(winCust < winBase * 0.65, `costPlan windows quantity drops with 20% per-orientation WWR (${winCust} vs ${winBase} m²)`);
}

// 5. Al Sa'fat indicative green-building screen: blank thresholds -> "not checked"; set thresholds -> pass/fail
{
  const D = computeDesign(project, { id: 'gb', name: 'GB', masses: [boxBase] });
  const sBlank = evaluateAlSafatScreen(project, D);
  ok(sBlank.label === AL_SAFAT_LABEL && sBlank.label.includes('not an Al Sa\'fat assessment'), 'exact indicative disclaimer label');
  ok(AL_SAFAT_RULES.every((r) => r.defaultThreshold === null), 'no Al Sa\'fat thresholds invented in defaults');
  ok(sBlank.items.length === 5 && sBlank.items.every((it) => it.status === 'not checked' && it.thresholdDisplay === 'not set'),
    'every rule with blank threshold returns "not checked"');

  const pSet = JSON.parse(JSON.stringify(project));
  pSet.greenBuilding = {
    roof_sri: 82,
    cycle_spaces: 10,
    thresholds: { wwr_max: 45, roof_sri_min: 78, ev_parking_min_pct: 5 },
    clauses: { wwr_max: { edition: 'Al Sa\'fat (user entry)', clause: 'Clause X.Y' } },
  };
  const sSet = evaluateAlSafatScreen(pSet, D);
  const byK = Object.fromEntries(sSet.items.map((it) => [it.key, it]));
  ok(byK.wwr_max.status === 'pass', `wwr_max passes (${byK.wwr_max.measured} <= 45)`);
  ok(byK.roof_sri_min.status === 'pass', `roof_sri_min passes (82 >= 78)`);
  ok(byK.ev_parking_min_pct.status === 'fail', `ev_parking_min_pct fails (0 < 5)`);
  ok(byK.glazing_shading_min.status === 'not checked' && byK.cycle_parking_min_pct.status === 'not checked',
    'remaining rules with blank thresholds stay "not checked"');
}

console.log(`t031-facade-studies: ${checks} checks passed`);
