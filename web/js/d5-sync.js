// T-055: D5 Render Sync — Spec-compliant glTF 2.0 Binary (.glb) exporter
// with clean D5 material slots (Walls, Glass, Slabs, Roof, Mullions, Context, Site)
// and 1-click File System Access overwrite sync.
import * as THREE from 'three';
import { detailedBuilding } from './building-view.js';
import { hasFacadeSystem } from './facade-system.js';
import { bodyHeight } from './parametric.js';
import { USES } from './model.js';

export const D5_GLB_MAGIC = 0x46546c67; // "glTF"
export const D5_GLB_VERSION = 2;

function hexToRgba(hex, alpha = 1) {
  const c = new THREE.Color(hex || '#cccccc');
  return [
    +c.r.toFixed(4),
    +c.g.toFixed(4),
    +c.b.toFixed(4),
    +Math.max(0, Math.min(1, alpha)).toFixed(4),
  ];
}

function classifyMaterialSlot(mat, useLabel) {
  if (!mat) return `Exterior_Wall_${useLabel}`;
  const hex = mat.color ? `#${mat.color.getHexString().toLowerCase()}` : '';
  if (mat.transparent || (mat.opacity != null && mat.opacity < 0.99)) {
    return 'Facade_Glass';
  }
  if (hex === '#dadbd7') return 'Floor_Slabs';
  if (hex === '#aeb8bd') return 'Balcony_Railings';
  if (hex === '#8b7057') return 'Doors_Timber';
  if (hex === '#64748b') return 'Facade_Fins_Mullions';
  if (hex === '#9dabb6' || hex === '#b5bec4') return 'Core_Stairs';
  if (hex === '#9cc7d8') return 'Roof_Terrace';
  return `Facade_${useLabel}_${hex.replace('#', '') || 'default'}`;
}

function slotPbrPreset(slotName, mat) {
  if (slotName === 'Facade_Glass') {
    return {
      name: slotName,
      pbrMetallicRoughness: {
        baseColorFactor: [0.55, 0.72, 0.85, 0.38],
        metallicFactor: 0.1,
        roughnessFactor: 0.06,
      },
      alphaMode: 'BLEND',
      doubleSided: true,
    };
  }
  if (slotName === 'Facade_Fins_Mullions' || slotName === 'Balcony_Railings') {
    return {
      name: slotName,
      pbrMetallicRoughness: {
        baseColorFactor: hexToRgba(mat?.color || '#475569', 1),
        metallicFactor: 0.75,
        roughnessFactor: 0.35,
      },
      doubleSided: true,
    };
  }
  if (slotName === 'Site_Plot_Ground') {
    return {
      name: slotName,
      pbrMetallicRoughness: {
        baseColorFactor: [0.84, 0.86, 0.82, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.92,
      },
      doubleSided: true,
    };
  }
  if (slotName === 'Context_Buildings') {
    return {
      name: slotName,
      pbrMetallicRoughness: {
        baseColorFactor: [0.78, 0.80, 0.83, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.88,
      },
      doubleSided: true,
    };
  }
  return {
    name: slotName,
    pbrMetallicRoughness: {
      baseColorFactor: hexToRgba(mat?.color || '#d6d3ce', 1),
      metallicFactor: 0.0,
      roughnessFactor: 0.78,
    },
    doubleSided: true,
  };
}

function pushGeometryToBucket(bucket, rawGeo, matrix = null) {
  let g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position?.array;
  const norm = g.attributes.normal?.array;
  if (pos && pos.length >= 9) {
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      bucket.pos.push(x, y, z);
      const nx = norm ? norm[i] : 0;
      const ny = norm ? norm[i + 1] : 1;
      const nz = norm ? norm[i + 2] : 0;
      bucket.norm.push(
        Number.isFinite(nx) ? nx : 0,
        Number.isFinite(ny) ? ny : 1,
        Number.isFinite(nz) ? nz : 0,
      );
    }
  }
  g.dispose();
}

function shapeFromRegion(s) {
  const sh = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1])));
  for (const h of s.holes || []) {
    if (h?.length >= 3) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
  }
  return sh;
}

/**
 * Collect categorized triangle buckets from the design `D` and optional site/context.
 */
export function collectD5Buckets(project, D, opts = {}) {
  const includeContext = opts.includeContext !== false;
  const includeSite = opts.includeSite !== false;
  const buckets = new Map();

  const getBucket = (slotName, mat = null) => {
    if (!buckets.has(slotName)) {
      buckets.set(slotName, { name: slotName, material: slotPbrPreset(slotName, mat), pos: [], norm: [] });
    }
    return buckets.get(slotName);
  };

  // 1. Buildings (detailed facade/glass/slabs when available, else clean massing prism)
  for (const x of D?.masses || []) {
    if (!x?.m) continue;
    const useLabel = (USES[x.m.use]?.label || x.m.use || 'Building').replace(/[^A-Za-z0-9]+/g, '_');
    if (x.m.details || hasFacadeSystem(x.m)) {
      const group = detailedBuilding(x.m, x.floorData || x.layout, null, false, { facade: { exported: true } });
      group.updateMatrixWorld(true);
      group.traverse((o) => {
        if (!o.isMesh) return;
        const slot = classifyMaterialSlot(o.material, useLabel);
        const b = getBucket(slot, o.material);
        if (o.isInstancedMesh) {
          const mat4 = new THREE.Matrix4();
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, mat4);
            mat4.premultiply(o.matrixWorld);
            pushGeometryToBucket(b, o.geometry, mat4);
          }
        } else {
          pushGeometryToBucket(b, o.geometry, o.matrixWorld);
        }
      });
      group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    } else {
      const b = getBucket(`Massing_${useLabel}`, { color: new THREE.Color(USES[x.m.use]?.css || '#d4d4d8') });
      const h = Math.max(0.5, bodyHeight(x.m));
      for (const s of x.m.shapes || []) {
        if (!s.outer || s.outer.length < 3) continue;
        const g = new THREE.ExtrudeGeometry(shapeFromRegion(s), { depth: h, bevelEnabled: false });
        g.rotateX(-Math.PI / 2);
        g.translate(0, x.m.base || 0, 0);
        pushGeometryToBucket(b, g);
        g.dispose();
      }
    }
  }

  // 2. Site plot ground pad (0.15 m thin slab at y = -0.15..0 so it doesn't z-fight building floors)
  if (includeSite && D?.plot?.length) {
    const b = getBucket('Site_Plot_Ground');
    for (const s of D.plot) {
      if (!s.outer || s.outer.length < 3) continue;
      const g = new THREE.ExtrudeGeometry(shapeFromRegion(s), { depth: 0.15, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, (D.platform || 0) - 0.15, 0);
      pushGeometryToBucket(b, g);
      g.dispose();
    }
  }

  // 3. Context buildings
  if (includeContext && project?.site?.context?.buildings?.length) {
    const b = getBucket('Context_Buildings');
    for (const cb of project.site.context.buildings) {
      if (!cb.outer || cb.outer.length < 3) continue;
      const h = Math.max(2, Number(cb.h) || 10);
      const g = new THREE.ExtrudeGeometry(shapeFromRegion({ outer: cb.outer, holes: [] }), { depth: h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      pushGeometryToBucket(b, g);
      g.dispose();
    }
  }

  // Filter out any empty buckets
  return [...buckets.values()].filter((b) => b.pos.length >= 9);
}

/**
 * Pack buckets into a spec-compliant glTF 2.0 Binary (.glb) Uint8Array.
 * Returns { glb: Uint8Array, stats: { slots, triangles, bytes } }.
 */
export function buildD5Glb(project, D, opts = {}) {
  const buckets = collectD5Buckets(project, D, opts);
  const materials = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  const binChunks = [];
  let byteOffset = 0;
  let totalTriangles = 0;

  const appendFloat32 = (arr) => {
    const f32 = new Float32Array(arr);
    const u8 = new Uint8Array(f32.buffer);
    const pad = (4 - (u8.byteLength % 4)) % 4;
    const bvIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: u8.byteLength, target: 34962 });
    binChunks.push(u8);
    if (pad) binChunks.push(new Uint8Array(pad));
    byteOffset += u8.byteLength + pad;
    return bvIdx;
  };

  for (const b of buckets) {
    const vCount = Math.floor(b.pos.length / 3);
    if (vCount < 3) continue;
    totalTriangles += Math.floor(vCount / 3);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < b.pos.length; i += 3) {
      const x = b.pos[i], y = b.pos[i + 1], z = b.pos[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }

    const matIdx = materials.length;
    materials.push(b.material);

    const posBv = appendFloat32(b.pos);
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posBv,
      componentType: 5126, // FLOAT
      count: vCount,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });

    const normBv = appendFloat32(b.norm);
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126, // FLOAT
      count: vCount,
      type: 'VEC3',
    });

    const meshIdx = meshes.length;
    meshes.push({
      name: b.name,
      primitives: [{
        attributes: { POSITION: posAcc, NORMAL: normAcc },
        material: matIdx,
        mode: 4, // TRIANGLES
      }],
    });
    nodes.push({ name: b.name, mesh: meshIdx });
  }

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'ArchiTwin Concept D5 Render Sync (T-055)',
      extras: { project: project?.name || 'ArchiTwin Concept' },
    },
    scene: 0,
    scenes: [{ name: project?.name || 'ArchiTwin Concept Scene', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: byteOffset > 0 ? [{ byteLength: byteOffset }] : [],
  };

  const enc = new TextEncoder();
  const jsonRaw = enc.encode(JSON.stringify(gltf));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonLen = jsonRaw.byteLength + jsonPad;

  const binLen = byteOffset;
  const hasBin = binLen > 0;
  const totalLen = 12 + 8 + jsonLen + (hasBin ? 8 + binLen : 0);

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  // Header
  dv.setUint32(0, D5_GLB_MAGIC, true);
  dv.setUint32(4, D5_GLB_VERSION, true);
  dv.setUint32(8, totalLen, true);
  // JSON chunk
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(jsonRaw, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonRaw.byteLength + i] = 0x20;
  // BIN chunk
  if (hasBin) {
    const binStart = 20 + jsonLen;
    dv.setUint32(binStart, binLen, true);
    dv.setUint32(binStart + 4, 0x004e4942, true); // "BIN\0"
    let cursor = binStart + 8;
    for (const chunk of binChunks) {
      out.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
  }

  return {
    glb: out,
    stats: {
      slots: buckets.map((b) => b.name),
      triangles: totalTriangles,
      bytes: out.byteLength,
    },
  };
}

/**
 * Write GLB bytes directly to a linked FileSystemFileHandle (Chrome/Edge).
 */
export async function writeGlbToHandle(fileHandle, glbBytes) {
  const writable = await fileHandle.createWritable();
  await writable.write(glbBytes);
  await writable.close();
  return true;
}
