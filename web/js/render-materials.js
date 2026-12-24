/**
 * T-025: Pure PBR material mapping, REA Spacio scene extraction, and 3,000,000-triangle cap guard.
 *
 * Kept completely free of three-gpu-pathtracer imports so it can be unit-tested in Node (.mjs)
 * and never pulls the path-tracer into the initial app load.
 */
import * as THREE from '../vendor/three.module.js';
import { mergedInstances } from './scene-kit.js';

export const MAX_RENDER_TRIANGLES = 3_000_000;
export const TOO_MANY_TRIANGLES_MSG = 'Too much is visible to render. Hide models or zoom in.';

export class TooManyTrianglesError extends Error {
  constructor(triangleCount, maxTriangles = MAX_RENDER_TRIANGLES) {
    super(TOO_MANY_TRIANGLES_MSG);
    this.name = 'TooManyTrianglesError';
    this.triangleCount = triangleCount;
    this.maxTriangles = maxTriangles;
  }
}

/**
 * Tested PBR material preset table mapped by REA Spacio building use and site role.
 */
export const RENDER_MATERIALS = Object.freeze({
  residential: Object.freeze({
    key: 'residential',
    label: 'Residential (Warm Stucco / Limestone)',
    roughness: 0.78,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xe6d8c3,
    preserveColor: true,
  }),
  retail: Object.freeze({
    key: 'retail',
    label: 'Retail (Architectural Stone)',
    roughness: 0.72,
    metalness: 0.04,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xd8b8b0,
    preserveColor: true,
  }),
  podium: Object.freeze({
    key: 'podium',
    label: 'Podium (Honed Concrete)',
    roughness: 0.84,
    metalness: 0.02,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xc2c6cc,
    preserveColor: true,
  }),
  office: Object.freeze({
    key: 'office',
    label: 'Office (Architectural Metal / Cladding)',
    roughness: 0.34,
    metalness: 0.62,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0x9eb8d0,
    preserveColor: true,
  }),
  hotel: Object.freeze({
    key: 'hotel',
    label: 'Hotel (Travertine)',
    roughness: 0.74,
    metalness: 0.02,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xd9cfc1,
    preserveColor: true,
  }),
  parking: Object.freeze({
    key: 'parking',
    label: 'Parking (Precast Concrete)',
    roughness: 0.88,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xaab0b8,
    preserveColor: true,
  }),
  glazing: Object.freeze({
    key: 'glazing',
    label: 'Glazing (Architectural Glass)',
    roughness: 0.06,
    metalness: 0.0,
    transmission: 0.84,
    ior: 1.52,
    thickness: 0.14,
    fallbackColor: 0xbdd7eb,
    preserveColor: false,
  }),
  landscape: Object.freeze({
    key: 'landscape',
    label: 'Landscape (Greenery & Trees)',
    roughness: 0.92,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0x6f9658,
    preserveColor: true,
  }),
  paving: Object.freeze({
    key: 'paving',
    label: 'Paving & Plot Surface',
    roughness: 0.88,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xd3ccbf,
    preserveColor: false,
  }),
  terrain: Object.freeze({
    key: 'terrain',
    label: 'Terrain & Ground',
    roughness: 0.94,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xbdb3a0,
    preserveColor: false,
  }),
  road: Object.freeze({
    key: 'road',
    label: 'Road (Asphalt)',
    roughness: 0.9,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0x74777c,
    preserveColor: false,
  }),
  context: Object.freeze({
    key: 'context',
    label: 'Context Massing',
    roughness: 0.86,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xe6e7e9,
    preserveColor: false,
  }),
});

/**
 * Determine the RENDER_MATERIALS key for a REA Spacio mesh.
 * @param {object} mesh - THREE.Mesh or lightweight descriptor with { userData, material, name }
 * @param {Map<string, object>} [massById] - map from mass.id to mass object ({ use, floors, base, name })
 * @param {string} [groupRole] - 'mass' | 'landscape' | 'context'
 */
export function classifyRenderMaterial(mesh, massById = new Map(), groupRole = 'mass') {
  const ud = mesh?.userData || {};
  const mat = Array.isArray(mesh?.material) ? mesh.material[0] : mesh?.material;
  const matName = String(mat?.name || mesh?.name || '').toLowerCase();

  // 1. Explicit glazing / transparent window meshes from detailedBuilding()
  if (
    ud.glazing ||
    /glass|glaz|window/.test(matName) ||
    (mat && mat.transparent && typeof mat.opacity === 'number' && mat.opacity < 0.92 && groupRole === 'mass')
  ) {
    return 'glazing';
  }

  // 2. Landscape group (zones, roof gardens, trees, palms)
  if (groupRole === 'landscape' || ud.landscape) {
    if (ud.paving || /pav|plaza|walk|court|path|hard/.test(String(ud.landscapeKind || matName).toLowerCase())) {
      return 'paving';
    }
    return 'landscape';
  }

  // 3. Context / site group (terrain, ground, plot, roads, context buildings)
  if (ud.terrain || ud.ground) return 'terrain';
  if (ud.plot) return 'paving';
  if (ud.context) return 'context';
  if (groupRole === 'context') {
    const hex = mat?.color?.getHex ? mat.color.getHex() : null;
    if (hex === 0xbcd9a8) return 'landscape';
    if (hex === 0xc9cdd3) return 'road';
    if (hex === 0xf4f6f2) return 'paving';
    return 'terrain';
  }

  // 4. Massing meshes: map by mass use (and detect podiums)
  const mass = ud.mass != null ? massById.get(ud.mass) : null;
  if (mass) {
    const nameL = String(mass.name || '').toLowerCase();
    const useL = String(mass.use || '').toLowerCase();
    if (nameL.includes('podium') || useL === 'podium') return 'podium';
    if (useL === 'retail' && (mass.base || 0) <= 0.1 && (mass.floors || 1) <= 3) return 'retail';
    if (RENDER_MATERIALS[useL]) return useL;
    if ((mass.base || 0) <= 0.1 && (mass.floors || 1) <= 3 && useL === 'parking') return 'podium';
  }

  return 'residential';
}

/**
 * Build a THREE.MeshPhysicalMaterial from a RENDER_MATERIALS preset key and optional viewer colour.
 */
export function buildPhysicalMaterial(presetKey, sourceMat = null) {
  const spec = RENDER_MATERIALS[presetKey] || RENDER_MATERIALS.residential;
  const color = new THREE.Color(spec.fallbackColor);
  if (spec.preserveColor && sourceMat?.color?.isColor) {
    color.copy(sourceMat.color);
  }
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: spec.roughness,
    metalness: spec.metalness,
    transmission: spec.transmission,
    ior: spec.ior,
    thickness: spec.thickness,
    side: THREE.DoubleSide,
  });
}

/**
 * Count triangles of a THREE.Mesh or THREE.InstancedMesh (or plain mock with geometry).
 */
export function countMeshTriangles(mesh) {
  const geo = mesh?.geometry;
  if (!geo) return 0;
  const perInstance = geo.index
    ? Math.floor(geo.index.count / 3)
    : geo.attributes?.position
      ? Math.floor(geo.attributes.position.count / 3)
      : 0;
  if (perInstance <= 0) return 0;
  const instances = mesh.isInstancedMesh ? Math.max(0, Number(mesh.count) || 0) : 1;
  return perInstance * instances;
}

/**
 * Normalize geometry for three-gpu-pathtracer: ensure non-null position & normal, drop extra unused attrs.
 */
function prepareGeometry(srcGeo, matrixWorld) {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  if (matrixWorld) geo.applyMatrix4(matrixWorld);
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  // Keep only standard attributes supported cleanly by WebGLPathTracer
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      geo.deleteAttribute(attrName);
    }
  }
  return geo;
}

/**
 * Extract all visible building, landscape, and context/terrain meshes from a REA Spacio Scene3D
 * into a fresh standalone THREE.Scene ready for WebGLPathTracer, enforcing MAX_RENDER_TRIANGLES.
 */
export function extractSpacioRenderScene({
  scene3d,
  masses = [],
  maxTriangles = MAX_RENDER_TRIANGLES,
  streetTrees = [],
}) {
  const renderScene = new THREE.Scene();
  const massById = new Map();
  for (const m of masses || []) {
    if (m && m.id != null) massById.set(m.id, m);
  }

  const groups = [
    { group: scene3d?.gMass, role: 'mass' },
    { group: scene3d?.gLand, role: 'landscape' },
    { group: scene3d?.gContext, role: 'context' },
  ];

  const createdGeos = [];
  const createdMats = [];
  const matCache = new Map();
  let totalTriangles = 0;
  let meshCount = 0;
  const instanceMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();

  function getCachedMat(presetKey, srcMat) {
    const hex = srcMat?.color?.getHex ? srcMat.color.getHex() : -1;
    const cacheKey = `${presetKey}:${hex}`;
    let m = matCache.get(cacheKey);
    if (!m) {
      m = buildPhysicalMaterial(presetKey, srcMat);
      matCache.set(cacheKey, m);
      createdMats.push(m);
    }
    return m;
  }

  for (const { group, role } of groups) {
    if (!group || group.visible === false) continue;
    if (typeof group.updateMatrixWorld === 'function') {
      group.updateMatrixWorld(true);
    }
    group.traverse((obj) => {
      if (!obj || !obj.visible || !obj.isMesh || !obj.geometry) return;
      const tris = countMeshTriangles(obj);
      if (tris <= 0) return;
      if (totalTriangles + tris > maxTriangles) {
        // Dispose already-created resources before throwing
        for (const g of createdGeos) g.dispose();
        for (const m of createdMats) m.dispose();
        throw new TooManyTrianglesError(totalTriangles + tris, maxTriangles);
      }
      totalTriangles += tris;

      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      // a facade (facade-view.js): one mesh for all parts of the same colour, in the colours of the view
      if (obj.isInstancedMesh && obj.userData?.facade && obj.userData.facade !== 'plate') {
        const byColour = new Map(), c = obj.instanceColor?.array;
        for (let i = 0; i < obj.count; i++) { const k = c ? `${Math.round(c[i * 3] * 24)},${Math.round(c[i * 3 + 1] * 24)},${Math.round(c[i * 3 + 2] * 24)}` : ''; if (!byColour.has(k)) byColour.set(k, { list: [], at: i }); byColour.get(k).list.push(i); }
        for (const { list, at } of byColour.values()) {
          const color = c ? new THREE.Color(c[at * 3], c[at * 3 + 1], c[at * 3 + 2]) : srcMat.color.clone(), geo = mergedInstances(obj, list), kind = obj.userData.facade, glassy = kind === 'glass' || kind === 'rail';
          const m = new THREE.MeshPhysicalMaterial({ color, roughness: kind === 'glass' ? 0.06 : kind === 'rail' ? 0.05 : kind === 'frame' ? 0.42 : 0.8, metalness: kind === 'frame' ? 0.35 : kind === 'glass' ? 0.45 : 0, transmission: kind === 'rail' ? 0.75 : 0, ior: 1.5, thickness: 0, clearcoat: glassy ? 1 : 0, side: THREE.DoubleSide });
          createdMats.push(m); createdGeos.push(geo); renderScene.add(new THREE.Mesh(geo, m)); meshCount += 1;
        }
        return;
      }
      const presetKey = classifyRenderMaterial(obj, massById, role);
      const physMat = getCachedMat(presetKey, srcMat);

      if (obj.isInstancedMesh) {
        const n = Math.max(0, Number(obj.count) || 0);
        for (let i = 0; i < n; i++) {
          obj.getMatrixAt(i, instanceMat);
          worldMat.multiplyMatrices(obj.matrixWorld, instanceMat);
          const geo = prepareGeometry(obj.geometry, worldMat);
          createdGeos.push(geo);
          renderScene.add(new THREE.Mesh(geo, physMat));
          meshCount += 1;
        }
      } else {
        const geo = prepareGeometry(obj.geometry, obj.matrixWorld);
        createdGeos.push(geo);
        renderScene.add(new THREE.Mesh(geo, physMat));
        meshCount += 1;
      }
    });
  }

  // Picture-only street trees (never part of the design or its figures)
  if (streetTrees && streetTrees.length) {
    const tree = streetTreeMeshes(streetTrees);
    if (totalTriangles + tree.triangleCount > maxTriangles) {
      tree.dispose();
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
      throw new TooManyTrianglesError(totalTriangles + tree.triangleCount, maxTriangles);
    }
    totalTriangles += tree.triangleCount;
    for (const mesh of tree.meshes) { renderScene.add(mesh); meshCount += 1; }
    createdGeos.push(...tree.geometries);
    createdMats.push(...tree.materials);
  }

  return {
    renderScene,
    triangleCount: totalTriangles,
    meshCount,
    dispose() {
      for (const g of createdGeos) {
        try { g.dispose(); } catch (_) {}
      }
      for (const m of createdMats) {
        try { m.dispose(); } catch (_) {}
      }
      createdGeos.length = 0;
      createdMats.length = 0;
      matCache.clear();
    },
  };
}


// ---------------------------------------------------------------- render camera framing

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Distance along `dir` (unit, target → camera) at which every box corner fits the frame.
 * Exact for a perspective camera: corner (x, y right/up, z toward the camera) at depth d - z.
 */
export function fitDistance(box, target, dir, fovDeg, aspect, margin = 0.86) {
  const f = dir.clone().negate();
  let right = new THREE.Vector3().crossVectors(f, UP);
  if (right.lengthSq() < 1e-8) right = new THREE.Vector3(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, f).normalize();
  const tanV = Math.tan((fovDeg * Math.PI) / 360) * margin;
  const tanH = tanV * Math.max(0.1, aspect);
  let d = 0;
  const rel = new THREE.Vector3();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    rel.set(x, y, z).sub(target);
    const cx = Math.abs(rel.dot(right)), cy = Math.abs(rel.dot(up)), cz = rel.dot(dir);
    d = Math.max(d, cz + cx / tanH, cz + cy / tanV);
  }
  return d;
}

/**
 * Where the render camera goes.
 *  mode 'view'   — exactly the viewport camera.
 *  mode 'framed' — the viewport's viewing angle, moved so the buildings fill the frame.
 *  mode 'auto'   — a three-quarter view from the sunny side, buildings filling the frame.
 * box: THREE.Box3 of the buildings (world). Returns { position, target, fov } (THREE.Vector3s).
 */
export function frameRenderCamera({ mode = 'framed', box, camPosition, camDirection, fovDeg = 38, aspect = 16 / 9, sunDir = null, margin = 0.86 }) {
  const pos = camPosition.clone();
  const look = camDirection.clone().normalize();
  if (mode === 'view' || !box || box.isEmpty()) {
    return { position: pos, target: pos.clone().add(look.multiplyScalar(100)), fov: fovDeg };
  }
  const target = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  target.y = box.min.y + size.y * 0.42;
  let dir;
  if (mode === 'auto') {
    let az;
    const sunFlat = sunDir ? new THREE.Vector2(sunDir.x, sunDir.z) : null;
    if (sunFlat && sunFlat.length() > 0.2 * Math.max(1e-6, sunDir.length())) az = Math.atan2(sunFlat.y, sunFlat.x);
    else az = Math.atan2(-look.z, -look.x);
    // offset from the sun's bearing so two facades show: one in full sun, one in raking light
    const camSide = Math.atan2(-look.z, -look.x);
    const delta = Math.atan2(Math.sin(camSide - az), Math.cos(camSide - az));
    az += (delta >= 0 ? 1 : -1) * (40 * Math.PI) / 180;
    const el = (15 * Math.PI) / 180;
    dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  } else {
    dir = look.clone().negate();
    // keep a readable angle: not below 8° above the horizon
    const minY = Math.sin((8 * Math.PI) / 180);
    if (dir.y < minY) { dir.y = minY; const flat = Math.hypot(dir.x, dir.z) || 1; const k = Math.sqrt(1 - minY * minY) / flat; dir.x *= k; dir.z *= k; }
    dir.normalize();
  }
  const d = fitDistance(box, target, dir, fovDeg, aspect, margin);
  return { position: target.clone().add(dir.clone().multiplyScalar(Math.max(d, 1))), target, fov: fovDeg };
}

// ---------------------------------------------------------------- picture-only street trees

function ringArea(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function inRing(pt, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * Plan positions [x, y] for picture-only street trees in a row just outside the plot edge.
 * Skips spots inside the plot, inside blocker rings (buildings), on roads, or near existing trees.
 */
export function streetTreePositions({ plot, blockers = [], roads = [], existing = [], offset = 3.5, spacing = 9, max = 90 } = {}) {
  if (!Array.isArray(plot) || plot.length < 3) return [];
  const sign = ringArea(plot) >= 0 ? 1 : -1; // CCW → outward normal is to the right of each edge
  const out = [];
  for (let i = 0; i < plot.length && out.length < max; i++) {
    const a = plot[i], b = plot[(i + 1) % plot.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < spacing * 0.8) continue;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const nx = uy * sign, ny = -ux * sign;
    const n = Math.max(1, Math.floor(L / spacing));
    const step = L / n;
    for (let k = 0; k < n && out.length < max; k++) {
      const t = step * (k + 0.5);
      const p = [a[0] + ux * t + nx * offset, a[1] + uy * t + ny * offset];
      if (inRing(p, plot)) continue;
      if (blockers.some((r) => Array.isArray(r) && r.length >= 3 && inRing(p, r))) continue;
      if (roads.some((rd) => { const pts = rd?.pts || []; const half = (rd?.width || 7) / 2 + 1; for (let j = 0; j + 1 < pts.length; j++) if (segDist(p, pts[j], pts[j + 1]) < half) return true; return false; })) continue;
      if (existing.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < spacing * 0.6)) continue;
      if (out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < spacing * 0.6)) continue;
      out.push(p);
    }
  }
  return out;
}

/** Meshes for picture-only street trees (deterministic heights). Plan [x, y] → world (x, h, -y). */
export function streetTreeMeshes(positions) {
  const trunkGeo0 = new THREE.CylinderGeometry(0.16, 0.24, 1, 8);
  const crownGeo0 = new THREE.IcosahedronGeometry(1, 2);
  const trunkMat = buildPhysicalMaterial('landscape', { color: new THREE.Color(0x6b4f35) });
  const crownMat = buildPhysicalMaterial('landscape', { color: new THREE.Color(0x56803f) });
  const meshes = [], geometries = [];
  let tris = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  positions.forEach(([x, y], i) => {
    const r = 2.4 + ((i * 37) % 10) / 10;           // crown radius 2.4–3.3 m
    const trunkH = 2.6 + ((i * 53) % 7) / 10;
    M.compose(V.set(x, trunkH / 2, -y), Q, S.set(1, trunkH, 1));
    const tg = trunkGeo0.index ? trunkGeo0.toNonIndexed() : trunkGeo0.clone(); tg.applyMatrix4(M);
    M.compose(V.set(x, trunkH + r * 0.75, -y), Q, S.set(r, r * 0.85, r));
    const cg = crownGeo0.index ? crownGeo0.toNonIndexed() : crownGeo0.clone(); cg.applyMatrix4(M);
    for (const [g, m] of [[tg, trunkMat], [cg, crownMat]]) {
      geometries.push(g); meshes.push(new THREE.Mesh(g, m)); tris += g.attributes.position.count / 3;
    }
  });
  trunkGeo0.dispose(); crownGeo0.dispose();
  return {
    meshes, geometries, materials: [trunkMat, crownMat], triangleCount: tris,
    dispose() { geometries.forEach((g) => g.dispose()); trunkMat.dispose(); crownMat.dispose(); },
  };
}
