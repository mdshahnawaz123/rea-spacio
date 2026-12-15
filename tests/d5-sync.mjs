import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject, uid } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { D5_GLB_MAGIC, D5_GLB_VERSION, buildD5Glb, writeGlbToHandle } = await import('../web/js/d5-sync.js');

const p = newProject('T-055 D5 Sync Test');
p.site.context = {
  buildings: [{ outer: [[70, 10], [90, 10], [90, 30], [70, 30]], h: 18 }],
  roads: [],
};
const mass = {
  id: uid(),
  name: 'Tower 1',
  use: 'residential',
  floors: 6,
  ftf: 3.4,
  base: 0,
  details: { ...DETAIL_DEFAULTS, windows: true },
  shapes: [{ outer: [[10, 10], [35, 10], [35, 30], [10, 30]], holes: [] }],
};
const D = computeDesign(p, { masses: [mass] });

// 1. Build GLB and validate binary glTF 2.0 container structure
const { glb, stats } = buildD5Glb(p, D, { includeSite: true, includeContext: true });
assert.ok(glb instanceof Uint8Array && glb.byteLength > 500, 'GLB binary generated');
assert.equal(glb.byteLength % 4, 0, 'GLB byteLength is 4-byte aligned');

const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
assert.equal(dv.getUint32(0, true), D5_GLB_MAGIC, 'GLB magic == glTF');
assert.equal(dv.getUint32(4, true), D5_GLB_VERSION, 'GLB version == 2');
assert.equal(dv.getUint32(8, true), glb.byteLength, 'GLB header length matches buffer length');

const jsonLen = dv.getUint32(12, true);
assert.equal(dv.getUint32(16, true), 0x4e4f534a, 'Chunk 0 is JSON');
const gltf = JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + jsonLen)));

assert.equal(gltf.asset.version, '2.0');
assert.ok(gltf.meshes.length >= 4, `expected separated material meshes, got ${gltf.meshes.length}`);
assert.ok(stats.slots.includes('Facade_Glass'), 'includes Facade_Glass material slot');
assert.ok(stats.slots.includes('Floor_Slabs'), 'includes Floor_Slabs material slot');
assert.ok(stats.slots.includes('Site_Plot_Ground'), 'includes Site_Plot_Ground material slot');
assert.ok(stats.slots.includes('Context_Buildings'), 'includes Context_Buildings material slot');

const glassMat = gltf.materials.find((m) => m.name === 'Facade_Glass');
assert.equal(glassMat.alphaMode, 'BLEND', 'Facade_Glass uses BLEND alphaMode for D5 transparency');

// Verify BIN chunk header
const binStart = 20 + jsonLen;
const binLen = dv.getUint32(binStart, true);
assert.equal(dv.getUint32(binStart + 4, true), 0x004e4942, 'Chunk 1 is BIN');
assert.equal(binLen, gltf.buffers[0].byteLength, 'BIN chunk length matches glTF buffer length');
assert.equal(binStart + 8 + binLen, glb.byteLength, 'Exact GLB file byte length');

// Verify accessors have valid finite min/max for POSITION
for (const acc of gltf.accessors) {
  if (acc.min) {
    assert.ok(acc.min.every(Number.isFinite) && acc.max.every(Number.isFinite), 'Accessor bounds are finite');
  }
}

// 2. Verify writeGlbToHandle helper
let written = null;
const fakeHandle = {
  name: 'test_D5.glb',
  createWritable: async () => ({
    write: async (data) => { written = data; },
    close: async () => {},
  }),
};
await writeGlbToHandle(fakeHandle, glb);
assert.equal(written.byteLength, glb.byteLength, 'writeGlbToHandle wrote exact GLB bytes');

console.log('d5-sync tests: PASS', { slots: stats.slots, triangles: stats.triangles, bytes: stats.bytes });
