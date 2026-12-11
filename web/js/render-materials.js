/**
 * T-025: Pure PBR material mapping, REA Spacio scene extraction, and 3,000,000-triangle cap guard.
 *
 * Kept completely free of three-gpu-pathtracer imports so it can be unit-tested in Node (.mjs)
 * and never pulls the path-tracer into the initial app load.
 */
import * as THREE from '../vendor/three.module.js';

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
    fallbackColor: 0xd9d5cc,
    preserveColor: true,
  }),
  terrain: Object.freeze({
    key: 'terrain',
    label: 'Terrain & Ground',
    roughness: 0.94,
    metalness: 0.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.0,
    fallbackColor: 0xe2dcd0,
    preserveColor: true,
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
    if (hex === 0xc9cdd3 || hex === 0xf4f6f2) return 'paving';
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
