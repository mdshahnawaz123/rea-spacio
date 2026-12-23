// The design as separate prisms, for the mesh exports (DXF, OBJ, dotBIM): floor slabs, every home, cores,
// corridors, stairs, lift shafts and the parking. Each prism is plan outlines raised from z0 to z1 (metres).
import * as P from './poly.js';
import { unitLabel } from './layout.js';
import { floorBase, storeyHeight, detailsOf, floorLayout, floorUse } from './parametric.js';
import { parkingModel, BASEMENT } from './export-site.js';
import { coreItems, stairSolids, itemFootprint, itemKey } from './export-cores.js';

const r2 = (v) => Math.round(v * 100) / 100;

export function modelParts(project, D) {
  const parts = [], parking = parkingModel(project, D);
  const add = (kind, name, region, z0, z1, info = {}) => { if (region?.length && z1 - z0 > 0.001) parts.push({ kind, name, region, z0, z1, info }); };
  // a stair is one object made of many steps
  const addStair = (name, made, info) => {
    const solids = made?.solids.map((o) => ({ region: o.region, z0: o.z, z1: o.z + o.height }));
    if (solids?.length) parts.push({ kind: 'Stair', name, solids, z0: Math.min(...solids.map((o) => o.z0)), info });
  };
  for (const [i, x] of D.masses.entries()) {
    const m = x.m, tag = `B${i + 1}`, slab = m.details ? detailsOf(m).slab : 0.3, cores = coreItems(x);
    const lifts = new Map();
    for (let k = 0; k < m.floors; k++) {
      const L = floorLayout(x, k), base = floorBase(m, k), top = base + storeyHeight(m, k), z = base + slab, level = `Level ${k}`;
      add('Floor slab', `${tag}-L${k}-slab`, m.shapes, base, z, { Level: level });
      if (floorUse(m, k) === 'residential') for (const [u, unit] of L.units.entries()) {
        const id = `${tag}-L${String(k).padStart(2, '0')}-U${String(u + 1).padStart(3, '0')}`;
        add('Home', id, unit.shape, z, top, { Level: level, Number: id, HomeType: unitLabel(unit.type), Area: String(r2(unit.areas ? unit.areas.internal : unit.area)) });
      }
      add('Core', `${tag}-L${k}-core`, L.cores, z, top, { Level: level });
      add('Corridor', `${tag}-L${k}-corridor`, L.corridor, z, top, { Level: level });
      if (k < m.floors - 1) for (const [s, item] of cores[k].stairs.entries()) {
        addStair(`${tag}-L${k}-stair${s + 1}`, stairSolids(item, z, storeyHeight(m, k)), { Level: level });
      }
      for (const item of cores[k].lifts) { const key = itemKey(item), row = lifts.get(key) || { item, from: k, to: k }; row.to = k; lifts.set(key, row); }
    }
    for (const [n, row] of [...lifts.values()].entries()) {
      const down = row.from === 0 && m.base < 0.1 && parking.levels.length;
      add('Lift shaft', `${tag}-lift${n + 1}`, [itemFootprint(row.item)], down ? -parking.levels.length * parking.height + BASEMENT.slab : floorBase(m, row.from) + slab, floorBase(m, row.to + 1), { Level: 'All served levels' });
    }
    if (m.base < 0.1) for (const level of parking.levels) for (const [s, item] of cores[0].stairs.entries()) {
      addStair(`${tag}-B${level.number}-stair${s + 1}`, stairSolids(item, level.elevation + BASEMENT.slab, parking.height), { Level: level.name });
    }
  }
  for (const level of parking.levels) {
    const z = level.elevation + BASEMENT.slab;
    add('Basement slab', `B${level.number}-slab`, parking.region, level.elevation, z, { Level: level.name });
    for (const [w, wall] of parking.walls.entries()) add('Basement wall', `B${level.number}-wall${w + 1}`, [{ outer: wall.outline, holes: [] }], z, level.elevation + parking.height, { Level: level.name });
    for (const [b, bay] of parking.bays.entries()) add('Parking bay', `B${level.number}-bay${String(b + 1).padStart(3, '0')}`, [bay], z, z + BASEMENT.mark, { Level: level.name });
  }
  for (const [b, bay] of parking.surface.entries()) add('Parking bay', `surface-bay${b + 1}`, [bay], 0, BASEMENT.mark, { Level: 'Ground' });
  return parts;
}

/** Triangles of a part, standing on z = 0, as a flat [x,y,z,...] list. `cache` reuses the same outlines and heights. */
export function prismTriangles(THREE, part, cache) {
  const solids = (part.solids || [part]).map((o) => ({ region: o.region, from: o.z0 - part.z0, height: o.z1 - o.z0 }));
  const key = JSON.stringify(solids.map((o) => [o.from, o.height, o.region.map((s) => [s.outer, s.holes || []])]), (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
  let hit = cache.get(key);
  if (!hit) {
    const pos = [];
    for (const { region, from, height } of solids) for (const s of region) {
      const shape = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(...p)));
      for (const h of s.holes || []) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
      const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      g.translate(0, 0, from);
      for (const v of g.attributes.position.array) pos.push(Math.round(v * 1000) / 1000);
      g.dispose();
    }
    cache.set(key, hit = { key, pos });
  }
  return hit;
}
