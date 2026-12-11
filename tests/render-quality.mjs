/**
 * Photo render quality: camera framing on the buildings, sunny three-quarter view, picture-only
 * street trees, render palette for ground / roads / plot, and clean-up strength by sample count.
 */
import assert from 'node:assert/strict';
import * as THREE from '../web/vendor/three.module.js';
import {
  RENDER_MATERIALS, classifyRenderMaterial, extractSpacioRenderScene,
  fitDistance, frameRenderCamera, streetTreePositions, streetTreeMeshes,
} from '../web/js/render-materials.js';
import { denoiseStrength } from '../web/js/render-denoise.js';

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

// project a point with a camera placed at `position` looking at `target`; returns NDC
function ndc(position, target, fov, aspect, p) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 100000);
  cam.position.copy(position); cam.lookAt(target); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  return p.clone().project(cam);
}
const corners = (box) => {
  const out = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.push(new THREE.Vector3(x, y, z));
  return out;
};

// 1. Framing: a small building far away in the viewport ends up filling the frame (within the margin)
const box = new THREE.Box3(new THREE.Vector3(14, 0, -34), new THREE.Vector3(86, 16, -14));
const farCam = new THREE.Vector3(400, 300, 300);
const lookDir = new THREE.Vector3(50, 8, -24).sub(farCam).normalize();
for (const aspect of [16 / 9, 1, 0.6]) {
  const f = frameRenderCamera({ mode: 'framed', box, camPosition: farCam, camDirection: lookDir, fovDeg: 38, aspect });
  const pts = corners(box).map((c) => ndc(f.position, f.target, 38, aspect, c));
  const maxX = Math.max(...pts.map((p) => Math.abs(p.x))), maxY = Math.max(...pts.map((p) => Math.abs(p.y)));
  assert.ok(maxX <= 0.861 && maxY <= 0.861, `all corners inside the frame (aspect ${aspect}): ${maxX.toFixed(3)}, ${maxY.toFixed(3)}`);
  assert.ok(Math.max(maxX, maxY) >= 0.85, `buildings fill the frame (aspect ${aspect}): ${Math.max(maxX, maxY).toFixed(3)}`);
  // same viewing direction as the viewport (framed keeps the user's angle)
  const dir = f.position.clone().sub(f.target).normalize();
  assert.ok(dir.dot(lookDir.clone().negate()) > 0.999, 'framed view keeps the viewport angle');
}

// 2. fitDistance is exact: at the returned distance the tightest corner sits on the margin
{
  const target = box.getCenter(new THREE.Vector3());
  const dir = new THREE.Vector3(1, 0.5, 1).normalize();
  const d = fitDistance(box, target, dir, 40, 1.5, 0.9);
  const pts = corners(box).map((c) => ndc(target.clone().add(dir.clone().multiplyScalar(d)), target, 40, 1.5, c));
  assert.ok(near(Math.max(...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))), 0.9, 1e-3));
}

// 3. A camera below the horizon is lifted to a readable angle
{
  const low = frameRenderCamera({ mode: 'framed', box, camPosition: new THREE.Vector3(200, 2, -24), camDirection: new THREE.Vector3(-1, 0, 0), fovDeg: 38, aspect: 1.6 });
  const dir = low.position.clone().sub(low.target).normalize();
  assert.ok(dir.y >= Math.sin((8 * Math.PI) / 180) - 1e-9, 'not below 8° above the horizon');
}

// 4. Sunny three-quarter view: camera on the sun's side, 40° off its bearing, 15° up
{
  const sun = new THREE.Vector3(0.6, 0.5, 0.2).normalize();
  const f = frameRenderCamera({ mode: 'auto', box, camPosition: farCam, camDirection: lookDir, fovDeg: 38, aspect: 16 / 9, sunDir: sun });
  const dir = f.position.clone().sub(f.target).normalize();
  const sunFlat = new THREE.Vector2(sun.x, sun.z).normalize(), camFlat = new THREE.Vector2(dir.x, dir.z).normalize();
  const angle = Math.acos(Math.max(-1, Math.min(1, sunFlat.dot(camFlat)))) * 180 / Math.PI;
  assert.ok(near(angle, 40, 0.01), `40° from the sun bearing (got ${angle})`);
  assert.ok(near(Math.asin(dir.y) * 180 / Math.PI, 15, 0.01));
  // lit facades face the camera: sun and camera on the same side
  assert.ok(sunFlat.dot(camFlat) > 0.7);
}

// 5. 'view' mode is exactly the viewport camera
{
  const f = frameRenderCamera({ mode: 'view', box, camPosition: farCam, camDirection: lookDir });
  assert.ok(f.position.equals(farCam));
}

// 6. Street trees: a row just outside the plot, never on buildings, roads or next to existing trees
{
  const plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
  const inside = ([x, y]) => x > 0 && x < 100 && y > 0 && y < 80;
  const trees = streetTreePositions({ plot });
  assert.ok(trees.length >= 30 && trees.length <= 45, `about one tree every 9 m (${trees.length})`);
  for (const t of trees) {
    assert.ok(!inside(t), 'outside the plot');
    const d = Math.min(-t[1], t[0] - 100, t[1] - 80, -t[0]);
    assert.ok(near(Math.max(-t[1], t[0] - 100, t[1] - 80, -t[0]), 3.5, 1e-6) || d <= 3.5 + 1e-6, 'about 3.5 m from the edge');
  }
  // same answer for a clockwise plot
  assert.equal(streetTreePositions({ plot: [...plot].reverse() }).length, trees.length);
  // a context building along the south edge and a road along the east edge remove those spots
  const blockers = [[[-20, -10], [120, -10], [120, -1], [-20, -1]]];
  const roads = [{ pts: [[103.5, -50], [103.5, 150]], width: 7 }];
  const fewer = streetTreePositions({ plot, blockers, roads, existing: [[50, 83.5]] });
  assert.ok(fewer.every(([, y]) => y > -1), 'no trees inside the context building');
  assert.ok(fewer.every(([x]) => x < 100), 'no trees on the road');
  assert.ok(fewer.every(([x, y]) => Math.hypot(x - 50, y - 83.5) >= 9 * 0.6), 'spaced from existing trees');
  assert.ok(fewer.length < trees.length);
  assert.deepEqual(streetTreePositions({ plot: [[0, 0], [1, 0]] }), []);
}

// 7. Tree meshes are added to the render scene only on request, and count toward the triangle cap
{
  const mk = streetTreeMeshes([[0, 0], [10, 0]]);
  assert.equal(mk.meshes.length, 4);
  assert.ok(mk.triangleCount > 0);
  mk.dispose();
  const gMass = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(10, 20, 10), new THREE.MeshStandardMaterial({ color: 0xe8b86b }));
  gMass.add(b);
  const plain = extractSpacioRenderScene({ scene3d: { gMass }, masses: [] });
  const withTrees = extractSpacioRenderScene({ scene3d: { gMass }, masses: [], streetTrees: [[0, 0], [10, 0]] });
  assert.equal(withTrees.meshCount, plain.meshCount + 4);
  assert.ok(withTrees.triangleCount > plain.triangleCount);
  plain.dispose(); withTrees.dispose();
  assert.throws(() => extractSpacioRenderScene({ scene3d: { gMass }, masses: [], streetTrees: [[0, 0], [10, 0]], maxTriangles: 40 }), /Too much is visible/);
}

// 8. Render palette: roads are asphalt; ground and plot use render colours, not the pale viewport ones
{
  assert.equal(classifyRenderMaterial({ userData: {}, material: { color: new THREE.Color(0xc9cdd3) } }, new Map(), 'context'), 'road');
  assert.equal(classifyRenderMaterial({ userData: {}, material: { color: new THREE.Color(0xf4f6f2) } }, new Map(), 'context'), 'paving');
  assert.equal(RENDER_MATERIALS.terrain.preserveColor, false);
  assert.equal(RENDER_MATERIALS.paving.preserveColor, false);
  const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  assert.ok(lum(RENDER_MATERIALS.terrain.fallbackColor) < lum(0xe9ecef) - 0.15, 'ground darker than the viewport white so buildings stand out');
  assert.ok(lum(RENDER_MATERIALS.road.fallbackColor) < lum(RENDER_MATERIALS.terrain.fallbackColor));
}

// 9. Clean-up strength: more grain at fewer samples → wider tolerance and more passes
{
  const a = denoiseStrength(16), b = denoiseStrength(64), c = denoiseStrength(1024);
  assert.ok(a.sigmaL >= b.sigmaL && b.sigmaL > c.sigmaL);
  assert.ok(a.iterations >= b.iterations && b.iterations > c.iterations);
  assert.equal(b.iterations, 5);
}

console.log('render-quality.mjs: ALL PASSED');
