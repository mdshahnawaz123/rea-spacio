import { bodyHeight, roofRise } from './parametric.js';
import { FEASIBILITY_DEFAULTS } from './feasibility.js';
import { codePreset } from './code-rules.js';
// Project data model, defaults and rule sets.

export const USES = {
  residential: { label: 'Residential', color: 0xe8b86b, css: '#e8b86b' },
  office: { label: 'Office', color: 0x6ba8e8, css: '#6ba8e8' },
  retail: { label: 'Retail', color: 0xd9779b, css: '#d9779b' },
  hotel: { label: 'Hotel', color: 0xa98be0, css: '#a98be0' },
  parking: { label: 'Parking', color: 0x9aa3b2, css: '#9aa3b2' },
};

export const UNIT_TYPES = [
  { key: 'studio', label: 'Studio', css: '#9fd3f5' },
  { key: 'b1', label: '1 Bed', css: '#a8dfae' },
  { key: 'b2', label: '2 Bed', css: '#f4d58d' },
  { key: 'b3', label: '3 Bed', css: '#f2ab9c' },
  { key: 'b4', label: '4 Bed', css: '#c7a8e8' },
];

export const BRIEF_FIELDS = [
  ['Planning limits', [
    ['target_gfa', 'Target GFA', 'm²', 500], ['max_far', 'Max FAR', '', 0.1], ['max_coverage', 'Max site coverage', '%', 1],
    ['max_height', 'Max height', 'm', 1], ['max_floors', 'Max storeys', '', 1]]],
  ['Setbacks', [['setback_front', 'Front (road)', 'm', 0.5], ['setback_side', 'Side', 'm', 0.5], ['setback_rear', 'Rear', 'm', 0.5]]],
  ['Programme', [['res_share', 'Residential', '% of GFA', 1], ['office_share', 'Office', '% of GFA', 1], ['retail_share', 'Retail', '% of GFA', 1]]],
  ['Massing', [['typical_ftf', 'Floor height (upper)', 'm', 0.1], ['podium_ftf', 'Floor height (podium)', 'm', 0.1], ['podium_floors', 'Podium storeys', '', 1],
    ['tower_floorplate', 'Tower floor plate', 'm²', 50], ['bar_depth', 'Bar / wing depth', 'm', 0.5], ['bar_spacing', 'Bar spacing', 'm', 1]]],
];

export const UNIT_FIELDS = [
  ['unit_depth', 'Apartment depth', 'm', 0.5], ['office_depth', 'Office lease depth', 'm', 0.5], ['corridor_w', 'Corridor width', 'm', 0.1],
  ['wwr', 'Window-to-wall ratio', '%', 1],
];

export const PARKING_FIELDS = [
  ['studio', 'Bays per studio', '', 0.1], ['b1', 'Bays per 1 bed', '', 0.1], ['b2', 'Bays per 2 bed', '', 0.1], ['b3', 'Bays per 3 bed', '', 0.1],
  ['visitor_pct', 'Visitor', '%', 1], ['office_m2_per_bay', 'Office: m² per bay', 'm²', 5], ['retail_m2_per_bay', 'Retail: m² per bay', 'm²', 5],
  ['b4', 'Bays per 4 bed', '', 0.1],
  ['hotel_keys_per_bay', 'Hotel: keys per bay', '', 0.5],
  ['bay_w', 'Bay width', 'm', 0.1], ['bay_l', 'Bay length', 'm', 0.1], ['aisle_w', 'Aisle width', 'm', 0.1], ['basement_h', 'Basement storey height', 'm', 0.1],
];

// Rule sets. Values are early-design placeholders that a user must confirm with the authority.
export const RULE_FIELDS = [
  ['Daylight', [['min_vsc', 'Min. vertical sky component on windows', '%', 0.5], ['min_adf', 'Min. average daylight factor per home', '%', 0.1],
    ['daylight_pass_share', 'Homes that must meet the daylight factor', '%', 1], ['min_sun_garden', 'Open space with ≥ 2 h sun on 21 March', '%', 1]]],
  ['Fire & escape', [['max_travel', 'Max. travel distance to a stair', 'm', 1], ['max_dead_end', 'Max. dead-end corridor', 'm', 0.5], ['min_corridor', 'Min. corridor width', 'm', 0.1],
    ['min_stairs_high', 'Stairs per core above 3 storeys', '', 1], ['fire_lift_h', 'Fire-fighting lift above', 'm', 1]]],
  ['Plot and parking concept limits', [['min_open_space', 'Min. open plot area', '%', 1], ['min_bay_w', 'Min. bay width', 'm', 0.1], ['min_bay_l', 'Min. bay length', 'm', 0.1], ['min_aisle_w', 'Min. aisle width', 'm', 0.1]]],
  ['Site', [['min_separation', 'Min. distance between buildings', 'm', 0.5], ['max_basements', 'Max. basement levels', '', 1]]],
  ['Structure (screening)', [['max_span', 'Max. column span (RC flat slab ≈ 9, PT flat slab ≈ 13)', 'm', 0.5]]],
  ['Noise', [['noise_limit', 'Facade noise limit (day)', 'dB(A)', 1], ['noise_pass_share', 'Homes below the limit', '%', 1]]],
];

export const RULE_PRESETS = {
  dubai: { label: 'Dubai Municipality (concept assumptions)', max_span: 9, max_dead_end: 15, min_vsc: 15, min_adf: 1.5, daylight_pass_share: 75, min_sun_garden: 50, max_travel: 45, min_corridor: 1.8, min_stairs_high: 2, fire_lift_h: 28, min_separation: 12, max_basements: 4, noise_limit: 60, noise_pass_share: 80 },
  uk: { label: 'UK-style (BRE)', max_span: 9, max_dead_end: 15, min_vsc: 27, min_adf: 1.5, daylight_pass_share: 90, min_sun_garden: 50, max_travel: 18, min_corridor: 1.2, min_stairs_high: 1, fire_lift_h: 18, min_separation: 18, max_basements: 3, noise_limit: 55, noise_pass_share: 90 },
  nordic: { label: 'Nordic-style', max_span: 9, max_dead_end: 15, min_vsc: 30, min_adf: 2.0, daylight_pass_share: 90, min_sun_garden: 50, max_travel: 30, min_corridor: 1.3, min_stairs_high: 2, fire_lift_h: 24, min_separation: 15, max_basements: 3, noise_limit: 55, noise_pass_share: 90 },
  custom: { label: 'Custom' },
};
// Code-based sets (code-rules.js): the code figures replace the concept values; daylight, noise and basement values are not code values.
{
  const { label, ...concept } = RULE_PRESETS.dubai;
  const base = { min_open_space: 0, min_bay_w: 2.5, min_bay_l: 5.5, min_aisle_w: 6, ...concept };
  RULE_PRESETS.dbc = { label: 'Dubai Building Code 2021 + UAE Fire Code (screening)', ...codePreset('dbc', base) };
  RULE_PRESETS.ibc = { label: 'International Building Code 2021 (screening)', ...codePreset('ibc', base) };
}

/** Bays per home for new projects: Dubai Building Code 2021, B.7.2.6.1, Table B.13. The plot's affection plan or development control
 *  regulations take precedence. Table B.13 lists no visitor bays for homes; visitor bays are added only when the user says so (visitor-parking.js). */
export const HOME_BAYS = { studio: 1, b1: 1, b2: 1, b3: 2, b4: 2 };

export function newProject(name = 'Untitled project') {
  return {
    name,
    site: {
      address: '', origin: null, plot: [[0, 0], [110, 0], [110, 80], [0, 80]], plotHoles: [], frontEdges: [0], edgeSetbacks: {},
      villaSubPlots: [], villaRoads: [],
      context: { buildings: [], roads: [], greens: [], waters: [] }, landmarks: [], imported: null,
      terrain: null, platform: null, gradingPads: [], underlay: null,
    },
    brief: {
      target_gfa: 30000, max_far: 4.5, max_coverage: 50, max_height: 90, max_floors: 25,
      setback_front: 6, setback_side: 4, setback_rear: 6,
      res_share: 85, office_share: 0, retail_share: 15,
      typical_ftf: 3.2, podium_ftf: 4.5, podium_floors: 2, tower_floorplate: 900, bar_depth: 20, bar_spacing: 24,
    },
    units: {
      mix: { studio: { share: 15, area: 40 }, b1: { share: 40, area: 62 }, b2: { share: 35, area: 95 }, b3: { share: 10, area: 130 }, b4: {share:0,area:170} },
      unit_depth: 9, office_depth: 12, corridor_w: 1.8, wwr: 40,
    },
    parking: { ...HOME_BAYS, visitor_pct: 0, visitor_asked: false, office_m2_per_bay: 50, retail_m2_per_bay: 70, hotel_keys_per_bay: 4,
      bay_w: 2.5, bay_l: 5.5, aisle_w: 6, basement_h: 3.4, surface_enabled:false, surface_primary_enabled:true, surface_lots:[], surface_boundary:[], basement_boundary:[], layout_angle:null, layout_style:'joined', boundary_setback:.6, surface_entry:[], basement_entry:[], ramp_design:false, ramp_vehicle_route:false, ramp_width:7, ramp_ratio:7, ramp_landing:3, ramp_transition:0, ramp_clearance_check:false, ramp_headroom:2.4, vehicle_height:1.8, vehicle_wheelbase:2.8, vehicle_ground:.15, vehicle_bottom_margin:.03, vehicle_roof_margin:.2, vehicle_check:false, vehicle_length:4.8, vehicle_width:1.9, vehicle_margin:.25, vehicle_radius:5, accessible_bays:0, ev_bays:0, accessible_width:3.6, accessible_aisle:1.2 },
    rules: { min_open_space: 0, min_bay_w: 2.5, min_bay_l: 5.5, min_aisle_w: 6, preset: 'dubai', ...RULE_PRESETS.dubai },
    feasibility: { ...FEASIBILITY_DEFAULTS },
    compliance: { authority: 'Dubai Municipality', reference: '', reviewed: false },
    analysis: { month: 3, day: 21, hour: 12, wind_dir: 315, wind_speed: 5, live: true },
    display: { metricPins: ['gfa','gia','nia'] },
    buildingTypes: [],
    buildingTemplates: [],
    valueTiers: [],
    alternatives: [],
    activeAlt: null,
  };
}

/** Fill in fields added in later versions so old projects keep working. */
export function upgrade(p) {
  const d = newProject(p.name);
  // before 31 December 2026 the app added 10% visitor bays without asking: those projects keep their figure
  const pk = p.parking || {}, early = !('visitor_asked' in pk); if (early) p.parking = { ...pk, visitor_pct: pk.visitor_pct ?? 10, visitor_asked: true };
  for (const k of ['site', 'brief', 'units', 'parking', 'rules', 'analysis', 'feasibility', 'compliance', 'display']) p[k] = { ...d[k], ...(p[k] || {}) };
  // Values that the app expects as numbers or from a fixed list: anything else (hand-edited or imported
  // files) falls back to the default instead of crashing the app or ending up inside the page.
  for (const k of ['brief', 'units', 'parking', 'rules', 'analysis', 'feasibility']) {
    for (const [key, def] of Object.entries(d[k] || {})) {
      const v = p[k][key];
      if ((key === 'sale_price' || key === 'build_cost') && v === null) continue;            // cleared on purpose: "not set", not the starting value
      if (typeof def === 'number' && !(typeof v === 'number' && Number.isFinite(v))) {
        const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
        p[k][key] = Number.isFinite(n) ? n : def;
      }
      if (typeof def === 'boolean' && typeof v !== 'boolean') p[k][key] = def;
    }
  }
  if (p.parking.layout_angle != null && !Number.isFinite(+p.parking.layout_angle)) p.parking.layout_angle = null;
  if (!['legacy', 'joined', 'grid', 'island', 'optimized'].includes(p.parking.layout_style)) p.parking.layout_style = 'legacy';
  if (Array.isArray(p.parking.surface_lots)) for (const lot of p.parking.surface_lots) if (lot && lot.layout_style != null && !['legacy', 'joined', 'grid', 'island', 'optimized'].includes(lot.layout_style)) lot.layout_style = 'legacy';
  const okStyle = (o) => { if (o && typeof o === 'object' && o.layout_style != null && !['legacy', 'joined', 'grid', 'island', 'optimized'].includes(o.layout_style)) o.layout_style = 'legacy'; };
  okStyle(p.parking.surface_settings);
  if (Array.isArray(p.parking.surface_lots)) for (const lot of p.parking.surface_lots) okStyle(lot?.settings);
  if (typeof p.rules.preset !== 'string' || !Object.prototype.hasOwnProperty.call(RULE_PRESETS, p.rules.preset)) p.rules.preset = 'custom';
  p.units.mix = { ...d.units.mix, ...(p.units.mix || {}) };
  p.site.context = { ...d.site.context, ...(p.site.context || {}) };
  p.site.plotHoles = Array.isArray(p.site?.plotHoles)
    ? p.site.plotHoles.filter((h) => Array.isArray(h) && h.length >= 3)
    : [];
  p.site.gradingPads = Array.isArray(p.site?.gradingPads)
    ? p.site.gradingPads.filter((gp) => gp && Array.isArray(gp.ring) && gp.ring.length >= 3 && isFinite(gp.elevation))
    : [];
  p.site.edgeSetbacks = p.site?.edgeSetbacks && typeof p.site.edgeSetbacks === 'object' && !Array.isArray(p.site.edgeSetbacks)
    ? p.site.edgeSetbacks
    : {};
  p.site.villaSubPlots = Array.isArray(p.site?.villaSubPlots) ? p.site.villaSubPlots : [];
  p.site.villaRoads = Array.isArray(p.site?.villaRoads) ? p.site.villaRoads : [];
  if (!Array.isArray(p.site?.plot) || p.site.plot.length < 3) {
    p.site = p.site || {};
    p.site.plot = d.site.plot;
    p.site.plotRecovered = true;
  }
  if (!Array.isArray(p.site.frontEdges)) {
    p.site.frontEdges = [0];
  }
  p.alternatives = Array.isArray(p.alternatives) ? p.alternatives : [];
  for (const alt of p.alternatives) {
    if (alt && Array.isArray(alt.masses)) {
      for (const m of alt.masses) {
        if (m && !Array.isArray(m.shapes)) m.shapes = [];
      }
    }
  }
  p.buildingTypes = p.buildingTypes || [];
  p.buildingTemplates = p.buildingTemplates || [];
  p.site.landmarks = Array.isArray(p.site.landmarks) ? p.site.landmarks : [];
  p.valueTiers = Array.isArray(p.valueTiers) ? p.valueTiers : [];
  return p;
}

export const uid = () => Math.random().toString(36).slice(2, 10);
export const massTop = (m) => m.base + bodyHeight(m) + roofRise(m);
