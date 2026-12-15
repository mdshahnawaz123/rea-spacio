// T-036: Client option board (2-3 options, metrics parity, confidential masking) & flythrough camera path.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const {
  buildOptionBoard,
  renderOptionBoardHTML,
  sitePlanThumbSVG,
  CONFIDENTIAL_HIDDEN_TEXT,
} = await import('../web/js/option-board.js');
const { buildFlythroughPath, sampleFlythroughPose } = await import('../web/js/flythrough.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: got ${a}, expected ${b}`); checks += 1; };

const project = newProject('T036 Synthetic 3-Option Board');
project.site.plot = [[0, 0], [110, 0], [110, 80], [0, 80]];
project.feasibility.sale_price = 12000;

const alt1 = { id: 'o1', name: 'Mid-Rise Courtyard', masses: [createBuilding([[15, 15], [95, 15], [95, 35], [15, 35]], { name: 'Block A', use: 'residential', floors: 5, ftf: 3.2 })] };
const alt2 = { id: 'o2', name: 'Twin Towers', masses: [createBuilding([[15, 15], [50, 15], [50, 40], [15, 40]], { name: 'Tower 1', use: 'residential', floors: 9, ftf: 3.2 }), createBuilding([[60, 15], [95, 15], [95, 40], [60, 40]], { name: 'Tower 2', use: 'residential', floors: 9, ftf: 3.2 })] };
const alt3 = { id: 'o3', name: 'Single Landmark', masses: [createBuilding([[30, 20], [80, 20], [80, 50], [30, 50]], { name: 'Tower S', use: 'residential', floors: 12, ftf: 3.2 })] };

const computed = [alt1, alt2, alt3].map((alt) => ({ alt, D: computeDesign(project, alt) }));
const board = buildOptionBoard(project, computed);

ok(board.options.length === 3, 'board includes all 3 options');
ok(board.hideFinance === false, 'non-confidential project shows investment line');

// 1. Strict parity: every board number equals D's computed figures
for (let i = 0; i < 3; i++) {
  const bo = board.options[i];
  const D = computed[i].D;
  near(bo.metrics.gfa, D.gfa, 0.01, `Option ${i + 1} GFA === D.gfa`);
  near(bo.metrics.nia, D.nia, 0.01, `Option ${i + 1} NIA === D.nia`);
  ok(bo.metrics.units === D.units, `Option ${i + 1} homes (${bo.metrics.units}) === D.units (${D.units})`);
  ok(bo.metrics.parkingProvided === D.parking.provided, `Option ${i + 1} parkingProvided parity`);
  ok(bo.metrics.parkingRequired === D.parking.required, `Option ${i + 1} parkingRequired parity`);
  near(bo.metrics.height, D.height, 0.01, `Option ${i + 1} height parity`);
  near(bo.metrics.coverage, D.coverage, 0.01, `Option ${i + 1} coverage parity`);
  near(bo.metrics.far, D.far, 0.001, `Option ${i + 1} FAR parity`);
  near(bo.investment.revenue, D.feasibility.revenue, 1, `Option ${i + 1} revenue === T-026 feasibility`);
  near(bo.investment.surplus, D.feasibility.profit, 1, `Option ${i + 1} surplus === T-026 feasibility`);
  const svg = sitePlanThumbSVG(board.plotRing, bo.footprints);
  ok(svg.includes('<svg') && svg.includes('<polygon'), `Option ${i + 1} renders site plan thumbnail SVG`);
}

// What-if deltas against Option 1
ok(board.options[0].deltas === null, 'Option 1 is baseline (no delta)');
near(board.options[1].deltas.gfa, computed[1].D.gfa - computed[0].D.gfa, 0.01, 'Option 2 What-if GFA delta exact');
ok(board.options[2].deltas.units === computed[2].D.units - computed[0].D.units, 'Option 3 What-if homes delta exact');

// 2. Confidential project hides all money figures and displays "financial figures hidden"
project.confidential = true;
const confBoard = buildOptionBoard(project, computed);
ok(confBoard.confidential === true && confBoard.hideFinance === true, 'confidential project defaults hideFinance=true');
for (const bo of confBoard.options) {
  ok(bo.investment.hidden === true && bo.investment.revenue === null && bo.investment.surplus === null && bo.investment.cost === null, `${bo.name} masks all money numbers`);
  ok(bo.investment.label === CONFIDENTIAL_HIDDEN_TEXT, `${bo.name} sets label "${CONFIDENTIAL_HIDDEN_TEXT}"`);
}
const confHtml = renderOptionBoardHTML(confBoard, [alt1, alt2, alt3]);
ok(confHtml.includes(CONFIDENTIAL_HIDDEN_TEXT) && !confHtml.includes('AED'), 'confidential HTML displays "financial figures hidden" and leaks no AED figures');

// 3. Shared flythrough path across options (20–30 s)
const p1 = buildFlythroughPath(project, computed[0].D, { durationSec: 22 });
const p2 = buildFlythroughPath(project, computed[1].D, { durationSec: 22 });
ok(p1.durationSec === 22 && p2.durationSec === 22, 'flythrough duration 22 s (within 20–30 s)');
const startPose = sampleFlythroughPose(p1, 0);
const midOrbit = sampleFlythroughPose(p1, 0.3);
const streetStart = sampleFlythroughPose(p1, 0.75);
const streetEnd = sampleFlythroughPose(p1, 1.0);
ok(Math.hypot(startPose.pos[0] - midOrbit.pos[0], startPose.pos[2] - midOrbit.pos[2]) > 20, 'orbit segment moves camera smoothly around plot');
ok(streetEnd.pos[1] < startPose.pos[1], 'street pass drops from aerial orbit to street-level height');
ok(Math.hypot(streetEnd.pos[0] - streetStart.pos[0], streetEnd.pos[2] - streetStart.pos[2]) > 15, 'street pass travels along front road');

console.log(`t036-option-board-flythrough: ${checks} checks passed`);
