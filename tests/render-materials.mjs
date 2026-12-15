/**
 * T-025 unit test: REA Spacio render material table, use/role mapping, InstancedMesh expansion,
 * and 3,000,000-triangle cap refusal message.
 */
import assert from 'node:assert/strict';
import * as THREE from '../web/vendor/three.module.js';
import {
  RENDER_MATERIALS,
  MAX_RENDER_TRIANGLES,
  TOO_MANY_TRIANGLES_MSG,
  TooManyTrianglesError,
  classifyRenderMaterial,
  countMeshTriangles,
  extractSpacioRenderScene,
} from '../web/js/render-materials.js';

// 1. Material table covers all required REA Spacio roles & uses
for (const key of ['residential', 'retail', 'podium', 'glazing', 'landscape', 'paving', 'terrain', 'office', 'hotel', 'parking', 'context']) {
  const spec = RENDER_MATERIALS[key];
  assert.ok(spec, `Missing material preset: ${key}`);
  assert.equal(spec.key, key);
  assert.equal(typeof spec.roughness, 'number');
  assert.equal(typeof spec.metalness, 'number');
}
assert.ok(RENDER_MATERIALS.glazing.transmission > 0.5, 'Glazing should be transmissive');
assert.equal(MAX_RENDER_TRIANGLES, 3_000_000);

// 2. Classification by building use, podium, glazing, landscape, paving, terrain
const masses = [
  { id: 'm-res', name: 'Tower A', use: 'residential', floors: 12, base: 10 },
  { id: 'm-ret', name: 'Retail Arcade', use: 'retail', floors: 2, base: 0 },
  { id: 'm-pod', name: 'Main Podium', use: 'parking', floors: 3, base: 0 },
  { id: 'm-off', name: 'Office Wing', use: 'office', floors: 8, base: 0 },
];
const massById = new Map(masses.map((m) => [m.id, m]));

assert.equal(classifyRenderMaterial({ userData: { mass: 'm-res' }, material: { color: new THREE.Color(0xe8b86b) } }, massById, 'mass'), 'residential');
assert.equal(classifyRenderMaterial({ userData: { mass: 'm-ret' }, material: { color: new THREE.Color(0xd9779b) } }, massById, 'mass'), 'retail');
assert.equal(classifyRenderMaterial({ userData: { mass: 'm-pod' }, material: { color: new THREE.Color(0x9aa3b2) } }, massById, 'mass'), 'podium');
assert.equal(classifyRenderMaterial({ userData: { mass: 'm-off' }, material: { color: new THREE.Color(0x6ba8e8) } }, massById, 'mass'), 'office');
assert.equal(classifyRenderMaterial({ userData: { mass: 'm-res' }, material: { transparent: true, opacity: 0.45 } }, massById, 'mass'), 'glazing');
assert.equal(classifyRenderMaterial({ userData: { landscape: 'z1' }, material: {} }, massById, 'landscape'), 'landscape');
assert.equal(classifyRenderMaterial({ userData: { landscape: 'z2', landscapeKind: 'plaza_paving' }, material: {} }, massById, 'landscape'), 'paving');
assert.equal(classifyRenderMaterial({ userData: { plot: true }, material: {} }, massById, 'context'), 'paving');
assert.equal(classifyRenderMaterial({ userData: { terrain: true }, material: {} }, massById, 'context'), 'terrain');

// 3. Scene extraction counts triangles accurately (including InstancedMesh) and ignores Lines
const gMass = new THREE.Group();
const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 20, 10), new THREE.MeshStandardMaterial({ color: 0xe8b86b }));
boxMesh.userData.mass = 'm-res';
gMass.add(boxMesh); // 12 triangles
gMass.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)])));

const gLand = new THREE.Group();
const trees = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x4f8f46 }), 4);
const m4 = new THREE.Matrix4();
for (let i = 0; i < 4; i++) {
  m4.makeTranslation(i * 3, 2, 0);
  trees.setMatrixAt(i, m4);
}
gLand.add(trees); // 4 * 12 = 48 triangles

const gContext = new THREE.Group();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshLambertMaterial({ color: 0xe9ecef }));
ground.userData.ground = true;
gContext.add(ground); // 2 triangles

assert.equal(countMeshTriangles(boxMesh), 12);
assert.equal(countMeshTriangles(trees), 48);

const extracted = extractSpacioRenderScene({ scene3d: { gMass, gLand, gContext }, masses });
assert.equal(extracted.triangleCount, 12 + 48 + 2);
assert.equal(extracted.meshCount, 1 + 4 + 1);
extracted.dispose();

// 4. Triangle cap refuses with the exact T-016 refusal message
assert.throws(
  () => extractSpacioRenderScene({ scene3d: { gMass, gLand, gContext }, masses, maxTriangles: 50 }),
  (err) => err instanceof TooManyTrianglesError && err.message === TOO_MANY_TRIANGLES_MSG && err.message === 'Too much is visible to render. Hide models or zoom in.'
);

console.log('render-materials.mjs: ALL PASSED');
