import assert from 'node:assert/strict';
import { SOURCES, WATER_CLASSES, LAWN_LPM2D, PLANTS, MIXES } from '../web/js/plants-uae.js';

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const FORMS = ['tree', 'palm', 'shrub', 'groundcover', 'grass'];
const ORIGINS = ['native', 'adapted'];
const WATER = ['very_low', 'low', 'medium', 'high'];
const SALT = ['low', 'medium', 'high'];
const SHADE = ['dense', 'filtered', 'light', 'none'];

// SOURCES
for (const [k, s] of Object.entries(SOURCES)) {
  ok(typeof s.title === 'string' && s.title.length > 0, `source ${k} title`);
  ok(typeof s.url === 'string' && s.url.startsWith('https://'), `source ${k} url https`);
}

// WATER_CLASSES
assert.deepEqual(Object.keys(WATER_CLASSES).sort(), [...WATER].sort()); n++;
for (const [k, c] of Object.entries(WATER_CLASSES)) {
  ok(typeof c.label === 'string' && c.label.length > 0, `${k} label`);
  for (const f of ['lpd_tree', 'lpm2d']) {
    ok(c[f] === null || (typeof c[f] === 'number' && c[f] > 0), `${k}.${f} null or > 0`);
  }
  ok(c.source === null || c.source in SOURCES, `${k}.source key`);
  ok(c.lpd_tree === null || c.source !== null, `${k} lpd_tree needs a source`);
  ok(c.lpm2d_source === null || c.lpm2d_source in SOURCES, `${k}.lpm2d_source key`);
  ok(c.lpm2d === null || c.lpm2d_source !== null, `${k} lpm2d needs a source`);
}
ok(LAWN_LPM2D.value === null || (typeof LAWN_LPM2D.value === 'number' && LAWN_LPM2D.value > 0), 'lawn value');
ok(LAWN_LPM2D.source === null || LAWN_LPM2D.source in SOURCES, 'lawn source key');
ok(LAWN_LPM2D.value === null || LAWN_LPM2D.source !== null, 'lawn value needs a source');

// PLANTS
const byId = new Map();
for (const p of PLANTS) {
  ok(/^[a-z0-9_]+$/.test(p.id), `id format ${p.id}`);
  ok(!byId.has(p.id), `unique id ${p.id}`);
  byId.set(p.id, p);
  ok(typeof p.common === 'string' && p.common, `${p.id} common`);
  ok(typeof p.arabic === 'string', `${p.id} arabic is a string`);
  ok(typeof p.botanical === 'string' && p.botanical, `${p.id} botanical`);
  ok(FORMS.includes(p.form), `${p.id} form`);
  ok(ORIGINS.includes(p.origin), `${p.id} origin`);
  ok(typeof p.canopy_m === 'number' && p.canopy_m >= 0.3 && p.canopy_m <= 25, `${p.id} canopy range`);
  ok(typeof p.height_m === 'number' && p.height_m >= 0.1 && p.height_m <= 30, `${p.id} height range`);
  ok(WATER.includes(p.water), `${p.id} water`);
  ok(SALT.includes(p.salt), `${p.id} salt`);
  ok(SHADE.includes(p.shade), `${p.id} shade`);
  ok(typeof p.evergreen === 'boolean', `${p.id} evergreen`);
  ok(Array.isArray(p.use) && p.use.length > 0 && p.use.every((u) => typeof u === 'string' && u), `${p.id} use`);
  ok(typeof p.note === 'string' && p.note.length > 0, `${p.id} note`);
  ok(Array.isArray(p.sources) && p.sources.length > 0 && p.sources.every((s) => s in SOURCES), `${p.id} sources exist`);
}
ok(PLANTS.length >= 24 && PLANTS.length <= 30, `palette size ${PLANTS.length}`);
const natives = PLANTS.filter((p) => p.origin === 'native').length;
ok(natives / PLANTS.length >= 0.7, `native share ${natives}/${PLANTS.length}`);
ok(PLANTS.filter((p) => p.use.includes('coastal')).length >= 2, 'at least 2 coastal species');
for (const f of FORMS) ok(PLANTS.some((p) => p.form === f), `has form ${f}`);

// MIXES
assert.deepEqual(Object.keys(MIXES).sort(), ['desert_garden', 'oasis_court', 'wadi_park']); n++;
const formOk = { trees: ['tree', 'palm'], shrubs: ['shrub'], ground: ['groundcover', 'grass'] };
for (const [mk, mix] of Object.entries(MIXES)) {
  ok(typeof mix.label === 'string' && mix.label, `${mk} label`);
  for (const [list, forms] of Object.entries(formOk)) {
    const rows = mix[list];
    ok(Array.isArray(rows), `${mk}.${list} array`);
    ok(rows.length >= (list === 'ground' ? 1 : 2), `${mk}.${list} min entries`);
    let sum = 0;
    const seen = new Set();
    for (const [id, share] of rows) {
      ok(byId.has(id), `${mk}.${list} id ${id} exists`);
      ok(forms.includes(byId.get(id).form), `${mk}.${list} ${id} has right form`);
      ok(typeof share === 'number' && share > 0 && share <= 1, `${mk}.${list} ${id} share`);
      ok(!seen.has(id), `${mk}.${list} ${id} not repeated`);
      seen.add(id);
      sum += share;
    }
    ok(Math.abs(sum - 1) <= 0.001, `${mk}.${list} shares sum to 1 (got ${sum})`);
  }
}

console.log(`plants-uae: ${n} checks passed`);
