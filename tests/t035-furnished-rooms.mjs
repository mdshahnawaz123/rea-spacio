// T-035: Furnished unit plans, furniture-fit geometry checks, sourced DBC 2021 room checks, and DXF A-FURN layer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildSheets, sheetSVG, sheetsDXF } = await import('../web/js/drawings.js');
const {
  FURNITURE_CATALOG,
  DBC_ROOM_RULES,
  furnishRoom,
  checkRoom,
  analyzeDesignRooms,
} = await import('../web/js/furniture.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

const rectShape = (w, h) => [{ outer: [[0, 0], [w, 0], [w, h], [0, h]], holes: [] }];

// 1. Generous synthetic bedroom (3.6 × 4.0 m = 14.4 m²): double bed + clearances + wardrobe fit cleanly
const generousBed = { kind: 'bedroom', label: 'Bed 1', area: 14.4, width: 3.6, depth: 4.0, shape: rectShape(3.6, 4.0) };
const genFurn = furnishRoom(generousBed);
ok(genFurn.fitOk === true && genFurn.fitIssue === null, 'furniture fits in generous 3.6×4.0 m synthetic bedroom');
ok(genFurn.items.some((i) => i.kind === 'bed' && i.clearanceRect && i.fits), 'generous bedroom places double bed + clearance zone');
ok(genFurn.items.some((i) => i.kind === 'wardrobe'), 'generous bedroom also places wardrobe');
const genChk = checkRoom(generousBed);
ok(genChk.status === 'pass' && genChk.fitOk === true, 'generous bedroom passes DBC 2021 Table B.3 and furniture fit');

// 2. Narrow 2.2 m wide synthetic bedroom (2.2 × 4.8 m = 10.56 m²): fails furniture fit ("furniture does not fit")
//    EVEN WHEN no area/width rule is set!
const narrowBed = { kind: 'bedroom', label: 'Bed 2', area: 10.56, width: 2.2, depth: 4.8, shape: rectShape(2.2, 4.8) };
const narrowFurn = furnishRoom(narrowBed);
ok(narrowFurn.fitOk === false && String(narrowFurn.fitIssue).includes('furniture does not fit'), '2.2 m wide bedroom fails with "furniture does not fit"');

const noRuleChk = checkRoom(narrowBed, {
  ruleOverrides: { bedroom: { minArea: null, minWidth: null, source: 'not set' } },
});
const areaChk = noRuleChk.checks.find((c) => c.id === 'minArea');
const widthChk = noRuleChk.checks.find((c) => c.id === 'minWidth');
const fitChk = noRuleChk.checks.find((c) => c.id === 'furnitureFit');
ok(areaChk.status === 'not checked' && areaChk.threshold === 'not set', 'blank area threshold gives "not checked" / "not set"');
ok(widthChk.status === 'not checked' && widthChk.threshold === 'not set', 'blank width threshold gives "not checked" / "not set"');
ok(fitChk.status === 'fail' && fitChk.value === 'furniture does not fit', 'furniture fit fails even when area/width rules are blank');
ok(noRuleChk.status === 'fail', 'room overall status is fail when furniture does not fit');

// 3. Unverified bathroom thresholds stay null -> "not checked" (never invented)
ok(DBC_ROOM_RULES.bath.minArea === null && DBC_ROOM_RULES.bath.minWidth === null && DBC_ROOM_RULES.bath.clearance === null, 'unverified bathroom thresholds are null');
const bathRoom = { kind: 'bath', label: 'Bath 1', area: 4.6, width: 1.9, depth: 2.4, shape: rectShape(1.9, 2.4) };
const bathChk = checkRoom(bathRoom);
ok(bathChk.checks.find((c) => c.id === 'minArea').status === 'not checked', 'bathroom minArea is "not checked"');
ok(bathChk.checks.find((c) => c.id === 'clearance').status === 'not checked', 'bathroom clearance is "not checked"');
ok(bathChk.furniture.items.some((i) => i.kind === 'wc') && bathChk.furniture.items.some((i) => i.kind === 'basin'), 'bathroom places WC and basin');

// 4. Living room & kitchen furniture blocks + clearances
const livingRoom = { kind: 'living', label: 'Living', area: 22.0, width: 5.5, depth: 4.0, shape: rectShape(5.5, 4.0) };
const livChk = checkRoom(livingRoom);
ok(livChk.status === 'pass' && livChk.furniture.items.some((i) => i.kind === 'sofa') && livChk.furniture.items.some((i) => i.kind === 'dining_table'), 'living room places sofa, coffee table, and dining table');

const kitchenRoom = { kind: 'kitchen', label: 'Kitchen', area: 6.2, width: 2.2, depth: 2.8, shape: rectShape(2.2, 2.8) };
const kitChk = checkRoom(kitchenRoom);
ok(kitChk.status === 'pass' && kitChk.furniture.items.some((i) => i.kind === 'kitchen_run'), 'kitchen places kitchen run + work clearance');
ok(kitChk.checks.find((c) => c.id === 'clearance').status === 'not checked', 'unverified kitchen clearance stays "not checked"');

// 4b. An open kitchen is not failed on the enclosed-kitchen minimum; furniture keeps clear of a door swing
const openK = checkRoom({ kind: 'kitchen', label: 'Open kitchen', enclosed: false, area: 3.96, shape: rectShape(2.2, 1.8) });
ok(openK.status === 'pass' && openK.checks.find((c) => c.id === 'minArea').status === 'not checked', 'open kitchen: the enclosed-kitchen minimum does not apply');
ok(checkRoom({ kind: 'kitchen', label: 'Kitchen', area: 3.96, shape: rectShape(2.2, 1.8) }).status === 'fail', 'an enclosed kitchen that small still fails');
const swing = [[0, 0], [0.9, 0], [0.9, 0.9], [0, 0.9]];
const withDoor = furnishRoom({ ...generousBed, keep: [swing], windows: [{ a: [1, 4], b: [2.6, 4] }] });
ok(withDoor.fitOk && withDoor.items.length === 2, 'bed and wardrobe fit beside the door');
ok(withDoor.items.every((i) => Math.min(...i.rect.map((p) => p[0])) > 0.88 || Math.min(...i.rect.map((p) => p[1])) > 0.88), 'nothing stands in the door swing');

// 5. Full synthetic residential design: Room checks + Area Schedule counts + A-400 furnished plans + DXF layer A-FURN
const project = newProject('T035 Synthetic Furnished Residential');
project.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
project.units.mix = {
  studio: { share: 0, area: 40 },
  b1: { share: 30, area: 68 },
  b2: { share: 70, area: 108 },
  b3: { share: 0, area: 135 },
  b4: { share: 0, area: 170 },
};
const bldg = createBuilding([[12, 12], [68, 12], [68, 34], [12, 34]], {
  name: 'Residential Block',
  use: 'residential',
  floors: 3,
  ftf: 3.2,
});
const D = computeDesign(project, { id: 'opt1', name: 'Furnished Scheme', masses: [bldg] });
const report = analyzeDesignRooms(D, project);
ok(report.totals.units > 0 && report.totals.rooms > 0, `analyzed ${report.totals.rooms} rooms across ${report.totals.units} homes`);
ok(report.byType.some((b) => b.key === 'b2'), '2 Bed unit type present in room-check summary');

const sheets = buildSheets(project, D, { altName: 'Furnished Scheme', paper: 'A3' });
const areaSheet = sheets.find((s) => s.num === 'A-020');
const unitSheet = sheets.find((s) => s.num === 'A-400');
ok(Boolean(areaSheet) && sheetSVG(areaSheet).includes('Room-size'), 'A-020 area schedule includes room-check summary counts');
ok(Boolean(unitSheet) && sheetSVG(unitSheet).includes('stroke-dasharray:.9 .7'), 'A-400 furnished typical unit plan renders furniture + dashed clearances');
const dxf = sheetsDXF(sheets);
ok(dxf.includes('A-FURN'), 'DXF export contains layer A-FURN');
ok(Object.keys(FURNITURE_CATALOG).length >= 10, 'FURNITURE_CATALOG documents standard concept block sizes');

console.log(`t035-furnished-rooms: ${checks} checks passed`);
