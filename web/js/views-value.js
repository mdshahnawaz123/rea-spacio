// T-033: Views & Value per home — landmarks (BVH ray-cast visibility + outline share),
// per-home scorecard (views, winter sun, CRTN noise), user-defined premium tiers,
// 3D massing & floor-plan tier colouring, Excel export, and T-026 revenue link.
// All scores are early-design estimates; blank tier premiums default to 0% and are labelled "premium not set".
import * as THREE from 'three';
import * as P from './poly.js';
import { floorBase, storeyHeight, floorUse, floorLayout } from './parametric.js';
import { edgeRoles } from './sitecalc.js';
import { heightAt } from './terrain.js';
import { UNIT_TYPES, uid } from './model.js';
import { isConfidential } from './confidential.js';
import { buildBVH, unitReceptors, views, sunHours, noise, ROAD_LEVEL } from './sim/analysis.js';

export const VIEWS_VALUE_LABEL = 'Early-design estimate';
export const TIER_PALETTE = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48', '#0891b2'];
export const STANDARD_TIER_COLOR = '#94a3b8';

const UNIT_LABEL = Object.fromEntries(UNIT_TYPES.map((t) => [t.key, t.label]));
const _ray = new THREE.Ray();

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);

export function unitKey(massId, floorIndex, unitId) {
  return `${massId}|${floorIndex}|${unitId}`;
}

export function normalizeLandmark(lm, idx = 0) {
  const x = Number(lm?.x);
  const y = Number(lm?.y);
  const width = Number(lm?.width);
  const height = Number(lm?.height);
  const base = Number(lm?.base);
  return {
    id: String(lm?.id || `lm_${idx + 1}`),
    name: String(lm?.name || `Landmark ${idx + 1}`).trim() || `Landmark ${idx + 1}`,
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    width: Number.isFinite(width) && width > 0 ? width : 30,
    height: Number.isFinite(height) && height > 0 ? height : 40,
    base: Number.isFinite(base) ? base : 0,
  };
}

export function createLandmark({ name = 'Landmark', x = 0, y = 120, width = 30, height = 40, base = 0 } = {}) {
  return normalizeLandmark({ id: `lm_${uid()}`, name, x, y, width, height, base });
}

export function parsePremiumPct(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function formatPremiumPct(pct) {
  const p = parsePremiumPct(pct);
  if (p === null) return 'premium not set';
  const sign = p > 0 ? '+' : '';
  return `${sign}${r1(p)}%`;
}

export function normalizeTier(t, idx = 0) {
  const rules = Array.isArray(t?.rules)
    ? t.rules
        .filter((r) => r && typeof r.field === 'string' && r.field)
        .map((r) => ({
          field: r.field,
          op: r.op || '>=',
          value: r.value,
        }))
    : [];
  return {
    id: String(t?.id || `tier_${idx + 1}`),
    name: String(t?.name || `Tier ${idx + 1}`).trim() || `Tier ${idx + 1}`,
    color: String(t?.color || TIER_PALETTE[idx % TIER_PALETTE.length]),
    premiumPct: parsePremiumPct(t?.premiumPct),
    rules,
  };
}

export function createTier({ name = 'Premium', color = TIER_PALETTE[0], premiumPct = null, rules = [] } = {}) {
  return normalizeTier({ id: `tier_${uid()}`, name, color, premiumPct, rules });
}

function hitDist(bvh, o, d, far) {
  if (!bvh) return Infinity;
  _ray.origin.set(o[0], o[1], o[2]);
  _ray.direction.set(d[0], d[1], d[2]);
  const h = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
  return h ? h.distance : Infinity;
}

/**
 * Ray-cast visibility from one home receptor to a landmark's vertical outline silhouette.
 * Reuses the MeshBVH built by sim/analysis.js.
 * Plan (x, y) maps to world [x, elevation, -y].
 */
export function evaluateLandmarkVisibility(bvh, receptor, landmark) {
  const lm = normalizeLandmark(landmark);
  const p = receptor.p; // [wx, wy, wz]
  const n = receptor.n; // [nx, 0, nz]
  // Push ray origin cleanly past the building's own exterior wall thickness (unitReceptors sits near the inner wall face)
  const o = [p[0] + n[0] * 0.55, p[1], p[2] + n[2] * 0.55];
  const lx = lm.x;
  const lz = -lm.y;

  // Horizontal direction from receptor to landmark centre (in world XZ)
  const dxC = lx - o[0];
  const dzC = lz - o[2];
  const horizDist = Math.hypot(dxC, dzC);
  if (horizDist < 0.5) {
    return { visible: false, share: 0, visibleSamples: 0, totalSamples: 0 };
  }

  // Tangent perpendicular to sightline in horizontal plane for sampling landmark width
  const tx = -dzC / horizDist;
  const tz = dxC / horizDist;

  const cols = lm.width <= 2 ? 1 : 5;
  const rows = 4;
  let visibleSamples = 0;
  let totalSamples = 0;

  for (let c = 0; c < cols; c++) {
    const u = cols === 1 ? 0 : ((c / (cols - 1)) - 0.5) * lm.width;
    const wx = lx + tx * u;
    const wz = lz + tz * u;
    for (let r = 0; r < rows; r++) {
      const frac = rows === 1 ? 0.5 : 0.12 + (r / (rows - 1)) * 0.80;
      const wy = lm.base + lm.height * frac;
      totalSamples += 1;

      const vx = wx - o[0];
      const vy = wy - o[1];
      const vz = wz - o[2];
      const dist = Math.hypot(vx, vy, vz);
      if (dist < 0.5) continue;

      const dir = [vx / dist, vy / dist, vz / dist];
      // Must be in front of the home's window wall (~85° half-angle)
      const facing = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
      if (facing <= 0.08) continue;

      // Cast against massing + context; clear if no hit before landmark surface
      const far = Math.max(0.2, dist - 0.6);
      const hit = hitDist(bvh, o, dir, far);
      if (hit >= far) {
        visibleSamples += 1;
      }
    }
  }

  const share = totalSamples ? Math.round((1000 * visibleSamples) / totalSamples) / 10 : 0;
  return {
    visible: visibleSamples > 0,
    share,
    visibleSamples,
    totalSamples,
  };
}

function compareOp(actual, op, target) {
  if (actual == null || !Number.isFinite(actual)) return false;
  const t = Number(target);
  if (!Number.isFinite(t)) return false;
  if (op === '>=') return actual >= t;
  if (op === '>') return actual > t;
  if (op === '<=') return actual <= t;
  if (op === '<') return actual < t;
  if (op === '==') return Math.abs(actual - t) < 1e-6;
  return false;
}

/**
 * Evaluate all AND rules of a tier against one home scorecard row.
 */
export function evaluateTierRules(home, tier) {
  const rules = tier?.rules || [];
  if (!rules.length) return false;
  for (const rule of rules) {
    const f = rule.field;
    if (f.startsWith('landmark:')) {
      const lmId = f.slice('landmark:'.length);
      const lmRes = home.landmarks?.[lmId];
      if (rule.op === 'visible') {
        if (!lmRes || !lmRes.visible) return false;
      } else if (rule.op === 'not_visible') {
        if (lmRes && lmRes.visible) return false;
      } else {
        if (!lmRes || !compareOp(lmRes.share, rule.op, rule.value)) return false;
      }
    } else if (f === 'floor') {
      if (!compareOp(home.floor, rule.op, rule.value)) return false;
    } else if (f === 'green') {
      if (!compareOp(home.green, rule.op, rule.value)) return false;
    } else if (f === 'water') {
      if (!compareOp(home.water, rule.op, rule.value)) return false;
    } else if (f === 'open') {
      if (!compareOp(home.open, rule.op, rule.value)) return false;
    } else if (f === 'sunHours') {
      if (!compareOp(home.sunHours, rule.op, rule.value)) return false;
    } else if (f === 'noise') {
      if (!compareOp(home.noise, rule.op, rule.value)) return false;
    } else if (f === 'area') {
      if (!compareOp(home.area, rule.op, rule.value)) return false;
    } else if (f === 'type') {
      if (rule.op === '!=' ? home.type === rule.value : home.type !== rule.value) return false;
    } else {
      return false;
    }
  }
  return true;
}

/**
 * Assign the first matching user-defined tier to each home (fallback: Standard).
 * Blank premium % is treated as 0% in math and labelled "premium not set".
 */
export function assignTiers(homes, rawTiers = []) {
  const tiers = (rawTiers || []).map(normalizeTier);
  const countMap = new Map();
  for (const t of tiers) {
    countMap.set(t.id, {
      id: t.id,
      name: t.name,
      color: t.color,
      premiumPct: t.premiumPct,
      premiumLabel: formatPremiumPct(t.premiumPct),
      count: 0,
    });
  }
  const stdRec = {
    id: '__standard__',
    name: 'Standard',
    color: STANDARD_TIER_COLOR,
    premiumPct: null,
    premiumLabel: 'premium not set',
    count: 0,
  };

  const unitTierMap = new Map();
  const unitPremiumMap = new Map();
  let anyPremiumSet = false;

  const assigned = homes.map((h) => {
    let matched = null;
    for (const t of tiers) {
      if (evaluateTierRules(h, t)) {
        matched = t;
        break;
      }
    }
    const tierId = matched ? matched.id : stdRec.id;
    const tierName = matched ? matched.name : stdRec.name;
    const tierColor = matched ? matched.color : stdRec.color;
    const premiumPct = matched ? matched.premiumPct : null;
    const premiumLabel = formatPremiumPct(premiumPct);
    if (premiumPct !== null) anyPremiumSet = true;

    if (matched) countMap.get(matched.id).count += 1;
    else stdRec.count += 1;

    const k = unitKey(h.massId, h.floorIndex, h.unitId);
    unitTierMap.set(k, tierColor);
    unitPremiumMap.set(k, {
      tierId,
      tierName,
      tierColor,
      premiumPct,
      premiumLabel,
    });

    return {
      ...h,
      tierId,
      tierName,
      tierColor,
      premiumPct,
      premiumLabel,
    };
  });

  const tierCounts = [...countMap.values(), stdRec];
  const premiumStatus = anyPremiumSet ? 'set' : 'premium not set';
  return { homes: assigned, tiers, tierCounts, premiumStatus, unitTierMap, unitPremiumMap };
}

function defaultRoadsForNoise(project) {
  const ctx = project?.site?.context || {};
  let roads = (ctx.roads || []).filter((r) => ROAD_LEVEL[r.kind]);
  let assumed = false;
  if (!roads.length && project?.site?.plot?.length >= 3) {
    const { ring, roles } = edgeRoles(project.site);
    roads = ring
      .map((p0, i) => [p0, ring[(i + 1) % ring.length], roles[i]])
      .filter((x) => x[2] === 'front')
      .map(([p0, p1]) => {
        const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
        const nx = ((p1[1] - p0[1]) / L) * 8;
        const ny = (-(p1[0] - p0[0]) / L) * 8;
        const ux = ((p1[0] - p0[0]) / L) * 40;
        const uy = ((p1[1] - p0[1]) / L) * 40;
        return { kind: 'secondary', pts: [[p0[0] + nx - ux, p0[1] + ny - uy], [p1[0] + nx + ux, p1[1] + ny + uy]] };
      });
    assumed = true;
  }
  return { roads, assumed };
}

/**
 * Compute full per-home scorecard (views, landmark visibility + outline share, winter sun, CRTN noise, tiers)
 * for one design D using the shared BVH and unitReceptors from sim/analysis.js.
 */
export async function computeHomeScorecard(project, D, opts = {}) {
  const masses = (D?.masses || []).map((x) => x.m);
  const ctx = project?.site?.context || {};
  const T = project?.site?.terrain || null;
  const pl = D?.platform || 0;
  const ctxB = (ctx.buildings || []).map((b) => {
    if (!T) return b;
    const top = Math.max(...b.outer.map((p) => heightAt(T, p[0], p[1]) - pl)) + (b.h || 10);
    const base = Math.min(...b.outer.map((p) => heightAt(T, p[0], p[1]) - pl));
    return { ...b, base, ht: top - base };
  });

  const bvh = opts.bvh || buildBVH(masses, ctxB, opts.terrainMesh || null);
  const receptors = unitReceptors(D);
  const landmarks = (project?.site?.landmarks || []).map(normalizeLandmark);

  // Build quick lookup from (massId, floorIndex, unitId) -> metadata (building name, exact NIA, facade, shape)
  const metaMap = new Map();
  for (const [bIdx, x] of (D?.masses || []).entries()) {
    const bName = x.m.name || `Building ${bIdx + 1}`;
    for (let k = 0; k < x.m.floors; k++) {
      if (!['residential', 'hotel'].includes(floorUse(x.m, k))) continue;
      const L = floorLayout(x, k);
      for (const [uIdx, u] of (L.units || []).entries()) {
        const nia = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : (Number(u.area) || 0);
        metaMap.set(unitKey(x.m.id, k, u.id), {
          building: bName,
          unitCode: `B${bIdx + 1}-F${String(k + 1).padStart(2, '0')}-U${String(uIdx + 1).padStart(2, '0')}`,
          nia,
          facade: u.facade || null,
          shape: u.shape || [],
          baseElev: floorBase(x.m, k),
          storeyH: storeyHeight(x.m, k),
        });
      }
    }
  }

  // Run views (green/water/openness) on unit receptors only (samples: [] for speed)
  const viewRes = await views({
    bvh,
    samples: [],
    receptors,
    greens: ctx.greens || [],
    waters: ctx.waters || [],
    terrain: T,
    platform: pl,
    plot: D?.plot,
  });

  // Winter sun hours (Dec 21, using project latitude or 25°N)
  const latVal = project?.site?.origin?.lat ?? 25;
  const winterMonth = opts.winterMonth ?? 12;
  const winterDay = opts.winterDay ?? 21;
  const sunSamples = receptors.map((u) => ({ p: u.p, n: u.n }));
  const sunRes = await sunHours({
    bvh,
    samples: sunSamples,
    lat: latVal,
    month: winterMonth,
    day: winterDay,
    step: opts.sunStep ?? 0.5,
  });

  // Road traffic noise (UK CRTN) on unit receptors only
  const { roads, assumed: roadAssumed } = defaultRoadsForNoise(project);
  const noiseRes = await noise({
    bvh,
    samples: [],
    receptors,
    roads,
    greens: ctx.greens || [],
    limit: project?.rules?.noise_limit ?? 60,
    srcLevel: T ? (x, y) => (P.inRegion([x, y], D.plot) ? 0 : heightAt(T, x, y) - pl) : null,
  });

  const rawHomes = receptors.map((rec, i) => {
    const k = unitKey(rec.mass, rec.floor, rec.unit);
    const meta = metaMap.get(k) || {};
    const vRow = viewRes.units[i] || {};
    const nRow = noiseRes.units[i] || {};
    const lmOut = {};
    for (const lm of landmarks) {
      lmOut[lm.id] = evaluateLandmarkVisibility(bvh, rec, lm);
    }
    return {
      key: k,
      massId: rec.mass,
      building: meta.building || rec.mass,
      floorIndex: rec.floor,
      floor: rec.floor + 1, // 1-based storey number (Ground = 1)
      unitId: rec.unit,
      unit: meta.unitCode || String(rec.unit),
      type: rec.type,
      typeLabel: UNIT_LABEL[rec.type] || rec.type,
      area: r1(meta.nia ?? rec.area),
      green: r1(vRow.green ?? 0),
      water: r1(vRow.water ?? 0),
      open: r1(vRow.open ?? 0),
      landmarks: lmOut,
      sunHours: r1(sunRes.vals[i] ?? 0),
      noise: r1(nRow.level ?? 0),
      p: rec.p,
      n: rec.n,
      w: rec.w,
      facade: meta.facade,
      shape: meta.shape,
      baseElev: meta.baseElev,
      storeyH: meta.storeyH,
    };
  });

  const tiered = assignTiers(rawHomes, project?.valueTiers || []);
  return {
    label: VIEWS_VALUE_LABEL,
    winterDate: `${winterDay}/${winterMonth}`,
    roadAssumed,
    landmarks,
    tiers: tiered.tiers,
    homes: tiered.homes,
    tierCounts: tiered.tierCounts,
    premiumStatus: tiered.premiumStatus,
    unitTierMap: tiered.unitTierMap,
    unitPremiumMap: tiered.unitPremiumMap,
  };
}

/**
 * Filter and sort scorecard rows for UI display / export.
 */
export function filterAndSortScorecard(homes, filter = {}) {
  const {
    building = '',
    type = '',
    tierId = '',
    landmarkId = '',
    minFloor = null,
    maxFloor = null,
    sortBy = 'floor',
    sortDir = 'asc',
  } = filter;

  let list = (homes || []).filter((h) => {
    if (building && h.building !== building) return false;
    if (type && h.type !== type) return false;
    if (tierId && h.tierId !== tierId) return false;
    if (landmarkId && !(h.landmarks?.[landmarkId]?.visible)) return false;
    if (minFloor != null && minFloor !== '' && Number.isFinite(Number(minFloor)) && h.floor < Number(minFloor)) return false;
    if (maxFloor != null && maxFloor !== '' && Number.isFinite(Number(maxFloor)) && h.floor > Number(maxFloor)) return false;
    return true;
  });

  const dir = sortDir === 'desc' ? -1 : 1;
  const valOf = (h) => {
    if (sortBy.startsWith('landmark:')) {
      const id = sortBy.slice('landmark:'.length);
      return h.landmarks?.[id]?.share ?? -1;
    }
    if (sortBy === 'building' || sortBy === 'unit' || sortBy === 'typeLabel' || sortBy === 'tierName') {
      return String(h[sortBy] || '');
    }
    return Number(h[sortBy] ?? -Infinity);
  };

  list = [...list].sort((a, b) => {
    const va = valOf(a), vb = valOf(b);
    if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb) * dir;
    return ((va > vb ? 1 : va < vb ? -1 : 0)) * dir;
  });

  return list;
}

/**
 * Build a 3D Three.js overlay colouring each home's facade zone on the massing by its tier colour,
 * plus vertical markers for each configured landmark on the site.
 */
export function buildTierMassingOverlay(D, scorecard) {
  const group = new THREE.Group();
  const matCache = new Map();
  const getMat = (hex) => {
    if (!matCache.has(hex)) {
      matCache.set(hex, new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: 0.72,
        metalness: 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }));
    }
    return matCache.get(hex);
  };

  for (const h of scorecard?.homes || []) {
    const mat = getMat(h.tierColor || STANDARD_TIER_COLOR);
    const z0 = Number.isFinite(h.baseElev) ? h.baseElev + 0.06 : h.p[1] - 1.4;
    const depth = Number.isFinite(h.storeyH) ? Math.max(0.5, h.storeyH - 0.14) : 2.8;

    // Extrude each home's actual footprint polygon (offset slightly past exterior wall so tier colours read crisply with zero corner overhang)
    const expanded = h.shape?.length ? P.offset(h.shape, 0.42) : [];
    const drawShapes = expanded.length ? expanded : (h.shape || []);
    for (const s of drawShapes) {
      if (!s.outer || s.outer.length < 3) continue;
      const sh = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1])));
      for (const hole of s.holes || []) {
        if (hole.length >= 3) sh.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p[0], p[1]))));
      }
      const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = z0;
      group.add(mesh);
    }
  }

  // Landmark 3D site beacons
  for (const lm of scorecard?.landmarks || []) {
    const h = Math.max(4, lm.height || 30);
    const w = Math.max(2, lm.width || 20);
    const lmGeo = new THREE.BoxGeometry(w, h, Math.min(4, w * 0.2));
    const lmMat = new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.35, wireframe: false });
    const lmBox = new THREE.Mesh(lmGeo, lmMat);
    lmBox.position.set(lm.x, (lm.base || 0) + h / 2, -lm.y);
    const lmEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(lmGeo),
      new THREE.LineBasicMaterial({ color: 0x0369a1 })
    );
    lmEdge.position.copy(lmBox.position);
    group.add(lmBox, lmEdge);
  }

  return group;
}

/**
 * Build AoA sheets for scorecard Excel export (Home scorecard + Premium tiers summary).
 */
export function scorecardSheets(scorecard, project, { hideFinance = false } = {}) {
  const conf = isConfidential(project);
  const maskFin = (v) => (hideFinance ? 'Confidential (hidden)' : v);
  const lms = scorecard?.landmarks || [];

  const header = [
    'Building',
    'Floor',
    'Unit',
    'Type',
    'Area (m² NIA)',
    'Green view (%)',
    'Water view (%)',
    'Openness (%)',
    ...lms.flatMap((lm) => [`${lm.name} visible`, `${lm.name} outline (%)`]),
    `Winter sun ${scorecard?.winterDate || '21/12'} (h)`,
    'Noise LAeq (dB(A))',
    'Tier',
    'Premium (%)',
  ];

  const rows = [
    ['ArchiTwin Concept — Per-Home Views & Value Scorecard'],
    ['Project', project?.name || 'Project'],
    ['Note', `${VIEWS_VALUE_LABEL}. Views, sun hours and noise are early-design approximations; blank premiums are 0% ("premium not set").`],
  ];
  if (conf) {
    rows.push(['Confidential', 'CONFIDENTIAL PROJECT — premiums and financial figures follow confidential handling and are never sent to cloud AI.']);
  }
  rows.push([]);
  rows.push(header);

  for (const h of scorecard?.homes || []) {
    rows.push([
      h.building,
      h.floor,
      h.unit,
      h.typeLabel,
      h.area,
      h.green,
      h.water,
      h.open,
      ...lms.flatMap((lm) => {
        const r = h.landmarks?.[lm.id];
        return [r?.visible ? 'Yes' : 'No', r?.share ?? 0];
      }),
      h.sunHours,
      h.noise,
      h.tierName,
      maskFin(h.premiumPct == null ? 'premium not set' : h.premiumPct),
    ]);
  }

  const tierSheet = [
    ['ArchiTwin Concept — Premium Tier Summary'],
    ['Note', `${VIEWS_VALUE_LABEL}. Blank premium = 0% ("premium not set").`],
    [],
    ['Tier', 'Homes', 'Share (%)', 'Premium (%)'],
  ];
  const total = (scorecard?.homes || []).length || 1;
  for (const tc of scorecard?.tierCounts || []) {
    tierSheet.push([
      tc.name,
      tc.count,
      r1((100 * tc.count) / total),
      maskFin(tc.premiumPct == null ? 'premium not set' : tc.premiumPct),
    ]);
  }

  return { homesSheet: rows, tierSheet };
}

export function buildScorecardXLSX(scorecard, project, XLSX, opts = {}) {
  const { homesSheet, tierSheet } = scorecardSheets(scorecard, project, opts);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(homesSheet), 'Home scorecard');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tierSheet), 'Premium tiers');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

/**
 * Render the interactive Home Scorecard overlay HTML.
 */
export function renderScorecardHTML(scorecard, state = {}, { confidential = false, hideFinance = false } = {}) {
  const lms = scorecard?.landmarks || [];
  const rows = filterAndSortScorecard(scorecard?.homes || [], state);
  const buildings = [...new Set((scorecard?.homes || []).map((h) => h.building))];
  const sortArrow = (col) => (state.sortBy === col ? (state.sortDir === 'desc' ? ' ▼' : ' ▲') : '');

  return `<div style="display:flex;flex-direction:column;gap:12px;">
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;">
      <div>
        <div style="font-size:15px;font-weight:700;color:#0f172a;">Per-Home Views &amp; Value Scorecard <span style="font-size:11px;font-weight:600;color:#475569;background:#e2e8f0;padding:2px 8px;border-radius:999px;margin-left:6px;">${esc(VIEWS_VALUE_LABEL)}</span></div>
        <div style="font-size:11.5px;color:#475569;margin-top:2px;">${rows.length} of ${(scorecard?.homes || []).length} homes shown · winter sun ${esc(scorecard?.winterDate || '21/12')} · UK CRTN road noise${scorecard?.roadAssumed ? ' (front road assumed)' : ''}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        ${confidential ? `<label style="display:flex;align-items:center;gap:5px;font-size:12px;color:#991b1b;font-weight:600;"><input type="checkbox" id="scHideFin" ${hideFinance ? 'checked' : ''}> Hide premiums</label>` : ''}
        <button class="btn sm" id="scShowMassing">Colour 3D massing by tier</button>
        <button class="btn sm primary" id="scExportXlsx">Export Excel (.xlsx)</button>
      </div>
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      ${(scorecard?.tierCounts || []).map((tc) => `
        <div style="display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:5px 10px;font-size:12px;">
          <span style="width:10px;height:10px;border-radius:3px;background:${esc(tc.color)};display:inline-block;"></span>
          <b>${esc(tc.name)}</b>: ${tc.count} home${tc.count === 1 ? '' : 's'}
          <span style="color:#64748b;">(${esc(hideFinance ? 'Confidential (hidden)' : tc.premiumLabel)})</span>
        </div>`).join('')}
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;">
      <label class="field" style="min-width:120px;">Building<select id="scFilterBuilding"><option value="">All</option>${buildings.map((b) => `<option value="${esc(b)}" ${state.building === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
      <label class="field" style="min-width:100px;">Type<select id="scFilterType"><option value="">All</option>${UNIT_TYPES.map((t) => `<option value="${t.key}" ${state.type === t.key ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
      <label class="field" style="min-width:120px;">Tier<select id="scFilterTier"><option value="">All</option>${(scorecard?.tierCounts || []).map((tc) => `<option value="${esc(tc.id)}" ${state.tierId === tc.id ? 'selected' : ''}>${esc(tc.name)}</option>`).join('')}</select></label>
      ${lms.length ? `<label class="field" style="min-width:130px;">Sees landmark<select id="scFilterLm"><option value="">Any</option>${lms.map((lm) => `<option value="${esc(lm.id)}" ${state.landmarkId === lm.id ? 'selected' : ''}>${esc(lm.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field" style="width:76px;">Min floor<input type="number" id="scMinFloor" min="1" value="${esc(state.minFloor ?? '')}"></label>
      <label class="field" style="width:76px;">Max floor<input type="number" id="scMaxFloor" min="1" value="${esc(state.maxFloor ?? '')}"></label>
    </div>

    <div style="overflow:auto;max-height:56vh;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
      <table class="t" style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead style="position:sticky;top:0;background:#f1f5f9;z-index:2;">
          <tr>
            <th data-sc-sort="building" style="cursor:pointer;">Building${sortArrow('building')}</th>
            <th data-sc-sort="floor" class="n" style="cursor:pointer;">Floor${sortArrow('floor')}</th>
            <th data-sc-sort="unit" style="cursor:pointer;">Unit${sortArrow('unit')}</th>
            <th data-sc-sort="typeLabel" style="cursor:pointer;">Type${sortArrow('typeLabel')}</th>
            <th data-sc-sort="area" class="n" style="cursor:pointer;">Area (m²)${sortArrow('area')}</th>
            <th data-sc-sort="green" class="n" style="cursor:pointer;">Green %${sortArrow('green')}</th>
            <th data-sc-sort="water" class="n" style="cursor:pointer;">Water %${sortArrow('water')}</th>
            <th data-sc-sort="open" class="n" style="cursor:pointer;">Open %${sortArrow('open')}</th>
            ${lms.map((lm) => `<th data-sc-sort="landmark:${esc(lm.id)}" class="n" style="cursor:pointer;">${esc(lm.name)}${sortArrow(`landmark:${lm.id}`)}</th>`).join('')}
            <th data-sc-sort="sunHours" class="n" style="cursor:pointer;">Winter sun (h)${sortArrow('sunHours')}</th>
            <th data-sc-sort="noise" class="n" style="cursor:pointer;">Noise dB(A)${sortArrow('noise')}</th>
            <th data-sc-sort="tierName" style="cursor:pointer;">Tier${sortArrow('tierName')}</th>
            <th data-sc-sort="premiumPct" class="n" style="cursor:pointer;">Premium${sortArrow('premiumPct')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((h) => `<tr>
            <td>${esc(h.building)}</td>
            <td class="n">${h.floor}</td>
            <td>${esc(h.unit)}</td>
            <td>${esc(h.typeLabel)}</td>
            <td class="n">${h.area}</td>
            <td class="n">${h.green}%</td>
            <td class="n">${h.water}%</td>
            <td class="n">${h.open}%</td>
            ${lms.map((lm) => {
              const r = h.landmarks?.[lm.id];
              return `<td class="n">${r?.visible ? `<span style="color:#059669;font-weight:600;">Yes</span> (${r.share}%)` : '<span style="color:#94a3b8;">No</span>'}</td>`;
            }).join('')}
            <td class="n">${h.sunHours} h</td>
            <td class="n">${h.noise}</td>
            <td><span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:${esc(h.tierColor)};display:inline-block;"></i>${esc(h.tierName)}</span></td>
            <td class="n">${esc(hideFinance ? 'Confidential (hidden)' : h.premiumLabel)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>`;
}
