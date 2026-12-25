// T-060: Browser-only OBJ and IFC (IFC2x3 / IFC4) reference model reader.
// Zero external libraries. Never sends files to any server or AI service.
// Coordinates output in REA Spacio metres: plan [x, y], elevation z (Z-up).

export const IMPORT_LIMITS = Object.freeze({
  maxBytes: 25 * 1024 * 1024, // 25 MB
  maxTriangles: 500_000,
  maxLineChars: 512_000,
  maxDepth: 64,
  maxRefModels: 20,
});

export const UNIT_SCALES = Object.freeze({
  m: 1,
  cm: 0.01,
  mm: 0.001,
  ft: 0.3048,
  in: 0.0254,
});

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;

export function refModelId() {
  return 'ref_' + Math.random().toString(36).slice(2, 10);
}

/** Check file extension & byte size before parsing. */
export function precheckImportFile(fileName, byteLength) {
  const name = String(fileName || '');
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'skp' || ext === '3ds') {
    return { ok: false, error: 'Export it as OBJ or IFC first.' };
  }
  if (ext !== 'obj' && ext !== 'ifc') {
    return { ok: false, error: 'Only OBJ and IFC files are supported.' };
  }
  if (byteLength > IMPORT_LIMITS.maxBytes) {
    return { ok: false, error: `File exceeds the 25 MB limit (${(byteLength / (1024 * 1024)).toFixed(1)} MB).` };
  }
  if (byteLength <= 0) {
    return { ok: false, error: 'The file is empty.' };
  }
  return { ok: true, format: ext };
}

// ------------------------------------------------------------------ 2D polygon triangulation (ear clipping + hole bridge)
function polySignedArea2D(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function cleanRing2D(pts) {
  const out = [];
  for (const p of pts || []) {
    if (!Array.isArray(p) || p.length < 2 || !fin(p[0]) || !fin(p[1])) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-7) out.push([p[0], p[1]]);
  }
  if (out.length >= 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-7) {
    out.pop();
  }
  return out;
}

function pointInTri2D(p, a, b, c) {
  const s1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const s2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]);
  const s3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
  return s1 >= -1e-9 && s2 >= -1e-9 && s3 >= -1e-9;
}

function mergeHoles2D(outerCcw, holes) {
  let ring = outerCcw.slice();
  const validHoles = (holes || [])
    .map((h) => cleanRing2D(h))
    .filter((h) => h.length >= 3)
    .map((h) => (polySignedArea2D(h) > 0 ? h.slice().reverse() : h)); // CW

  // Sort holes by rightmost X descending so bridging never crosses an unmerged hole
  validHoles.sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));

  for (const hole of validHoles) {
    let hi = 0;
    for (let i = 1; i < hole.length; i++) if (hole[i][0] > hole[hi][0]) hi = i;
    const hp = hole[hi];
    // Find nearest visible vertex on outer ring to the right (or closest overall)
    let bestIdx = 0, bestDist = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const d = Math.hypot(ring[i][0] - hp[0], ring[i][1] - hp[1]);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    const merged = [];
    for (let i = 0; i <= bestIdx; i++) merged.push(ring[i]);
    for (let k = 0; k < hole.length; k++) merged.push(hole[(hi + k) % hole.length]);
    merged.push(hole[hi]);
    merged.push(ring[bestIdx]);
    for (let i = bestIdx + 1; i < ring.length; i++) merged.push(ring[i]);
    ring = merged;
  }
  return ring;
}

function triangulate2D(outer, holes = []) {
  let o = cleanRing2D(outer);
  if (o.length < 3) return [];
  if (polySignedArea2D(o) < 0) o.reverse();
  const ring = holes.length ? mergeHoles2D(o, holes) : o;
  const idx = ring.map((_, i) => i);
  const tris = [];
  let guard = ring.length * ring.length + 10;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length];
      const ib = idx[i];
      const ic = idx[(i + 1) % idx.length];
      const a = ring[ia], b = ring[ib], c = ring[ic];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross <= 1e-10) continue;
      let hasInside = false;
      for (let j = 0; j < idx.length; j++) {
        const ij = idx[j];
        if (ij === ia || ij === ib || ij === ic) continue;
        const p = ring[ij];
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue;
        if (pointInTri2D(p, a, b, c)) { hasInside = true; break; }
      }
      if (!hasInside) {
        tris.push([a, b, c]);
        idx.splice(i, 1);
        cut = true;
        break;
      }
    }
    if (!cut) {
      // Degenerate/self-touching fallback: fan remaining vertices
      for (let i = 1; i < idx.length - 1; i++) tris.push([ring[idx[0]], ring[idx[i]], ring[idx[i + 1]]]);
      break;
    }
  }
  if (idx.length === 3) tris.push([ring[idx[0]], ring[idx[1]], ring[idx[2]]]);
  return tris;
}

// ------------------------------------------------------------------ 2D convex hull for simplified outline
export function convexHull2D(pts) {
  if (!pts || pts.length < 3) return [];
  // Quantize to 1 cm to deduplicate fast
  const seen = new Set();
  const uniq = [];
  for (const p of pts) {
    if (!fin(p[0]) || !fin(p[1])) continue;
    const k = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    if (!seen.has(k)) { seen.add(k); uniq.push([p[0], p[1]]); }
  }
  if (uniq.length < 3) return [];
  uniq.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = uniq.length - 1; i >= 0; i--) {
    const p = uniq[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  const hull = lower.concat(upper);
  // Simplify if > 32 vertices by striding
  if (hull.length > 32) {
    const step = hull.length / 32;
    return Array.from({ length: 32 }, (_, i) => hull[Math.floor(i * step)].map(r3));
  }
  return hull.map((p) => [r3(p[0]), r3(p[1])]);
}

function finalizeGeometry(positionsArr, meta) {
  const triCount = Math.floor(positionsArr.length / 9);
  if (triCount === 0) {
    return { ok: false, error: 'No readable 3D geometry was found in this file.' };
  }
  const positions = new Float32Array(positionsArr);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const planPts = [];
  const sampleStride = Math.max(1, Math.floor((positions.length / 3) / 6000));
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    if (((i / 3) % sampleStride) === 0) planPts.push([x, y]);
  }
  const outer = convexHull2D(planPts);
  const height = r3(Math.max(0, maxZ - minZ));
  return {
    ok: true,
    positions, // flat Float32Array in REA Spacio Z-up metres [x, y, z, ...]
    triangles: triCount,
    bounds: { minX: r3(minX), minY: r3(minY), minZ: r3(minZ), maxX: r3(maxX), maxY: r3(maxY), maxZ: r3(maxZ) },
    outer,
    height,
    ...meta,
  };
}

// ------------------------------------------------------------------ OBJ parser
export function parseOBJ(text, { unit = 'm', upAxis = 'z' } = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'The OBJ file is empty.' };
  }
  const scale = UNIT_SCALES[unit] ?? 1;
  const yUp = String(upAxis).toLowerCase() === 'y';
  const verts = [];
  const out = [];
  let groups = 0;
  let triCount = 0;

  let start = 0;
  const len = text.length;
  while (start < len) {
    let end = text.indexOf('\n', start);
    if (end === -1) end = len;
    if (end - start > IMPORT_LIMITS.maxLineChars) {
      return { ok: false, error: 'OBJ file contains an abnormally long line and was stopped for safety.' };
    }
    const line = text.slice(start, end).trim();
    start = end + 1;
    if (!line || line[0] === '#') continue;

    if (line.startsWith('v ') || line.startsWith('v\t')) {
      const parts = line.split(/\s+/);
      if (parts.length < 4) continue;
      const rx = Number(parts[1]) * scale;
      const ry = Number(parts[2]) * scale;
      const rz = Number(parts[3]) * scale;
      if (!fin(rx) || !fin(ry) || !fin(rz)) continue;
      // Convert to REA Spacio Z-up metres: (x, y, z)
      if (yUp) verts.push([rx, -rz, ry]);
      else verts.push([rx, ry, rz]);
    } else if (line.startsWith('g ') || line.startsWith('o ')) {
      groups++;
    } else if (line.startsWith('f ') || line.startsWith('f\t')) {
      const parts = line.split(/\s+/).slice(1);
      if (parts.length < 3) continue;
      const faceVerts = [];
      for (const tok of parts) {
        const idxStr = tok.split('/')[0];
        const rawIdx = parseInt(idxStr, 10);
        if (!Number.isFinite(rawIdx) || rawIdx === 0) continue;
        const vi = rawIdx > 0 ? rawIdx - 1 : verts.length + rawIdx;
        if (vi >= 0 && vi < verts.length) faceVerts.push(verts[vi]);
      }
      if (faceVerts.length < 3) continue;
      const needed = faceVerts.length - 2;
      if (triCount + needed > IMPORT_LIMITS.maxTriangles) {
        return { ok: false, error: `Model exceeds the 500,000 triangle limit.` };
      }
      const v0 = faceVerts[0];
      for (let i = 1; i < faceVerts.length - 1; i++) {
        const v1 = faceVerts[i], v2 = faceVerts[i + 1];
        out.push(v0[0], v0[1], v0[2], v1[0], v1[1], v1[2], v2[0], v2[1], v2[2]);
        triCount++;
      }
    }
  }

  return finalizeGeometry(out, {
    format: 'obj',
    unit,
    upAxis: yUp ? 'y' : 'z',
    summary: { readElements: Math.max(1, groups), totalElements: Math.max(1, groups), byType: { OBJGroup: { read: Math.max(1, groups), total: Math.max(1, groups) } } },
  });
}

// ------------------------------------------------------------------ IFC (IFC2x3 & IFC4) parser
function splitStepArgs(s) {
  const parts = [];
  let start = 0, depth = 0, quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'") {
      if (quoted && s[i + 1] === "'") { i++; continue; }
      quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (start < s.length) parts.push(s.slice(start).trim());
  return parts;
}

const refId = (tok) => {
  const m = String(tok || '').trim().match(/^#(\d+)$/);
  return m ? Number(m[1]) : null;
};

const refList = (tok) => {
  const out = [];
  for (const m of String(tok || '').matchAll(/#(\d+)/g)) out.push(Number(m[1]));
  return out;
};

function parseNumTuple(tok) {
  const s = String(tok || '').trim();
  if (!s.startsWith('(') || !s.endsWith(')')) return [];
  return s.slice(1, -1).split(',').map((v) => Number(v.trim())).filter(fin);
}

function parseNestedTuples(tok) {
  const out = [];
  for (const m of String(tok || '').matchAll(/\(([^()]+)\)/g)) {
    const nums = m[1].split(',').map((v) => Number(v.trim())).filter(fin);
    if (nums.length) out.push(nums);
  }
  return out;
}

// 4x4 column-major affine matrix helpers (row-major [m00,m01,m02,tx, m10,m11,m12,ty, m20,m21,m22,tz])
const MAT_ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function matMul(a, b) {
  return [
    a[0] * b[0] + a[1] * b[4] + a[2] * b[8],
    a[0] * b[1] + a[1] * b[5] + a[2] * b[9],
    a[0] * b[2] + a[1] * b[6] + a[2] * b[10],
    a[0] * b[3] + a[1] * b[7] + a[2] * b[11] + a[3],
    a[4] * b[0] + a[5] * b[4] + a[6] * b[8],
    a[4] * b[1] + a[5] * b[5] + a[6] * b[9],
    a[4] * b[2] + a[5] * b[6] + a[6] * b[10],
    a[4] * b[3] + a[5] * b[7] + a[6] * b[11] + a[7],
    a[8] * b[0] + a[9] * b[4] + a[10] * b[8],
    a[8] * b[1] + a[9] * b[5] + a[10] * b[9],
    a[8] * b[2] + a[9] * b[6] + a[10] * b[10],
    a[8] * b[3] + a[9] * b[7] + a[10] * b[11] + a[11],
  ];
}

function matApply(m, p) {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ];
}

function norm3(v) {
  const L = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / L, v[1] / L, v[2] / L];
}
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

const IFC_PRODUCT_SKIP = new Set([
  'IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE',
  'IFCOPENINGELEMENT', 'IFCANNOTATION', 'IFCGRID',
]);

export function parseIFC(text) {
  if (typeof text !== 'string' || !text.includes('ISO-10303-21')) {
    return { ok: false, error: 'This does not look like a valid STEP IFC file.' };
  }
  const dataIdx = text.indexOf('DATA;');
  if (dataIdx < 0) {
    return { ok: false, error: 'IFC file is missing its DATA section.' };
  }
  const endIdx = text.indexOf('ENDSEC;', dataIdx);
  const body = endIdx > dataIdx ? text.slice(dataIdx + 5, endIdx) : text.slice(dataIdx + 5);

  // Parse STEP statements safely (handling multi-line statements, ignoring comments)
  const records = new Map();
  let cur = '', quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'") {
      cur += ch;
      if (quoted && body[i + 1] === "'") { cur += body[++i]; continue; }
      quoted = !quoted;
      continue;
    }
    if (!quoted && ch === '/' && body[i + 1] === '*') {
      const close = body.indexOf('*/', i + 2);
      if (close < 0) break;
      i = close + 1;
      continue;
    }
    if (!quoted && ch === ';') {
      const stmt = cur.trim();
      cur = '';
      if (stmt.length > IMPORT_LIMITS.maxLineChars) {
        return { ok: false, error: 'IFC file contains an abnormally long statement and was stopped.' };
      }
      const m = stmt.match(/^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(([\s\S]*)\)$/);
      if (m) records.set(Number(m[1]), { type: m[2].toUpperCase(), raw: m[3], args: null });
      continue;
    }
    if (ch !== '\r' && ch !== '\n') cur += ch;
    if (cur.length > IMPORT_LIMITS.maxLineChars) {
      return { ok: false, error: 'IFC file contains an abnormally long statement and was stopped.' };
    }
  }

  if (!records.size) {
    return { ok: false, error: 'No IFC entities were found in this file.' };
  }

  const argsOf = (id) => {
    const r = records.get(id);
    if (!r) return null;
    if (!r.args) r.args = splitStepArgs(r.raw);
    return r;
  };

  // Detect length unit scale to metres
  let scale = 1;
  let unitName = 'm';
  for (const [id, rec] of records) {
    if (rec.type === 'IFCSIUNIT') {
      const r = argsOf(id);
      if (r.args[1] === '.LENGTHUNIT.' && r.args[3] === '.METRE.') {
        if (r.args[2] === '.MILLI.') { scale = 0.001; unitName = 'mm'; }
        else if (r.args[2] === '.CENTI.') { scale = 0.01; unitName = 'cm'; }
        else if (r.args[2] === '.KILO.') { scale = 1000; unitName = 'km'; }
        else { scale = 1; unitName = 'm'; }
      }
    } else if (rec.type === 'IFCCONVERSIONBASEDUNIT') {
      const r = argsOf(id);
      if (r.args[1] === '.LENGTHUNIT.') {
        const nm = (r.args[2] || '').toUpperCase();
        if (nm.includes('FOOT') || nm.includes('FEET')) { scale = 0.3048; unitName = 'ft'; }
        else if (nm.includes('INCH')) { scale = 0.0254; unitName = 'in'; }
      }
    }
  }

  const point3 = (id) => {
    const r = argsOf(id);
    if (!r || r.type !== 'IFCCARTESIANPOINT') return [0, 0, 0];
    const v = parseNumTuple(r.args[0]);
    return [(v[0] || 0) * scale, (v[1] || 0) * scale, (v[2] || 0) * scale];
  };
  const point2 = (id) => {
    const r = argsOf(id);
    if (!r || r.type !== 'IFCCARTESIANPOINT') return [0, 0];
    const v = parseNumTuple(r.args[0]);
    return [(v[0] || 0) * scale, (v[1] || 0) * scale];
  };
  const dir3 = (id, fallback) => {
    const r = argsOf(id);
    if (!r || r.type !== 'IFCDIRECTION') return fallback;
    const v = parseNumTuple(r.args[0]);
    if (v.length < 2) return fallback;
    return norm3([v[0] || 0, v[1] || 0, v[2] || 0]);
  };

  const axisPlacement = (id) => {
    const r = argsOf(id);
    if (!r) return MAT_ID;
    if (r.type === 'IFCAXIS2PLACEMENT3D') {
      const o = point3(refId(r.args[0]));
      const z = r.args[1] && r.args[1] !== '$' ? dir3(refId(r.args[1]), [0, 0, 1]) : [0, 0, 1];
      let x = r.args[2] && r.args[2] !== '$' ? dir3(refId(r.args[2]), [1, 0, 0]) : (Math.abs(z[2]) < 0.99 ? norm3(cross3([0, 0, 1], z)) : [1, 0, 0]);
      // Orthogonalize x against z
      const d = dot3(x, z);
      x = norm3([x[0] - d * z[0], x[1] - d * z[1], x[2] - d * z[2]]);
      const y = norm3(cross3(z, x));
      return [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];
    }
    if (r.type === 'IFCAXIS2PLACEMENT2D') {
      const o = point2(refId(r.args[0]));
      const x = r.args[1] && r.args[1] !== '$' ? dir3(refId(r.args[1]), [1, 0, 0]) : [1, 0, 0];
      const xl = Math.hypot(x[0], x[1]) || 1;
      const ux = x[0] / xl, uy = x[1] / xl;
      return [ux, -uy, 0, o[0], uy, ux, 0, o[1], 0, 0, 1, 0];
    }
    return MAT_ID;
  };

  const placementCache = new Map();
  const localPlacement = (id, depth = 0) => {
    if (!id || depth > IMPORT_LIMITS.maxDepth) return MAT_ID;
    if (placementCache.has(id)) return placementCache.get(id);
    const r = argsOf(id);
    if (!r || r.type !== 'IFCLOCALPLACEMENT') return MAT_ID;
    placementCache.set(id, MAT_ID); // cycle guard
    const parent = refId(r.args[0]) ? localPlacement(refId(r.args[0]), depth + 1) : MAT_ID;
    const rel = refId(r.args[1]) ? axisPlacement(refId(r.args[1])) : MAT_ID;
    const m = matMul(parent, rel);
    placementCache.set(id, m);
    return m;
  };

  const transformOp = (id) => {
    const r = argsOf(id);
    if (!r || !r.type.startsWith('IFCCARTESIANTRANSFORMATIONOPERATOR')) return MAT_ID;
    const x = r.args[0] && r.args[0] !== '$' ? dir3(refId(r.args[0]), [1, 0, 0]) : [1, 0, 0];
    const y0 = r.args[1] && r.args[1] !== '$' ? dir3(refId(r.args[1]), [0, 1, 0]) : [0, 1, 0];
    const o = r.args[2] && r.args[2] !== '$' ? point3(refId(r.args[2])) : [0, 0, 0];
    const s1 = fin(Number(r.args[3])) ? Number(r.args[3]) : 1;
    const z = r.args[4] && r.args[4] !== '$' ? dir3(refId(r.args[4]), norm3(cross3(x, y0))) : norm3(cross3(x, y0));
    const y = norm3(cross3(z, x));
    const s2 = fin(Number(r.args[5])) ? Number(r.args[5]) : s1;
    const s3 = fin(Number(r.args[6])) ? Number(r.args[6]) : s1;
    return [x[0] * s1, y[0] * s2, z[0] * s3, o[0], x[1] * s1, y[1] * s2, z[1] * s3, o[1], x[2] * s1, y[2] * s2, z[2] * s3, o[2]];
  };

  const curve2D = (id) => {
    const r = argsOf(id);
    if (!r) return [];
    if (r.type === 'IFCPOLYLINE') {
      return refList(r.args[0]).map(point2);
    }
    if (r.type === 'IFCINDEXEDPOLYCURVE') {
      const pl = argsOf(refId(r.args[0]));
      if (!pl) return [];
      const tuples = parseNestedTuples(pl.args[0]).map((t) => [(t[0] || 0) * scale, (t[1] || 0) * scale]);
      return tuples;
    }
    return [];
  };

  const readProfile = (id) => {
    const r = argsOf(id);
    if (!r) return null;
    if (r.type === 'IFCRECTANGLEPROFILEDEF') {
      const pos = refId(r.args[2]) ? axisPlacement(refId(r.args[2])) : MAT_ID;
      const hx = (Number(r.args[3]) || 0) * scale * 0.5;
      const hy = (Number(r.args[4]) || 0) * scale * 0.5;
      if (hx <= 0 || hy <= 0) return null;
      const pts = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map((p) => { const q = matApply(pos, [p[0], p[1], 0]); return [q[0], q[1]]; });
      return { outer: pts, holes: [] };
    }
    if (r.type === 'IFCCIRCLEPROFILEDEF') {
      const pos = refId(r.args[2]) ? axisPlacement(refId(r.args[2])) : MAT_ID;
      const rad = (Number(r.args[3]) || 0) * scale;
      if (rad <= 0) return null;
      const pts = Array.from({ length: 16 }, (_, k) => {
        const a = (k * 2 * Math.PI) / 16;
        const q = matApply(pos, [Math.cos(a) * rad, Math.sin(a) * rad, 0]);
        return [q[0], q[1]];
      });
      return { outer: pts, holes: [] };
    }
    if (r.type === 'IFCARBITRARYCLOSEDPROFILEDEF') {
      const outer = cleanRing2D(curve2D(refId(r.args[2])));
      return outer.length >= 3 ? { outer, holes: [] } : null;
    }
    if (r.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
      const outer = cleanRing2D(curve2D(refId(r.args[2])));
      const holes = refList(r.args[3]).map((hid) => cleanRing2D(curve2D(hid))).filter((h) => h.length >= 3);
      return outer.length >= 3 ? { outer, holes } : null;
    }
    return null;
  };

  const out = [];
  let triCount = 0;
  let limitHit = false;

  const pushTri = (a, b, c) => {
    if (triCount >= IMPORT_LIMITS.maxTriangles) { limitHit = true; return; }
    out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    triCount++;
  };

  const emitExtrusion = (r, mat) => {
    const prof = readProfile(refId(r.args[0]));
    if (!prof) return false;
    const pos = refId(r.args[1]) ? axisPlacement(refId(r.args[1])) : MAT_ID;
    const dir = dir3(refId(r.args[2]), [0, 0, 1]);
    const depth = (Number(r.args[3]) || 0) * scale;
    if (!(depth > 0)) return false;
    const M = matMul(mat, pos);
    const dv = [dir[0] * depth, dir[1] * depth, dir[2] * depth];

    const tris2 = triangulate2D(prof.outer, prof.holes);
    for (const [a, b, c] of tris2) {
      const a0 = matApply(M, [a[0], a[1], 0]), b0 = matApply(M, [b[0], b[1], 0]), c0 = matApply(M, [c[0], c[1], 0]);
      const a1 = matApply(M, [a[0] + dv[0], a[1] + dv[1], dv[2]]);
      const b1 = matApply(M, [b[0] + dv[0], b[1] + dv[1], dv[2]]);
      const c1 = matApply(M, [c[0] + dv[0], c[1] + dv[1], dv[2]]);
      pushTri(a0, c0, b0); // bottom
      pushTri(a1, b1, c1); // top
      if (limitHit) return true;
    }
    for (const ring of [prof.outer, ...prof.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        const p0 = matApply(M, [p[0], p[1], 0]), q0 = matApply(M, [q[0], q[1], 0]);
        const p1 = matApply(M, [p[0] + dv[0], p[1] + dv[1], dv[2]]);
        const q1 = matApply(M, [q[0] + dv[0], q[1] + dv[1], dv[2]]);
        pushTri(p0, q0, q1);
        pushTri(p0, q1, p1);
        if (limitHit) return true;
      }
    }
    return true;
  };

  const emitPolyFace = (pts3, mat) => {
    if (pts3.length < 3) return;
    const w = pts3.map((p) => matApply(mat, p));
    for (let i = 1; i < w.length - 1; i++) {
      pushTri(w[0], w[i], w[i + 1]);
      if (limitHit) return;
    }
  };

  const emitItem = (id, mat, depth = 0) => {
    if (!id || depth > IMPORT_LIMITS.maxDepth || limitHit) return false;
    const r = argsOf(id);
    if (!r) return false;
    if (r.type === 'IFCEXTRUDEDAREASOLID') {
      return emitExtrusion(r, mat);
    }
    if (r.type === 'IFCFACETEDBREP') {
      const shell = argsOf(refId(r.args[0]));
      if (!shell) return false;
      let any = false;
      for (const fid of refList(shell.args[0])) {
        const face = argsOf(fid);
        if (!face) continue;
        for (const bid of refList(face.args[0])) {
          const bound = argsOf(bid);
          if (!bound) continue;
          const loop = argsOf(refId(bound.args[0]));
          if (!loop || loop.type !== 'IFCPOLYLOOP') continue;
          const pts = refList(loop.args[0]).map(point3);
          if (pts.length >= 3) { emitPolyFace(pts, mat); any = true; }
          if (limitHit) return true;
        }
      }
      return any;
    }
    if (r.type === 'IFCTRIANGULATEDFACESET') {
      const pl = argsOf(refId(r.args[0]));
      if (!pl) return false;
      const pts = parseNestedTuples(pl.args[0]).map((t) => [(t[0] || 0) * scale, (t[1] || 0) * scale, (t[2] || 0) * scale]);
      const tris = parseNestedTuples(r.args[3]);
      let any = false;
      for (const t of tris) {
        if (t.length < 3) continue;
        const a = pts[t[0] - 1], b = pts[t[1] - 1], c = pts[t[2] - 1];
        if (a && b && c) { pushTri(matApply(mat, a), matApply(mat, b), matApply(mat, c)); any = true; }
        if (limitHit) return true;
      }
      return any;
    }
    if (r.type === 'IFCPOLYGONALFACESET') {
      const pl = argsOf(refId(r.args[0]));
      if (!pl) return false;
      const pts = parseNestedTuples(pl.args[0]).map((t) => [(t[0] || 0) * scale, (t[1] || 0) * scale, (t[2] || 0) * scale]);
      let any = false;
      for (const fid of refList(r.args[2])) {
        const face = argsOf(fid);
        if (!face) continue;
        const idxs = parseNumTuple(face.args[0]);
        const fpts = idxs.map((k) => pts[k - 1]).filter(Boolean);
        if (fpts.length >= 3) { emitPolyFace(fpts, mat); any = true; }
        if (limitHit) return true;
      }
      return any;
    }
    if (r.type === 'IFCMAPPEDITEM') {
      const rmap = argsOf(refId(r.args[0]));
      if (!rmap || rmap.type !== 'IFCREPRESENTATIONMAP') return false;
      const origin = refId(rmap.args[0]) ? axisPlacement(refId(rmap.args[0])) : MAT_ID;
      const target = refId(r.args[1]) ? transformOp(refId(r.args[1])) : MAT_ID;
      const rep = argsOf(refId(rmap.args[1]));
      if (!rep) return false;
      const subMat = matMul(mat, matMul(target, origin));
      let any = false;
      for (const subId of refList(rep.args[3])) {
        if (emitItem(subId, subMat, depth + 1)) any = true;
      }
      return any;
    }
    if (r.type === 'IFCBOOLEANCLIPPINGRESULT' || r.type === 'IFCBOOLEANRESULT') {
      // Read the first operand solid cleanly
      return emitItem(refId(r.args[1]), mat, depth + 1);
    }
    return false;
  };

  // Walk all IFC products with an ObjectPlacement (args[5]) and Representation (args[6])
  const byType = {};
  let totalElements = 0;
  let readElements = 0;

  for (const [id, rec] of records) {
    if (IFC_PRODUCT_SKIP.has(rec.type)) continue;
    // Only consider product entities that have a shape representation ref in arg 6
    const r = argsOf(id);
    if (!r || r.args.length < 7) continue;
    const repId = refId(r.args[6]);
    if (!repId) continue;
    const pds = argsOf(repId);
    if (!pds || pds.type !== 'IFCPRODUCTDEFINITIONSHAPE') continue;

    totalElements++;
    if (!byType[rec.type]) byType[rec.type] = { read: 0, total: 0 };
    byType[rec.type].total++;

    const mat = refId(r.args[5]) ? localPlacement(refId(r.args[5])) : MAT_ID;
    let elementRead = false;
    for (const srId of refList(pds.args[2])) {
      const sr = argsOf(srId);
      if (!sr || sr.type !== 'IFCSHAPEREPRESENTATION') continue;
      // Skip 2D axis / footprint representations when 3D body exists
      const repIdStr = (sr.args[1] || '').toUpperCase();
      if (repIdStr.includes('AXIS') || repIdStr.includes('FOOTPRINT') || repIdStr.includes('BOX')) continue;
      for (const itemId of refList(sr.args[3])) {
        if (emitItem(itemId, mat, 0)) elementRead = true;
        if (limitHit) break;
      }
      if (limitHit) break;
    }
    if (elementRead) {
      readElements++;
      byType[rec.type].read++;
    }
    if (limitHit) {
      return { ok: false, error: 'Model exceeds the 500,000 triangle limit.' };
    }
  }

  return finalizeGeometry(out, {
    format: 'ifc',
    unit: unitName,
    upAxis: 'z',
    summary: { readElements, totalElements, byType },
  });
}

/** Unified entry point used by both worker and unit tests. */
export function parseReferenceModel({ fileName, text, byteLength, unit = 'm', upAxis = 'z' }) {
  const pre = precheckImportFile(fileName, byteLength ?? (typeof text === 'string' ? text.length : 0));
  if (!pre.ok) return pre;
  if (pre.format === 'obj') return parseOBJ(text, { unit, upAxis });
  return parseIFC(text);
}

/** Transform a 2D outline ring by [dx, dy] and rotationDeg (around [0,0]). */
export function transformOutline(outer, pos = [0, 0, 0], rotDeg = 0) {
  const rad = ((Number(rotDeg) || 0) * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  const dx = Number(pos?.[0]) || 0, dy = Number(pos?.[1]) || 0;
  return (outer || []).map(([x, y]) => [r3(x * c - y * s + dx), r3(x * s + y * c + dy)]);
}

/** Build the lightweight metadata object stored in project.referenceModels (no mesh). */
export function toStoredReferenceModel(parsed, { id = refModelId(), name, pos = [0, 0, 0], rotDeg = 0, visible = true, asNeighbour = false } = {}) {
  return {
    id,
    name: String(name || 'Reference model').slice(0, 120),
    format: parsed.format,
    unit: parsed.unit || 'm',
    upAxis: parsed.upAxis || 'z',
    pos: [r3(pos[0] || 0), r3(pos[1] || 0), r3(pos[2] || 0)],
    rotDeg: r3(rotDeg || 0),
    visible: Boolean(visible),
    asNeighbour: Boolean(asNeighbour),
    outer: parsed.outer || [],
    height: r3(parsed.height || 0),
    minZ: r3(parsed.bounds?.minZ || 0),
    maxZ: r3(parsed.bounds?.maxZ || 0),
    triangles: parsed.triangles || 0,
    summary: parsed.summary || null,
  };
}
