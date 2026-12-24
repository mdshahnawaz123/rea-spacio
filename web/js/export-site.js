// The car parking and streets of a design as model geometry, shared by the IFC, DXF, OBJ and dotBIM exports.
// Nothing is added that the layout or landscape zones do not hold.
import * as P from './poly.js';
import { streetLine, streetMarks, streetWidth, streetLength } from './streets.js';

export const BASEMENT = Object.freeze({ slab: 0.3, wall: 0.3, bayClear: 2.2, mark: 0.02 });
export const STREET_SURFACE_THICKNESS = 0.05;
export const STREET_DXF_LAYERS = Object.freeze({
  walk: { layer: 'STREET-WALK', color: 253 },
  plant: { layer: 'STREET-PLANT', color: 3 },
  parking: { layer: 'STREET-PARKING', color: 9 },
  bike: { layer: 'STREET-BIKE', color: 14 },
  shared: { layer: 'STREET-SHARED', color: 41 },
  lane: { layer: 'STREET-LANE', color: 8 },
});

// Wall strips inside a ring, one per edge, mitred at the corners.
function wallStrips(ring, t) {
  const n = ring.length, lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return { d, p: [a[0] - d[1] * t, a[1] + d[0] * t], length: l };       // ring is wound with the solid on its left
  });
  const corner = (i) => {
    const u = lines[(i + n - 1) % n], v = lines[i], den = u.d[0] * v.d[1] - u.d[1] * v.d[0];
    if (Math.abs(den) < 0.2) return v.p;
    const k = ((v.p[0] - u.p[0]) * v.d[1] - (v.p[1] - u.p[1]) * v.d[0]) / den;
    return [u.p[0] + u.d[0] * k, u.p[1] + u.d[1] * k];
  };
  const inner = ring.map((_, i) => corner(i));
  return ring.map((a, i) => ({ outline: P.ccw([a, ring[(i + 1) % n], inner[(i + 1) % n], inner[i]]), length: lines[i].length }))
    .filter((w) => w.length > 0.05 && P.isSimple(w.outline));
}

export function parkingModel(project, D) {
  const pk = D.parking, layout = pk.layout || {}, height = project.parking?.basement_h || 3.4;
  const bays = (layout.bays || []).filter((b) => b?.outer?.length >= 3);
  const count = Number.isFinite(pk.basements) ? pk.basements : 0;
  const region = count && bays.length ? layout.region || [] : [];
  const walls = region.flatMap((s) => [P.ccw(s.outer), ...(s.holes || []).map((h) => P.cw(h))].flatMap((r) => wallStrips(r, BASEMENT.wall)));
  const levels = region.length ? Array.from({ length: count }, (_, i) => ({ number: i + 1, name: `Basement ${i + 1}`, elevation: -(i + 1) * height })) : [];
  const surface = pk.surfaceStatus === 'layout' ? (pk.surface?.bays || []).filter((b) => b?.outer?.length >= 3) : [];
  return { height, region, walls, bays: levels.length ? bays : [], levels, surface };
}

/**
 * Streets of a design for IFC & DXF export, built strictly from D.landscape.zones
 * (already clipped to the open plot, buildings and crossings) and D.landscape.treeList.
 */
export function streetsModel(project, D) {
  const zones = (D?.landscape?.zones || []).filter((z) => z?.street && z.region?.length && z.area > 1e-4);
  const treeList = (D?.landscape?.treeList || []).filter((t) => t?.street && Number.isFinite(t.x) && Number.isFinite(t.y));
  if (!zones.length && !treeList.length) {
    return { empty: true, strips: [], trees: [], centres: [], markings: [] };
  }

  // Resolve street definitions by id across project alternatives
  const streetById = new Map();
  const streetOrder = [];
  for (const alt of project?.alternatives || []) {
    for (const s of alt?.streets || []) {
      if (s?.id && !streetById.has(s.id)) {
        streetById.set(s.id, s);
      }
    }
  }
  const seenIds = new Set();
  for (const z of zones) {
    if (!seenIds.has(z.street)) {
      seenIds.add(z.street);
      streetOrder.push(z.street);
    }
  }
  for (const t of treeList) {
    if (!seenIds.has(t.street)) {
      seenIds.add(t.street);
      streetOrder.push(t.street);
    }
  }

  const labelFor = (sid) => {
    const s = streetById.get(sid);
    if (s?.name && String(s.name).trim()) return String(s.name).trim();
    const idx = streetOrder.indexOf(sid);
    return `Street ${idx >= 0 ? idx + 1 : 1}`;
  };

  const strips = zones.map((z, idx) => {
    const s = streetById.get(z.street);
    const parts = String(z.id || '').split(':');
    const bandIdx = parts.length >= 2 ? Number(parts[1]) : -1;
    const band = s?.bands?.[bandIdx];
    const stripKind = z.band || band?.kind || 'lane';
    const width = Number.isFinite(band?.w) ? band.w : (s ? streetWidth(s) : 0);
    const length = s ? streetLength(s) : 0;
    return {
      id: z.id || `strip_${idx + 1}`,
      streetId: z.street,
      streetName: labelFor(z.street),
      streetType: s?.type || '',
      stripKind,
      width: Math.round(width * 100) / 100,
      length: Math.round(length * 100) / 100,
      area: z.area,
      region: z.region,
      dxfLayer: STREET_DXF_LAYERS[stripKind] || { layer: 'STREET-LANE', color: 8 },
    };
  });

  const trees = treeList.map((t, idx) => ({
    id: t.id || `tree_${idx + 1}`,
    streetId: t.street,
    streetName: labelFor(t.street),
    x: t.x,
    y: t.y,
    species: t.species || 'ghaf',
    crownWidth: Number.isFinite(t.canopy) && t.canopy > 0 ? t.canopy : 6,
  }));

  const centres = [];
  const markings = [];
  for (const sid of streetOrder) {
    const s = streetById.get(sid);
    if (!s) continue;
    const line = streetLine(s);
    if (line.length >= 2) {
      centres.push({ streetId: sid, streetName: labelFor(sid), points: line.map((q) => q.p) });
    }
    const mineRegion = zones.filter((z) => z.street === sid).flatMap((z) => z.region);
    if (mineRegion.length) {
      const mk = streetMarks(s, (m) => P.inRegion([m.x, m.y], mineRegion));
      for (const d of mk.dashes) {
        const dx = Math.cos(d.angle) * (d.l / 2), dy = Math.sin(d.angle) * (d.l / 2);
        markings.push([[d.x - dx, d.y - dy], [d.x + dx, d.y + dy]]);
      }
      for (const t of mk.ticks) {
        // Parking bay ticks run perpendicular to the street heading
        const nx = Math.sin(t.angle) * (t.l / 2), ny = -Math.cos(t.angle) * (t.l / 2);
        markings.push([[t.x - nx, t.y - ny], [t.x + nx, t.y + ny]]);
      }
    }
  }

  return { empty: false, strips, trees, centres, markings };
}
