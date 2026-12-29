// Planning data sheet and elemental cost plan of a design option.
//
// Data sheet: the planning figures an authority data sheet asks for (plot, areas, FAR, coverage, height, storeys,
// homes by type, parking), each with where it comes from: computed by REA Spacio, set in the brief, or not set.
// It follows no authority's template field by field; copy the figures into the authority's own form. Nothing is
// filled in that the project does not hold: a missing value stays "not set".
//
// Cost plan: the design's quantities grouped by building element in the order of RICS NRM1 (substructure, frame and
// upper floors, roof, external walls and windows, internal walls and doors, finishes, services, external works),
// with the matching Masterplan Twin BOQ sections, so a concept's cost plan and the BIM quantities line up later.
// The single construction rate of the feasibility is never split by assumed percentages: an element is priced only
// when its own rate is entered (feasibility.rate_* in AED); otherwise it shows the quantity alone.
import * as P from './poly.js';
import { roofSurfaceArea, roofWindowArea } from './roof-shapes.js';
import { UNIT_TYPES, RULE_PRESETS } from './model.js';
import { bodyHeight, buildingParts, detailsOf } from './parametric.js';
import { hasFacadeStudy, evaluateFacadeStudy } from './facade-study.js';
import { hasFacadeSystem } from './facade-system.js';

const r1 = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

export function projectDataSheet(project, D, altName = '') {
  const b = project.brief || {}, rules = project.rules || {}, rows = [];
  const add = (section, item, value, unit, source) => rows.push({ section, item, value: value == null || value === '' ? 'not set' : value, unit: unit || '', source });
  const ENG = 'ArchiTwin Concept (computed)', BRIEF = 'Brief (entered)', SET = 'Project setting';
  add('Project', 'Project name', project.name, '', SET);
  add('Project', 'Design option', altName, '', SET);
  add('Project', 'Address', project.site?.address, '', SET);
  add('Project', 'Location (lat, lon)', project.site?.origin ? `${r1(project.site.origin.lat, 6)}, ${r1(project.site.origin.lon, 6)}` : null, '', SET);
  add('Project', 'Rule set', RULE_PRESETS[rules.preset]?.label || rules.preset, '', SET);
  add('Project', 'Authority / approval reference', project.compliance?.reference, '', SET);
  add('Plot', 'Plot area', r1(D.plotArea), 'm²', ENG);
  add('Plot', 'Buildable area inside setbacks', r1(P.regionArea(D.buildable || [])), 'm²', ENG);
  for (const [k, l] of [['setback_front', 'Setback, front (road)'], ['setback_side', 'Setback, side'], ['setback_rear', 'Setback, rear']]) add('Plot', l, b[k], 'm', BRIEF);
  add('Areas', 'Gross floor area (GFA), proposed', r1(D.gfa), 'm²', ENG);
  add('Areas', 'GFA, permitted (max FAR × plot area)', b.max_far && D.plotArea ? r1(b.max_far * D.plotArea) : null, 'm²', b.max_far ? `${BRIEF} × ${ENG}` : BRIEF);
  for (const [use, a] of Object.entries(D.gfaByUse || {})) if (a > 0) add('Areas', `GFA, ${use}`, r1(a), 'm²', ENG);
  add('Areas', 'Gross internal area (GIA)', r1(D.gia), 'm²', ENG);
  add('Areas', 'Net internal area (NIA)', r1(D.nia), 'm²', ENG);
  add('Areas', 'Efficiency (NIA / GFA)', D.gfa ? r1(100 * D.nia / D.gfa) : null, '%', ENG);
  add('Ratios', 'Floor area ratio (FAR), proposed', r1(D.far, 2), '', ENG);
  add('Ratios', 'FAR, permitted', b.max_far, '', BRIEF);
  add('Ratios', 'Site coverage, proposed', r1(D.coverage), '%', ENG);
  add('Ratios', 'Site coverage, permitted', b.max_coverage, '%', BRIEF);
  add('Ratios', 'Open plot area', r1(D.openSpace), '%', ENG);
  add('Height', 'Building height, proposed (highest)', r1(D.height), 'm', ENG);
  add('Height', 'Building height, permitted', b.max_height, 'm', BRIEF);
  add('Height', 'Storeys, proposed (most)', D.storeys, '', ENG);
  add('Height', 'Storeys, permitted', b.max_floors, '', BRIEF);
  for (const x of D.masses || []) {
    if (!x.m) continue;
    add('Buildings', `${x.m.name || 'Building'}: use · storeys · height · GFA`,
      `${x.m.use} · ${x.m.floors}${x.storeys > x.m.floors ? ` (up to level ${x.storeys})` : ''} · ${r1(x.top)} m · ${r1(x.gfa)} m²`, '', ENG);
  }
  for (const t of UNIT_TYPES) if (D.mix?.[t.key]) add('Homes', t.label, D.mix[t.key], 'homes', ENG);
  add('Homes', 'Homes, total', D.units || 0, 'homes', ENG);
  if (D.keys) add('Homes', 'Hotel keys', D.keys, 'keys', ENG);
  const roofs = roofTotals(D);
  if (roofs) { add('Areas', 'Roof area on the slopes (shaped roofs, eaves included)', r1(roofs.area), 'm²', ENG); if (roofs.windows) add('Areas', 'Roof window glass', r1(roofs.windows), 'm²', ENG); }
  const pk = D.parking || {};
  add('Parking', 'Parking required', r1(pk.required, 0), 'bays', ENG);
  add('Parking', 'Parking provided', r1(pk.provided, 0), 'bays', ENG);
  const al = pk.surface?.allocation;
  if (al?.accessibleTarget) add('Parking', 'Accessible bays (surface)', `${al.accessible} of ${al.accessibleTarget}`, 'bays', ENG);
  if (al?.evTarget) add('Parking', 'EV bays (surface)', `${al.ev} of ${al.evTarget}`, 'bays', ENG);
  if (Number.isFinite(pk.basements)) add('Parking', 'Basement levels', pk.basements, '', ENG);
  if (D.landscape?.community?.gsf != null) add('Landscape', 'Green Space Factor', r1(D.landscape.community.gsf, 2), '', ENG);
  return rows;
}

/** Sloped area and roof window glass of the buildings with a shaped roof; null when there is none. */
export function roofTotals(D) {
  const own = (D.masses || []).filter((x) => x.m && x.m.use !== 'parking' && roofSurfaceArea(x.m) != null);
  return own.length ? { area: own.reduce((t, x) => t + roofSurfaceArea(x.m), 0), windows: own.reduce((t, x) => t + roofWindowArea(x.m), 0) } : null;
}

// RICS NRM1 element order; Masterplan Twin BOQ section numbers (backend/app/boq.py) for each
export const ELEMENT_RATE_FIELDS = [
  ['rate_substructure', 'Substructure', 'AED/m² footprint + basement', 50], ['rate_frame', 'Frame and upper floors', 'AED/m² GFA', 50],
  ['rate_roof', 'Roof', 'AED/m² roof', 50], ['rate_external_walls', 'External walls (solid)', 'AED/m² wall', 50],
  ['rate_windows', 'Windows and glazing', 'AED/m² glazing', 50], ['rate_internal', 'Internal walls and doors', 'AED/m² GFA', 50],
  ['rate_finishes', 'Internal finishes', 'AED/m² NIA', 50], ['rate_services', 'Services', 'AED/m² GFA', 50],
];

export const ELEMENTS = [
  { key: 'substructure', label: '1 Substructure', unit: 'm² footprint + basement', mt: ['01'] },
  { key: 'frame', label: '2.1–2.2 Frame and upper floors', unit: 'm² GFA', mt: ['02', '03', '04'] },
  { key: 'roof', label: '2.3 Roof', unit: 'm² roof', mt: ['06'] },
  { key: 'external_walls', label: '2.5–2.6 External walls (solid part)', unit: 'm² wall', mt: ['07', '08'] },
  { key: 'windows', label: '2.6 Windows and glazing', unit: 'm² glazing', mt: ['08', '10'] },
  { key: 'internal', label: '2.7–2.8 Internal walls and doors', unit: 'm² GFA', mt: ['07', '11'] },
  { key: 'finishes', label: '3 Internal finishes', unit: 'm² NIA', mt: ['13'] },
  { key: 'services', label: '5 Services', unit: 'm² GFA', mt: ['15', '16', '17'] },
  { key: 'external_works', label: '8 External works (parking paving, landscape)', unit: 'AED (from the feasibility)', mt: [] },
];

function perimeter(R) {
  return (R || []).reduce((t, s) => t + [s.outer, ...(s.holes || [])].reduce((u, r) => u + r.reduce((v, p, i) => v + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0), 0), 0);
}

export function costPlan(project, D) {
  const f = project.feasibility || {};
  const wwr = Math.max(0, Math.min(100, Number(project.units?.wwr) || 0)) / 100;
  let footprint = 0, roof = 0, facade = 0, glazingArea = 0, roofGlass = 0, sloped = false, usedPerOrientation = false;
  for (const x of D.masses || []) {
    if (!x.m || x.m.use === 'parking') continue;
    const a = P.regionArea(x.m.shapes || []);
    if ((x.m.base || 0) < 0.5) footprint += a;
    // a flat roof is its plate (concept volumes: the top plate equals the footprint); a shaped one is measured on its slopes
    const slopes = roofSurfaceArea(x.m); roof += slopes ?? a;
    if (slopes != null) { sloped = true; roofGlass += roofWindowArea(x.m); }
    const fArea = perimeter(x.m.shapes) * bodyHeight(x.m);
    facade += fArea;
    if (hasFacadeStudy(x.m) || hasFacadeSystem(x.m)) {
      const fs = evaluateFacadeStudy(x.m, project, { buildingPartsFn: buildingParts, detailsOfFn: detailsOf, bodyHeightFn: bodyHeight });
      glazingArea += Math.min(fArea, fs.totalGlazedArea);
      usedPerOrientation = true;
    } else {
      glazingArea += fArea * wwr;
    }
  }
  const solidWallArea = Math.max(0, facade - glazingArea);
  const basement = D.feasibility?.basementArea || 0;
  const q = {
    substructure: footprint + basement, frame: D.gfa || 0, roof, external_walls: solidWallArea, windows: glazingArea + roofGlass,
    internal: D.gfa || 0, finishes: D.nia || 0, services: D.gfa || 0,
    external_works: (D.feasibility?.surfaceParkingCost || 0) + (D.feasibility?.landscapeCost || 0),
  };
  const rows = ELEMENTS.map((e) => {
    const rate = e.key === 'external_works' ? 1 : Number(f[`rate_${e.key}`]);
    const priced = e.key === 'external_works' ? true : Number.isFinite(rate) && rate > 0;
    return { ...e, quantity: r1(q[e.key]), rate: priced && e.key !== 'external_works' ? rate : null,
      amount: priced ? r1(q[e.key] * (e.key === 'external_works' ? 1 : rate), 0) : null };
  });
  const elemental = rows.filter((r) => r.key !== 'external_works');
  const allPriced = elemental.every((r) => r.amount != null);
  const elementalTotal = allPriced ? elemental.reduce((t, r) => t + r.amount, 0) : null;
  // the feasibility's own above-ground construction figure: gross area × its single rate (feasibility.js)
  const singleRate = (D.gross || 0) * (Number(f.build_cost === undefined ? 4500 : f.build_cost) || 0);
  return {
    rows, priced: elemental.filter((r) => r.amount != null).length, of: elemental.length,
    elementalTotal, singleRateTotal: r1(singleRate, 0), basementTotal: r1(basement * (Number(f.basement_cost ?? 2200) || 0), 0),
    difference: elementalTotal != null && singleRate ? r1(elementalTotal - singleRate, 0) : null,
    facadeArea: r1(facade), roofWindowArea: r1(roofGlass), wwr: facade > 0.01 ? Math.round((100 * glazingArea) / facade) : Math.round(wwr * 100),
    usedPerOrientationGlazing: usedPerOrientation,
    method: 'Quantities from the concept volumes, in RICS NRM1 element order. An element is priced only with its own rate; the feasibility\'s single construction rate is not split by assumed shares.'
      + (sloped ? ' Shaped roofs are measured on the slopes, eaves included; gable end walls are not measured.' : '')
      + (roofGlass ? ' Windows and glazing include the roof windows.' : ''),
  };
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const dataSheetCSV = (rows) => ['Section,Item,Value,Unit,Source', ...rows.map((r) => [r.section, r.item, r.value, r.unit, r.source].map(csvCell).join(','))].join('\r\n');
export const costPlanCSV = (cp) => ['Element,Quantity,Unit,Rate (AED),Amount (AED),ArchiTwin Hub BOQ sections',
  ...cp.rows.map((r) => [r.label, r.quantity, r.unit, r.rate ?? '', r.amount ?? 'not priced', r.mt.join(' ')].map(csvCell).join(',')),
  ['Elemental total', '', '', '', cp.elementalTotal ?? `not all elements priced (${cp.priced}/${cp.of})`, ''].map(csvCell).join(','),
  ['Single-rate construction above ground (feasibility)', '', '', '', cp.singleRateTotal, ''].map(csvCell).join(','),
  ['Basement construction (feasibility)', '', '', '', cp.basementTotal, ''].map(csvCell).join(','),
  ['Note', cp.method].map(csvCell).join(',')].join('\r\n');
