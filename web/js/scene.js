import { pathFootprint, applyBuildingPath } from './building-path.js';
import { editableOutline, edgePath, setOutline, transformBuilding } from './curves.js';
import { detailedBuilding } from './building-view.js';
import { hasFacadeStudy } from './facade-study.js';
import { floorBase, bodyHeight } from './parametric.js';
import { movePlotCorner, addPlotCorner, deletePlotCorner } from './plot-edit.js';
// 3D viewport: site context, building volumes, direct editing (push / pull / move / draw),
// sun light and shadows, analysis overlays. Plan (x, y) maps to world (x, height, -y).
import * as THREE from 'three';
import * as P from './poly.js';
import { USES, massTop } from './model.js';
import { heightAt, baseOf, contours } from './terrain.js';
import { ZONE_KINDS } from './landscape.js';
import { PLANTS } from './plants-uae.js';
const PLANT_FORM = Object.fromEntries(PLANTS.map((p) => [p.id, p]));

export const W = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const toPlan = (v) => [v.x, -v.z];

/**
 * Indicative windows for a massing that has no facade of its own yet, so a concept reads as a building in the view and in
 * the report. A picture only: nothing is stored on the building and no figure uses it. Sizes in metres.
 */
const FACADES = {
  residential: { bay: 3.6, wide: 2.2, sill: 0.35, head: 0.55, balcony: 3 }, hotel: { bay: 3.8, wide: 2.4, sill: 0.4, head: 0.6 },
  office: { bay: 1.8, wide: 1.62, sill: 0.75, head: 0.45 }, retail: { bay: 5, wide: 4.4, sill: 0.15, head: 0.9 },
};
const MAX_WINDOWS = 9000;
function conceptFacade(m, rings, clip, isSel) {
  const F = FACADES[m.use], glass = [], slabs = [], rails = [];
  if (!F) return [];
  const edges = [];
  rings.forEach((r, ri) => {
    const area = r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0), out = (area > 0 ? 1 : -1) * (ri ? -1 : 1);
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.floor((len - 0.8) / F.bay);
      if (n > 0) edges.push({ p, d: [(q[0] - p[0]) / len, (q[1] - p[1]) / len], o: [out * (q[1] - p[1]) / len, -out * (q[0] - p[0]) / len], n, start: (len - n * F.bay) / 2 });
    });
  });
  const per = edges.reduce((t, e) => t + e.n, 0) * m.floors;
  if (!per || per > MAX_WINDOWS) return [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const put = (list, e, along, off, y, w, h, t) => { const c = W(e.p[0] + e.d[0] * along + e.o[0] * off, e.p[1] + e.d[1] * along + e.o[1] * off, y); Q.setFromAxisAngle(up, Math.atan2(e.d[1], e.d[0])); list.push(M.clone().compose(c, Q, new THREE.Vector3(w, h, t))); };
  for (let k = 0; k < m.floors; k++) {
    const y0 = floorBase(m, k), y1 = k + 1 < m.floors ? floorBase(m, k + 1) : massTop(m), h = y1 - y0 - F.sill - F.head;
    if (h < 0.6) continue;
    for (const e of edges) for (let i = 0; i < e.n; i++) {
      const x = e.start + (i + 0.5) * F.bay, open = F.balcony && k > 0 && i % F.balcony === 1 && e.n > 2;
      put(glass, e, x, 0.02, open ? y0 + (h + F.sill) / 2 + 0.1 : y0 + F.sill + h / 2, open ? F.bay * 0.78 : F.wide, open ? h + F.sill - 0.1 : h, 0.08);
      if (open) { put(slabs, e, x, 0.65, y0 + 0.02, F.bay * 0.94, 0.18, 1.3); put(rails, e, x, 1.27, y0 + 0.62, F.bay * 0.94, 1.0, 0.05); }
    }
  }
  const box = (list, material, shadow) => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
    list.forEach((x, i) => mesh.setMatrixAt(i, x));
    mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.raycast = () => {};           // picking and dragging see the building itself
    return mesh;
  };
  const tint = isSel ? { emissive: 0x203060, emissiveIntensity: 0.5 } : {};
  const all = [box(glass, new THREE.MeshStandardMaterial({ color: 0x5b7686, roughness: 0.25, metalness: 0.15, clippingPlanes: clip, ...tint }), false)];
  if (slabs.length) all.push(box(slabs, new THREE.MeshStandardMaterial({ color: 0xf3efe8, roughness: 0.9, clippingPlanes: clip, ...tint }), true),
    box(rails, new THREE.MeshStandardMaterial({ color: 0xb9ccd3, roughness: 0.3, transparent: true, opacity: 0.55, clippingPlanes: clip, ...tint }), false));
  return all;
}

export class Scene3D {
  constructor(host, cb) {
    this.host = host; this.cb = cb;
    this.masses = []; this.sel = null; this.tool = 'select'; this.snap = true; this.draft = []; this.hint = '';
    this.preview = false;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'vp-canvas';
    host.appendChild(this.canvas);
    this.labelsEl = document.createElement('div'); this.labelsEl.className = 'vp-labels'; host.appendChild(this.labelsEl);
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.localClippingEnabled = true;
    this.clipH = null;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe4ea);
    this.scene.fog = null;
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.5, 20000);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xb8bfca, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.9);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.4;
    this.scene.add(this.sun, this.sun.target);
    this.gContext = new THREE.Group(); this.gMass = new THREE.Group(); this.gHandles = new THREE.Group(); this.gDraft = new THREE.Group(); this.gOverlay = new THREE.Group(); this.gUnits = new THREE.Group(); this.gEnvelope = new THREE.Group();
    this.scene.add(this.gContext, this.gMass, this.gHandles, this.gDraft, this.gOverlay, this.gUnits, this.gEnvelope);
    this.ray = new THREE.Raycaster();
    this.orbit = { t: new THREE.Vector3(), r: 300, th: -0.75, ph: 0.95 };
    this.extent = { x0: 0, y0: 0, x1: 100, y1: 100 }; this.span = 100;
    this.sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
    this.bindEvents();
    new ResizeObserver(() => this.resize()).observe(host);
    this.need = true;
    const loop = () => { if (this.need) { this.need = false; this.render(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ----------------------------------------------------------- context
  setSite(project, D) {
    const g = this.gContext;
    g.traverse((o) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear();
    const site = project.site, ctx = site.context || {};
    const pts = site.plot;
    this.plotRing = Array.isArray(pts) ? pts.map((q) => [q[0], q[1]]) : null;
    const b = P.bbox(pts);
    this.extent = b; this.span = Math.max(b.w, b.h, 30);
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    this.center = [cx, cy];
    const baseT = site.terrain, pl = D.platform ?? site.platformLevel ?? 0;
    const pads = Array.isArray(site.gradingPads) ? site.gradingPads.filter((gp) => gp && Array.isArray(gp.ring) && gp.ring.length >= 3 && isFinite(gp.elevation)) : [];
    const T = D.gradedTerrain || baseT;
    this.terrain = T; this.platform = pl;
    const rel = (x, y) => (T ? heightAt(T, x, y) - pl : 0);
    // inside the plot the ground is the building platform unless graded pads sculpt the plot terrain
    const plotR = D.plot;
    const useGradedPlot = !!(T && pads.length > 0);
    const relSite = (x, y) => (T && (useGradedPlot || !P.inRegion([x, y], plotR)) ? rel(x, y) : 0);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ color: 0xe9ecef }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(cx, T ? Math.min(...T.z) - pl - 0.5 : -0.05, -cy); ground.receiveShadow = true; ground.userData.ground = true;
    g.add(ground);
    if (T) {
      const geo = new THREE.BufferGeometry(), pos = [], idx = [];
      for (let j = 0; j < T.ny; j++) for (let i = 0; i < T.nx; i++) { const x = T.x0 + i * T.dx, y = T.y0 + j * T.dx; pos.push(x, (!useGradedPlot && P.inRegion([x, y], plotR)) ? -0.06 : T.z[j * T.nx + i] - pl - 0.06, -y); }
      for (let j = 0; j < T.ny - 1; j++) for (let i = 0; i < T.nx - 1; i++) { const a = j * T.nx + i, b = a + 1, c = a + T.nx, d = c + 1; idx.push(a, c, b, b, c, d); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const tm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xe6e2d8 })); tm.receiveShadow = true; tm.castShadow = true; tm.userData.terrain = true;
      g.add(tm); this.terrainMesh = tm;
      const segs = [];
      for (const c of contours(T, (Math.max(...T.z) - Math.min(...T.z)) > 40 ? 5 : 1)) for (const [a, b2] of c.segs) segs.push(W(a[0], a[1], c.level - pl), W(b2[0], b2[1], c.level - pl));
      if (segs.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), new THREE.LineBasicMaterial({ color: 0xa79f8c, transparent: true, opacity: 0.55 })));
    } else this.terrainMesh = null;
    const flat = (R, h, color, opacity = 1, drape = true) => {
      for (const s of R) {
        const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2);
        if (T && drape) { const a = geo.attributes.position; for (let k = 0; k < a.count; k++) a.setY(k, relSite(a.getX(k), -a.getZ(k))); a.needsUpdate = true; }
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, polygonOffset: true, polygonOffsetFactor: -1 - h * 10, polygonOffsetUnits: -1 - h * 40 }));
        m.position.y = h; m.receiveShadow = true; g.add(m);
      }
    };
    (ctx.waters || []).forEach((w) => flat([{ outer: w, holes: [] }], 0.0, 0xa9cbe8));
    (ctx.greens || []).forEach((w) => flat([{ outer: w, holes: [] }], 0.01, 0xbcd9a8));
    (ctx.roads || []).forEach((rd) => { const R = P.strip(rd.pts, rd.width || 7); flat(R, 0.02, 0xc9cdd3); });
    this.plotMeshes = [];
    for (const s of D.plot) {
      const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2);
      const pm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: this.selPlot ? 0xdbeafe : 0xf4f6f2, transparent: useGradedPlot, opacity: useGradedPlot ? 0.12 : 1, depthWrite: !useGradedPlot, polygonOffset: true, polygonOffsetFactor: -1.3, polygonOffsetUnits: -5 }));
      pm.position.y = 0.03; pm.receiveShadow = true; pm.userData = { plot: true };
      g.add(pm); this.plotMeshes.push(pm);
    }
    this.padMeshes = [];
    if (T && pads.length) {
      for (const pad of pads) {
        const ringPts = P.ccw(pad.ring), hPad = pad.elevation - pl;
        const pGeo = new THREE.ShapeGeometry(shapeOf({ outer: ringPts, holes: [] }));
        pGeo.rotateX(-Math.PI / 2);
        const pMesh = new THREE.Mesh(pGeo, new THREE.MeshLambertMaterial({ color: 0xd9e4dd, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -1.6, polygonOffsetUnits: -6 }));
        pMesh.position.y = hPad + 0.04; pMesh.receiveShadow = true; pMesh.userData = { gradingPad: pad.id };
        g.add(pMesh); this.padMeshes.push(pMesh);
        const outline = ring(ringPts, hPad + 0.09, 0x0f766e);
        outline.userData = { gradingPad: pad.id };
        g.add(outline);
        // Retaining wall skirt along pad edges when batter === 0 (or steep transition)
        if ((Number(pad.batter) || 0) <= 0.05) {
          const wall = [];
          for (let i = 0; i < ringPts.length; i++) {
            const a = ringPts[i], b2 = ringPts[(i + 1) % ringPts.length], L = Math.hypot(b2[0] - a[0], b2[1] - a[1]), nSeg = Math.max(1, Math.ceil(L / 3));
            for (let k = 0; k < nSeg; k++) {
              const p0 = [a[0] + (b2[0] - a[0]) * k / nSeg, a[1] + (b2[1] - a[1]) * k / nSeg];
              const p1 = [a[0] + (b2[0] - a[0]) * (k + 1) / nSeg, a[1] + (b2[1] - a[1]) * (k + 1) / nSeg];
              const h0 = heightAt(baseT, p0[0], p0[1]) - pl, h1 = heightAt(baseT, p1[0], p1[1]) - pl;
              wall.push(...[W(p0[0], p0[1], hPad), W(p1[0], p1[1], hPad), W(p1[0], p1[1], h1), W(p0[0], p0[1], hPad), W(p1[0], p1[1], h1), W(p0[0], p0[1], h0)].flatMap((v) => [v.x, v.y, v.z]));
            }
          }
          if (wall.length) {
            const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); wg.computeVertexNormals();
            g.add(new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: 0xb8b09c, side: THREE.DoubleSide })));
          }
        }
      }
    }
    if (T && !useGradedPlot) {
      // retaining edge of the platform: walls from the platform down / up to the terrain along the plot boundary
      const r = D.plot[0].outer, wall = [];
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b2 = r[(i + 1) % r.length], L = Math.hypot(b2[0] - a[0], b2[1] - a[1]), n = Math.max(1, Math.ceil(L / 3));
        for (let k = 0; k < n; k++) {
          const p0 = [a[0] + (b2[0] - a[0]) * k / n, a[1] + (b2[1] - a[1]) * k / n], p1 = [a[0] + (b2[0] - a[0]) * (k + 1) / n, a[1] + (b2[1] - a[1]) * (k + 1) / n];
          const h0 = rel(p0[0], p0[1]), h1 = rel(p1[0], p1[1]);
          wall.push(...[W(p0[0], p0[1], 0), W(p1[0], p1[1], 0), W(p1[0], p1[1], h1), W(p0[0], p0[1], 0), W(p1[0], p1[1], h1), W(p0[0], p0[1], h0)].flatMap((v) => [v.x, v.y, v.z]));
        }
      }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); wg.computeVertexNormals();
      g.add(new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: 0xcfc8b8, side: THREE.DoubleSide })));
    }
    this.plotLines = [];
    for (const s of D.plot) {
      const rl = ring(s.outer, 0.08, this.selPlot ? 0x2563eb : 0xe5534b);
      rl.userData = { plot: true };
      g.add(rl); this.plotLines.push(rl);
      for (const h of s.holes || []) {
        const hl = ring(h, 0.08, this.selPlot ? 0x2563eb : 0xe5534b);
        hl.userData = { plot: true, plotHole: true };
        g.add(hl); this.plotLines.push(hl);
      }
    }
    for (const s of D.buildable) {
      const l = ring(s.outer, 0.09, 0xe0a526, true); g.add(l);
      for (const h of s.holes || []) { const hl = ring(h, 0.09, 0xe0a526, true); g.add(hl); }
    }
    this.villaSubPlotLines = [];
    if (Array.isArray(site.villaRoads) && site.villaRoads.length) {
      flat(site.villaRoads.filter((r) => Array.isArray(r) && r.length >= 3).map((r) => ({ outer: P.ccw(r), holes: [] })), 0.045, 0xd4d7dd, 0.95, false);
    }
    if (Array.isArray(site.villaSubPlots) && site.villaSubPlots.length) {
      for (const sp of site.villaSubPlots) {
        if (!Array.isArray(sp?.ring) || sp.ring.length < 3) continue;
        const sl = ring(sp.ring, 0.075, 0x475569, true);
        sl.userData = { villaSubPlot: sp.id };
        g.add(sl); this.villaSubPlotLines.push(sl);
      }
    }
    const ctxMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f0 });
    const ctxSelMat = new THREE.MeshLambertMaterial({ color: 0x3b82f6, emissive: 0x1d4ed8, emissiveIntensity: 0.25 });
    const ctxHoverMat = new THREE.MeshLambertMaterial({ color: 0xd1fae5, emissive: 0x10b981, emissiveIntensity: 0.15 });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x9aa0a8, transparent: true, opacity: 0.6 });
    const selEdgeMat = new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: false });
    this.ctxMats = { base: ctxMat, sel: ctxSelMat, hover: ctxHoverMat, edge: edgeMat, selEdge: selEdgeMat };
    this.contextMeshes = [];
    (ctx.buildings || []).forEach((bd, ctxIdx) => {
      if (!bd.outer || bd.outer.length < 3) return;
      const base = baseOf(T, pl, bd.outer), top = (T ? Math.max(...bd.outer.map((p) => rel(p[0], p[1]))) : 0) + (bd.h || 10);
      const geo = new THREE.ExtrudeGeometry(shapeOf({ outer: bd.outer, holes: bd.holes || [] }), { depth: top - base, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2); geo.translate(0, base, 0);
      const isSel = this.selCtx === ctxIdx;
      const m = new THREE.Mesh(geo, isSel ? ctxSelMat : ctxMat); m.castShadow = true; m.receiveShadow = true;
      const edgeLine = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), isSel ? selEdgeMat : edgeMat);
      m.userData = { context: true, ctxIdx, bd, top, edgeLine };
      g.add(m); this.contextMeshes.push(m);
      g.add(edgeLine);
    });
    this.setUnderlay(site.underlay);
    this.updateSunBox();
    this.need = true;
  }
  setSelectedContext(ctxIdx) {
    this.selCtx = ctxIdx;
    if (this.contextMeshes && this.ctxMats) {
      this.contextMeshes.forEach((m) => {
        const isSel = m.userData.ctxIdx === ctxIdx;
        const isHov = m.userData.ctxIdx === this.hoverCtx;
        m.material = isSel ? this.ctxMats.sel : (isHov ? this.ctxMats.hover : this.ctxMats.base);
        if (m.userData.edgeLine) m.userData.edgeLine.material = isSel ? this.ctxMats.selEdge : this.ctxMats.edge;
      });
      this.need = true;
    }
  }
  setSelectedPlot(active) {
    this.selPlot = !!active;
    this.buildHandles();
    if (this.plotMeshes) {
      this.plotMeshes.forEach(m => m.material.color.setHex(this.selPlot ? 0xdbeafe : 0xf4f6f2));
    }
    if (this.plotLines) {
      this.plotLines.forEach(l => l.material.color.setHex(this.selPlot ? 0x2563eb : 0xe5534b));
    }
    this.need = true;
  }

  /** A site image (plan / survey) lying on the ground. */
  setUnderlay(u) {
    if (this.underlay) { this.scene.remove(this.underlay); this.underlay.geometry.dispose(); this.underlay.material.map?.dispose(); this.underlay = null; }
    if (!u || !u.src || u.visible === false) { this.need = true; return; }
    const tex = new THREE.TextureLoader().load(u.src, () => { this.need = true; });
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(u.w, u.w * (u.aspect || 1)), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: u.opacity ?? 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.order = 'YXZ'; m.rotation.x = -Math.PI / 2; m.rotation.y = (u.rot || 0) * Math.PI / 180;
    m.position.set(u.x || 0, 0.045, -(u.y || 0)); m.renderOrder = 1;
    this.underlay = m; this.scene.add(m); this.need = true;
  }

  updateSunBox() {
    const cx = this.center?.[0] || 0, cy = this.center?.[1] || 0, e = Math.max(160, this.span * 2.2);
    const d = this.sunDir;
    this.sun.position.set(cx + d.x * e * 2, Math.max(5, d.y * e * 2), -cy + d.z * e * 2);
    this.sun.target.position.set(cx, 0, -cy);
    const sc = this.sun.shadow.camera;
    sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = 1; sc.far = e * 6; sc.updateProjectionMatrix();
    this.need = true;
  }
  setSun(dir) {
    if (!dir || dir.y <= 0.01) { this.sun.intensity = 0.0; this.hemi.intensity = 1.5; this.need = true; return; }
    this.sunDir.copy(dir).normalize(); this.sun.intensity = 1.9; this.hemi.intensity = 1.25; this.updateSunBox();
  }

  // ----------------------------------------------------------- masses
  /** Landscape zones (flat, coloured; roof gardens on the roof) and trees (trunk + crown). LF from landscapeFigures. */
  setLandscape(LF) {
    if (!this.gLand) { this.gLand = new THREE.Group(); this.scene.add(this.gLand); }
    const g = this.gLand;
    g.traverse((o) => { if (o === g) return; o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear();
    if (!LF) return;
    for (const z of LF.zones || []) {
      const kind = ZONE_KINDS[z.kind];
      if (!kind) continue;
      for (const s of z.region || []) {
        const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshLambertMaterial({ color: kind.color, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
        const m = new THREE.Mesh(geo, mat);
        m.position.y = z.level === 'roof' ? (z.top || 0) + 0.06 : 0.07;
        m.receiveShadow = true; m.userData.landscape = z.id;
        g.add(m);
      }
    }
    const all = LF.treeList || [];
    const palms = all.filter((t) => PLANT_FORM[t.species]?.form === 'palm'), trees = all.filter((t) => PLANT_FORM[t.species]?.form !== 'palm');
    if (palms.length) { // tall thin trunk, small flat crown
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.22, 1, 6), new THREE.MeshLambertMaterial({ color: 0x8a6f4d }), palms.length);
      const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0x3f7f4a }), palms.length);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3();
      palms.forEach((t, i) => {
        const r = (t.canopy || 5) / 2, h = Math.max(4, Math.min(PLANT_FORM[t.species]?.height_m || 8, 14));
        M.compose(W(t.x, t.y, h / 2), Q, V.set(1, h, 1)); trunks.setMatrixAt(i, M);
        M.compose(W(t.x, t.y, h + r * 0.15), Q, V.set(r, r * 0.35, r)); crowns.setMatrixAt(i, M);
      });
      trunks.castShadow = crowns.castShadow = true;
      g.add(trunks, crowns);
    }
    if (trees.length) {
      const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 1, 6), crownGeo = new THREE.IcosahedronGeometry(1, 1);
      const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), trees.length);
      const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0x4f8f46 }), trees.length);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3();
      trees.forEach((t, i) => {
        const r = (t.canopy || 6) / 2, trunkH = Math.max(1.8, r * 0.9);
        M.compose(W(t.x, t.y, trunkH / 2), Q, V.set(1, trunkH, 1)); trunks.setMatrixAt(i, M);
        M.compose(W(t.x, t.y, trunkH + r * 0.7), Q, V.set(r, r * 0.85, r)); crowns.setMatrixAt(i, M);
      });
      trunks.castShadow = crowns.castShadow = true;
      g.add(trunks, crowns);
    }
  }

  setMasses(masses, sel, opts = {}) {
    this.masses = masses; this.sel = sel; this.preview = !!opts.preview; this.bad = opts.bad || new Set();
    this.rebuild();
  }
  rebuild() {
    this.showFaceHover?.(null);
    const g = this.gMass;
    g.traverse((o) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear();
    for (const m of this.masses) {
      const isSel = m.id === this.sel, bad = this.bad.has(m.id);
      const col = new THREE.Color(USES[m.use]?.color ?? 0xcccccc);
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, metalness: 0, emissive: isSel ? new THREE.Color(0x203060) : 0x000000, emissiveIntensity: isSel ? 0.6 : 0 });
      if (this.overlayOn) { mat.color.set(0xf0f0f0); }
      else if (!m.details && FACADES[m.use]) mat.color.lerp(new THREE.Color(0xffffff), 0.5);      // the use colour stays readable, the building looks like one
      const clip = this.clipH != null ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), this.clipH)] : null;
      mat.clippingPlanes = clip; mat.side = clip ? THREE.DoubleSide : THREE.FrontSide;
      const h = bodyHeight(m);
      if(m.details || hasFacadeStudy(m)) {
        mat.dispose();
        const x=this.design?.masses.find(x=>x.m.id===m.id);
        g.add(detailedBuilding(m,x?.floorData||x?.layout,clip,isSel));
        continue;
      }
      for (const s of m.shapes) {
        const geo = new THREE.ExtrudeGeometry(shapeOf(s), { depth: h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, mat); mesh.position.y = m.base; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.mass = m.id;
        g.add(mesh);
        const seg = [];
        const rings = [s.outer, ...(s.holes || [])];
        for (let k = 1; k < m.floors; k++) {
          const y = floorBase(m,k);
          for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; seg.push(W(a[0], a[1], y), W(b[0], b[1], y)); }
        }
        if (!this.overlayOn) g.add(...conceptFacade(m, rings, clip, isSel));
        const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, clippingPlanes: clip }));
        g.add(lines);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: bad ? 0xff2d20 : isSel ? 0x1d4ed8 : 0x40454f, transparent: !bad && !isSel, opacity: bad || isSel ? 1 : 0.55, clippingPlanes: clip }));
        edges.position.y = m.base; g.add(edges);
      }
      const sg = m.details?.structural_grid;
      if (sg && sg.columns && sg.columns.length) {
        const colMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.2, clippingPlanes: clip });
        const h = Math.max(3.2, massTop(m) - m.base);
        for (const colRing of sg.columns) {
          const colShape = new THREE.Shape();
          colRing.forEach((pt, idx) => {
            if (idx === 0) colShape.moveTo(pt[0], pt[1]);
            else colShape.lineTo(pt[0], pt[1]);
          });
          colShape.closePath();
          const colGeo = new THREE.ExtrudeGeometry(colShape, { depth: h, bevelEnabled: false });
          colGeo.rotateX(-Math.PI / 2);
          const colMesh = new THREE.Mesh(colGeo, colMat);
          colMesh.position.y = m.base;
          g.add(colMesh);
        }
      }
      if (sg && sg.axes && sg.axes.length) {
        const gridPts = [];
        for (const ax of sg.axes) {
          if (ax.pts && ax.pts.length >= 2) {
            gridPts.push(W(ax.pts[0][0], ax.pts[0][1], m.base + 0.12), W(ax.pts[1][0], ax.pts[1][1], m.base + 0.12));
          }
        }
        if (gridPts.length) {
          const axisLines = new THREE.LineSegments(
            new THREE.BufferGeometry().setFromPoints(gridPts),
            new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.75, clippingPlanes: clip })
          );
          g.add(axisLines);
        }
      }
    }
    const parking=this.design?.parking?.surface;
    for(const route of parking?.pedestrianRoutes||[])for(const s of route.region){const geo=new THREE.ShapeGeometry(shapeOf(s));geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:route.passed?0x91c9a4:0xe9b091}));mesh.position.y=.12;g.add(mesh);}
    for(const entry of parking?.entries||(parking?.entry?[parking.entry]:[])){const points=entry.points.map(p=>W(p[0],p[1],.14));g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:entry.valid?0x188655:0xc0392b})));}
    if(parking?.bays.length){for(const [i,s]of parking.bays.entries()){const tag=parking.bayTags?.[i]?.kind;if(tag==='accessible'||tag==='ev'){const geo=new THREE.ShapeGeometry(shapeOf(s));geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:tag==='accessible'?0xb8d7f4:0xcde9d1}));mesh.position.y=.06;g.add(mesh);}}for(const s of parking.accessAisles||[]){const geo=new THREE.ShapeGeometry(shapeOf(s));geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:0xdcecf9}));mesh.position.y=.06;g.add(mesh);}for(const island of parking.islands||[]){const geometry=new THREE.ShapeGeometry(shapeOf(island));geometry.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color:0xbfd4a0}));mesh.position.y=.06;g.add(mesh);}const points=[];for(const shape of [...parking.bays,...parking.aisles])for(const ring of [shape.outer,...(shape.holes||[])])for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];points.push(W(a[0],a[1],.08),W(b[0],b[1],.08));}g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0x397c96})));}
    this.buildHandles();
    this.need = true;
  }

  buildHandles() {
    const g = this.gHandles; g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); g.clear();
    if(this.scopeSelection)return;
    const m = this.masses.find((x) => x.id === this.sel);
    if (!m && this.selPlot && this.tool === 'select' && !this.preview && this.plotRing?.length >= 3) { this.buildPlotHandles(); return; }
    if (!m || this.tool !== 'select' || this.preview) return;
    const sz = Math.max(1.3, Math.min(4.5, this.span * 0.02));
    this.hs = sz;
    const c = P.regionCentroid(m.shapes);
    const up = new THREE.Mesh(new THREE.ConeGeometry(sz * 1.1, sz * 3, 24), new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false }));
    up.position.copy(W(c[0], c[1], massTop(m) + sz * 2)); up.renderOrder = 20; up.userData.h = { kind: 'height', base: 0xffb020 };
    g.add(up);
    if(m.pathDefinition){this.buildPathHandles(m,sz);return;}
    if (m.shapes.length !== 1) return;
    const r = m.outline?.points || m.shapes[0].outer, mid = m.base + Math.min((massTop(m) - m.base) / 2, 1.5 * sz + 1.5);
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 3) continue;
      const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(sz * 0.75, sz * 2, 18), new THREE.MeshBasicMaterial({ color: 0x2f80ed, depthTest: false }));
      const path=edgePath(a,b,m.outline?.bows[i]||0), cp=path.at(path.length/2).p;
      cone.position.copy(W(cp[0]+nx*sz*1.5,cp[1]+ny*sz*1.5,mid));
      if(m.outline) {
        const curve=new THREE.Mesh(new THREE.SphereGeometry(sz*.48,14,10),new THREE.MeshBasicMaterial({color:0xd94bd6,depthTest:false}));
        curve.position.copy(W(cp[0],cp[1],mid));curve.renderOrder=22;curve.userData.h={kind:'curve',edge:i,base:0xd94bd6};g.add(curve);
      }
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, -ny));
      cone.renderOrder = 20; cone.userData.h = { kind: 'face', edge: i, n: [nx, ny], base: 0x2f80ed };
      g.add(cone);
    }
    // corner handles: drag a single corner
    r.forEach((p, i) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(sz * 0.55, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
      s.position.copy(W(p[0], p[1], m.base + 0.2)); s.renderOrder = 21; s.userData.h = { kind: 'vertex', i, base: 0xffffff };
      g.add(s);
    });
  }

  buildPathHandles(m,sz) {
    const def=m.pathDefinition,points=def.points,g=this.gHandles;
    const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p=>W(...p,m.base+.2))),new THREE.LineBasicMaterial({color:0x8a3697,depthTest:false}));
    guide.renderOrder=20;guide.userData.h={kind:'guide',base:0x8a3697};guide.raycast=()=>{};g.add(guide);
    points.forEach((p,i)=>{const dot=new THREE.Mesh(new THREE.SphereGeometry(sz*.55,14,10),new THREE.MeshBasicMaterial({color:0xffffff,depthTest:false}));dot.position.copy(W(...p,m.base+.2));dot.renderOrder=22;dot.userData.h={kind:'pathpoint',i,base:0xffffff};g.add(dot);});
    let index=0,longest=0;
    for(let i=0;i<points.length-1;i++){const l=Math.hypot(points[i+1][0]-points[i][0],points[i+1][1]-points[i][1]);if(l>longest){longest=l;index=i;}}
    const a=points[index],b=points[index+1],sign=def.alignment==='right'?-1:1,n=[-(b[1]-a[1])/longest*sign,(b[0]-a[0])/longest*sign],factor=def.alignment==='center'?2:1;
    const dot=new THREE.Mesh(new THREE.SphereGeometry(sz*.55,14,10),new THREE.MeshBasicMaterial({color:0xd94bd6,depthTest:false}));
    dot.position.copy(W((a[0]+b[0])/2+n[0]*def.width/factor,(a[1]+b[1])/2+n[1]*def.width/factor,m.base+1.2));dot.renderOrder=23;dot.userData.h={kind:'pathwidth',n,factor,base:0xd94bd6};g.add(dot);
  }

  // ----------------------------------------------------------- unit floor plates (for "show homes")
  setUnits(list) {
    const g = this.gUnits; g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); g.clear();
    for (const it of list || []) {
      const geo = new THREE.ShapeGeometry(shapeOf(it.shape)); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: it.selected?0x5a96ef:it.color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
      if(it.scope)m.userData.scope=it.scope;
      m.position.y = it.h; g.add(m);
      g.add(ringFor(it.shape.outer, it.h + 0.02, it.highlight?0x006cff:0x333333));
    }
    this.need = true;
  }

  // ----------------------------------------------------------- analysis overlay
  /** Render a translucent 3D legal zoning envelope wireframe cage (vertical setback prism or stepped sky-exposure plane). */
  setZoningEnvelope(env, visible) {
    const g = this.gEnvelope;
    g.traverse((o) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear();
    this.envelopeOn = !!(visible && env?.slices?.length >= 2);
    if (!this.envelopeOn) { this.need = true; return; }

    const wallMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false });
    const wireMat = new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.85 });
    const sliceMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });

    // Horizontal contour rings for each envelope slice
    env.slices.forEach((sl, idx) => {
      const mat = idx === 0 || idx === env.slices.length - 1 ? wireMat : sliceMat;
      for (const sh of sl.region) {
        const pts = sh.outer.map((p) => W(p[0], p[1], sl.z));
        if (pts.length >= 3) {
          pts.push(pts[0].clone());
          g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
        }
        for (const h of sh.holes || []) {
          const hp = h.map((p) => W(p[0], p[1], sl.z));
          if (hp.length >= 3) {
            hp.push(hp[0].clone());
            g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(hp), sliceMat));
          }
        }
      }
    });

    // Translucent walls + vertical corner ribs between consecutive slices
    for (let sIdx = 0; sIdx < env.slices.length - 1; sIdx++) {
      const a = env.slices[sIdx], b = env.slices[sIdx + 1];
      const dz = b.z - a.z;
      if (dz < 0.05) continue;
      if (!env.skyPlane || sIdx === 0 && a.region === b.region) {
        // Pure vertical prism between slice a and slice b
        for (const sh of a.region) {
          const r = sh.outer;
          const pos = [], ribPts = [];
          for (let i = 0; i < r.length; i++) {
            const p0 = r[i], p1 = r[(i + 1) % r.length];
            const v00 = W(p0[0], p0[1], a.z), v10 = W(p1[0], p1[1], a.z);
            const v11 = W(p1[0], p1[1], b.z), v01 = W(p0[0], p0[1], b.z);
            pos.push(v00.x, v00.y, v00.z, v10.x, v10.y, v10.z, v11.x, v11.y, v11.z, v00.x, v00.y, v00.z, v11.x, v11.y, v11.z, v01.x, v01.y, v01.z);
            ribPts.push(v00, v01);
          }
          if (pos.length) {
            const wg = new THREE.BufferGeometry();
            wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            g.add(new THREE.Mesh(wg, wallMat));
          }
          if (ribPts.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ribPts), sliceMat));
        }
      } else {
        // Stepped sky-exposure slice cap (semi-transparent horizontal tier)
        for (const sh of b.region) {
          const cap = new THREE.ShapeGeometry(shapeOf(sh));
          cap.rotateX(-Math.PI / 2);
          const m = new THREE.Mesh(cap, wallMat);
          m.position.y = b.z;
          g.add(m);
        }
      }
    }
    this.need = true;
  }

  setOverlay(obj) {
    const g = this.gOverlay; g.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) o.material.map.dispose(); o.material?.dispose(); }); g.clear();
    this.overlayOn = !!obj;
    if (obj) g.add(obj);
    this.rebuild();
  }

  // ----------------------------------------------------------- camera
  focusRegion(region,h=0) {
    const b=P.bbox(P.regionPts(region));this.orbit.t.copy(W((b.x0+b.x1)/2,(b.y0+b.y1)/2,h));this.orbit.r=Math.max(8,Math.max(b.w,b.h)*2.5);this.place();
  }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.need = true;
  }
  place() {
    const o = this.orbit;
    this.cam.position.copy(o.t).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(o.r, o.ph, o.th)));
    this.cam.lookAt(o.t); this.need = true;
  }
  fit(top) {
    const e = this.extent;
    const hmax = Math.max(0, ...this.masses.map(massTop));
    this.orbit.t.set((e.x0 + e.x1) / 2, top ? 0 : hmax * 0.38, -(e.y0 + e.y1) / 2);
    this.orbit.r = Math.max(this.span * 2.0, hmax * 2.9, 60) * (this.cam.aspect < 1 ? 1.3 / Math.max(0.5, this.cam.aspect) : 1);
    if (top) { this.orbit.ph = 0.0001; this.orbit.th = 0; } else if (this.orbit.ph < 0.1) { this.orbit.ph = 0.95; this.orbit.th = -0.75; }
    this.place();
  }
  view(kind) {
    if (kind === 'top') return this.fit(true);
    if (this.orbit.ph < 0.1) { this.orbit.ph = 0.95; this.orbit.th = -0.75; }
    if (kind === 'eye') { this.orbit.ph = 1.45; this.orbit.r = this.span * 1.4; }
    this.place();
  }
  render() {
    this.r.render(this.scene, this.cam);
    this.drawLabels();
    if (this.cb.onRender) this.cb.onRender();
  }
  drawLabels() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    let html = '';
    if (this.showLabels !== false) for (const m of this.masses) {
      const c = P.regionCentroid(m.shapes), v = W(c[0], c[1], massTop(m)).project(this.cam);
      if (v.z > 1) continue;
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
      if (x < -60 || y < -30 || x > w + 60 || y > h + 30) continue;
      html += `<div class="vp-label ${m.id === this.sel ? 'sel' : ''}" style="left:${x}px;top:${y - 8}px">${m.floors}F</div>`;
    }
    this.labelsEl.innerHTML = html;
  }
  snapshot(w = 480, h = 300, type = 'image/jpeg') {
    const ow = this.host.clientWidth, oh = this.host.clientHeight;
    const prevSel = this.sel; this.sel = null; this.rebuild();
    const hidden = [this.gOverlay, this.gHandles, this.gDraft, this.gUnits].map((g) => [g, g.visible]);
    hidden.forEach(([g]) => (g.visible = false));
    const ov = this.overlayOn; this.overlayOn = false; this.rebuild();
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.r.render(this.scene, this.cam);
    hidden.forEach(([g, v]) => (g.visible = v)); this.overlayOn = ov;
    const url = this.canvas.toDataURL(type, 0.85);
    this.sel = prevSel; this.rebuild();
    this.r.setSize(ow, oh, false); this.cam.aspect = ow / oh; this.cam.updateProjectionMatrix(); this.need = true;
    return url;
  }
  toScreen(x, y, h = 0) {
    const v = W(x, y, h).project(this.cam), r = this.canvas.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }

  // ----------------------------------------------------------- tools
  setTool(t) { this.tool = t; this.draft = []; this.cursor = null; this.hint = ''; this.renderDraft(); this.buildHandles(); this.canvas.style.cursor = t === 'select' ? 'default' : 'crosshair'; this.cb.hint?.(); }

  rayAt(ev) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this.cam);
    return this.ray;
  }
  planeHit(ev, y) { const p = new THREE.Vector3(); return this.rayAt(ev).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null; }
  sn(v, step = 0.5) { return this.snap ? Math.round(v / step) * step : Math.round(v * 100) / 100; }

  snapPoint(p) {
    const cand = [];
    const site = this.cb.snapSources?.() || [];
    cand.push(...site);
    this.masses.forEach((m) => m.shapes.forEach((s) => cand.push(...s.outer)));
    cand.push(...this.draft);
    let best = null, bd = Math.max(1.2, this.orbit.r * 0.007);
    for (const q of cand) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; } }
    if (best) return [best[0], best[1], true];
    // right angles to the previous segment
    if (this.draft.length >= 2 && this.snap) {
      const a = this.draft[this.draft.length - 2], b = this.draft[this.draft.length - 1];
      const ux = b[0] - a[0], uy = b[1] - a[1], L = Math.hypot(ux, uy) || 1;
      const vx = p[0] - b[0], vy = p[1] - b[1];
      const along = (vx * ux + vy * uy) / L, across = (vx * -uy + vy * ux) / L;
      if (Math.abs(along) < Math.abs(across) * 0.12) return [b[0] - (uy / L) * this.sn(across), b[1] + (ux / L) * this.sn(across), false, 'perpendicular'];
      if (Math.abs(across) < Math.abs(along) * 0.12) return [b[0] + (ux / L) * this.sn(along), b[1] + (uy / L) * this.sn(along), false, 'in line'];
    }
    return [this.sn(p[0]), this.sn(p[1]), false];
  }

  bindEvents() {
    const el = this.canvas;
    let drag = null;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (ev) => {
      this.host.focus();
      el.setPointerCapture(ev.pointerId);
      const st = { x: ev.clientX, y: ev.clientY, moved: false };
      if ((['draw','rect','path','calibrate','villaline'].includes(this.tool)) && ev.button === 0 && !ev.shiftKey) {
        if (this.tool === 'rect') { const p = this.planeHit(ev, 0); if (p) { const s = this.snapPoint(toPlan(p)); drag = { ...st, kind: 'rect', a: s }; } return; }
        drag = { ...st, kind: 'drawclick' }; return;
      }
      if (ev.button === 0 && !ev.shiftKey && !this.preview) {
        const ray = this.rayAt(ev);
        const hh = this.pickHandle(ray);
        if (hh && hh.object.userData.h.kind.startsWith('plot')) {
          drag = { ...st, kind: hh.object.userData.h.kind === 'plotmid' ? 'plotmid' : 'plotcorner', h: hh.object.userData.h };
          if (!this.beginPlotEdit(drag, ev)) drag = null;
          return;
        }
        if (hh) {
          if (hh.object.userData.h.kind === 'face' && this.faceRangeActive()) { drag = { ...st, kind: 'facerange', h: hh.object.userData.h, p0: hh.point.clone(), dist: 0 }; this.showFaceHover(null); return; }
          drag = { ...st, kind: hh.object.userData.h.kind, h: hh.object.userData.h, p0: hh.point.clone() }; this.begin(drag); return;
        }
        const object=ray.intersectObjects(this.gUnits.children,false).find(hit=>hit.object.userData.scope);
        if(object){drag={...st,kind:'scopepick',scope:object.object.userData.scope};return;}
        const hm = ray.intersectObjects(this.gMass.children, true).find(hit=>hit.object.userData.mass);
        if (hm) {
          const id = hm.object.userData.mass;
          if (id === this.sel&&!this.scopeSelection) {
            // a wall of the selected building: push or pull that face; the roof: move the building
            const face = this.wallFaceAt(hm);
            if (face && this.faceRangeActive()) { drag = { ...st, kind: 'facerange', h: { kind: 'face', edge: face.edge, n: face.n }, p0: hm.point.clone(), dist: 0 }; this.showFaceHover(null); return; }
            if (face) { drag = { ...st, kind: 'face', h: { kind: 'face', edge: face.edge, n: face.n }, p0: hm.point.clone() }; this.begin(drag); return; }
            drag = { ...st, kind: 'move', p0: hm.point.clone(), y: hm.point.y }; this.begin(drag); return;
          }
          drag = { ...st, kind: 'pick', id }; return;
        }
        const hctx = this.contextMeshes?.length ? ray.intersectObjects(this.contextMeshes, false)[0] : null;
        if (hctx && (ev.ctrlKey || ev.metaKey)) {
          drag = { ...st, kind: 'ctxpick', ctxIdx: hctx.object.userData.ctxIdx }; return;
        }
        const hplot = this.plotMeshes?.length ? ray.intersectObjects(this.plotMeshes, false)[0] : null;
        if (hplot && this.tool === 'select') {
          drag = { ...st, kind: 'plotpick' };
          return;
        }
      }
      drag = { ...st, kind: ev.button === 2 || ev.button === 1 || ev.shiftKey ? 'pan' : 'orbit', o: { ...this.orbit, t: this.orbit.t.clone() } };
    });
    el.addEventListener('pointermove', (ev) => {
      if ((['draw','rect','path','calibrate','villaline'].includes(this.tool)) && !drag) this.drawHover(ev);
      if (!drag) { this.hover(ev); return; }
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.kind === 'plotpick' && drag.moved) {
        drag.kind = 'orbit';
        drag.o = { ...this.orbit, t: this.orbit.t.clone() };
      }
      if (drag.kind === 'orbit') {
        this.orbit.th = drag.o.th - dx * 0.006; this.orbit.ph = Math.max(0.0001, Math.min(1.53, drag.o.ph - dy * 0.006)); this.place();
      } else if (drag.kind === 'pan') {
        const k = this.orbit.r * 0.0015;
        const right = new THREE.Vector3().setFromMatrixColumn(this.cam.matrix, 0); right.y = 0; right.normalize();
        const fwd = new THREE.Vector3().setFromMatrixColumn(this.cam.matrix, 1); fwd.y = 0;
        if (fwd.lengthSq() < 1e-6) fwd.crossVectors(new THREE.Vector3(0, 1, 0), right);
        fwd.normalize();
        this.orbit.t.copy(drag.o.t).addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k); this.place();
      } else if (drag.kind === 'rect') {
        const p = this.planeHit(ev, 0); if (!p) return;
        const b = this.snapPoint(toPlan(p)); drag.b = b;
        this.draft = [drag.a, [b[0], drag.a[1]], b, [drag.a[0], b[1]]]; this.cursor = null; this.renderDraft(true);
        this.hint = `${Math.abs(b[0] - drag.a[0]).toFixed(1)} × ${Math.abs(b[1] - drag.a[1]).toFixed(1)} m`; this.cb.hint?.();
      } else if (drag.kind === 'height') this.dragHeight(ev, drag);
      else if (drag.kind === 'face') this.dragFace(ev, drag);
      else if (drag.kind === 'facerange') this.dragFaceRange(ev, drag);
      else if (drag.kind === 'pathpoint') this.dragPathPoint(ev,drag);
      else if (drag.kind === 'pathwidth') this.dragPathWidth(ev,drag);
      else if (drag.kind === 'curve') this.dragCurve(ev, drag);
      else if (drag.kind === 'vertex') this.dragVertex(ev, drag);
      else if (drag.kind === 'plotcorner' || drag.kind === 'plotmid') this.dragPlotCorner(ev, drag);
      else if (drag.kind === 'move') this.dragMove(ev, drag);
    });
    el.addEventListener('pointerup', (ev) => {
      const d = drag; drag = null;
      if (!d) return;
      if (d.kind === 'drawclick' && !d.moved) this.drawClick(ev);
      else if (d.kind === 'rect') {
        const pts = this.draft; this.draft = []; this.renderDraft();
        if (pts.length === 4 && Math.abs(P.area2(pts)) > 8) { this.cb.addShape?.(P.ccw(pts.map((q) => [q[0], q[1]]))); }
        this.hint = ''; this.cb.hint?.();
      } else if (d.kind === 'plotcorner' || d.kind === 'plotmid') this.endPlotEdit(d);
      else if(d.kind==='scopepick'&&!d.moved){this.cb.selectScope?.(d.scope);}
      else if (d.kind === 'pick' && !d.moved) { this.cb.selectPlot?.(false); this.cb.selectContext?.(null); this.cb.select?.(d.id); }
      else if (d.kind === 'ctxpick' && !d.moved) { this.cb.selectPlot?.(false); this.cb.select?.(null); this.cb.selectContext?.(d.ctxIdx); }
      else if (d.kind === 'plotpick' && !d.moved) { this.cb.select?.(null); this.cb.selectContext?.(null); this.cb.selectPlot?.(true); }
      else if (d.kind === 'orbit' && !d.moved && (this.sel != null || this.selCtx != null || this.selPlot) && this.tool === 'select') { this.cb.select?.(null); this.cb.selectContext?.(null); this.cb.selectPlot?.(false); }
      else if (d.kind === 'facerange') {
        this.showFaceHover(null); this.hint = ''; this.cb.hint?.();
        const r = this.faceRange;
        if (d.moved && r && Math.abs(d.dist) >= 0.1) this.cb.faceRange?.(d.h.edge, r.from, r.through, d.dist);
      }
      else if (['height', 'face', 'move', 'vertex', 'curve', 'pathpoint', 'pathwidth'].includes(d.kind)) { this.hint = ''; this.cb.hint?.(); if (d.moved && d.changed) this.cb.commit?.(); else this.cb.cancel?.(); }
    });
    el.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const k = ev.deltaY > 0 ? 1.12 : 1 / 1.12;
      const p = this.planeHit(ev, 0);
      if (p && k < 1) this.orbit.t.lerp(p, 0.12);
      this.orbit.r = Math.max(6, Math.min(8000, this.orbit.r * k)); this.place();
    }, { passive: false });
    el.addEventListener('dblclick', () => { if (['draw','path','villaline'].includes(this.tool)) this.finishDraft(); });
  }

  /** Plot corners (drag to move, Alt+click to delete) and edge middles (drag or click to add a corner). */
  buildPlotHandles() {
    const g = this.gHandles, r = this.plotRing;
    const sz = Math.max(1.1, Math.min(4, this.span * 0.016));
    this.hs = sz;
    const ccw = P.area2(r) >= 0, n = r.length;
    r.forEach((p, i) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(sz * 0.6, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
      s.position.copy(W(p[0], p[1], 0.3)); s.renderOrder = 22; s.userData.h = { kind: 'plotcorner', i: ccw ? i : (n - 1 - i), base: 0xffffff };
      g.add(s);
    });
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 3) continue;
      const s = new THREE.Mesh(new THREE.SphereGeometry(sz * 0.42, 12, 8), new THREE.MeshBasicMaterial({ color: 0x22a06b, depthTest: false }));
      s.position.copy(W((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.3)); s.renderOrder = 21;
      s.userData.h = { kind: 'plotmid', edge: ccw ? i : ((n - 2 - i + n) % n), base: 0x22a06b };
      g.add(s);
    }
    this.need = true;
  }
  beginPlotEdit(d, ev) {
    const ring = this.cb.plotForEdit?.(); if (!ring) return false;
    d.origPlot = ring; d.fronts = this.cb.plotFronts?.() || []; d.edgeSetbacks = this.cb.plotEdgeSetbacks?.() || {};
    if (d.h.kind === 'plotcorner' && (ev.altKey || ev.ctrlKey || ev.metaKey)) {
      try { const out = deletePlotCorner(ring, d.h.i, d.fronts, d.edgeSetbacks); this.cb.plotEdited?.(out.ring, out.frontEdges, `Corner ${d.h.i + 1} deleted`, out.edgeSetbacks); }
      catch (e) { this.live(e.message); }
      return false;
    }
    if (d.h.kind === 'plotmid') {
      try { const out = addPlotCorner(ring, d.h.edge, d.fronts, null, d.edgeSetbacks); d.plot = out.ring; d.newFronts = out.frontEdges; d.newEdgeSetbacks = out.edgeSetbacks; d.i = d.h.edge + 1; d.changed = true; }
      catch (e) { this.live(e.message); return false; }
    } else { d.plot = ring; d.newFronts = d.fronts; d.newEdgeSetbacks = d.edgeSetbacks; d.i = d.h.i; }
    this.draft = d.plot.map((q) => q.slice()); this.renderDraft(true);
    return true;
  }
  dragPlotCorner(ev, d) {
    const p = this.planeHit(ev, 0); if (!p) return;
    const s = this.snapPoint(toPlan(p));
    try { d.plot = movePlotCorner(d.plot, d.i, [s[0], s[1]]); } catch (e) { this.live(e.message); return; }
    d.changed = true;
    this.draft = d.plot.map((q) => q.slice()); this.renderDraft(true);
    this.live(`Corner ${d.i + 1} at ${s[0].toFixed(2)}, ${s[1].toFixed(2)} m · plot ${Math.round(P.ringArea(d.plot))} m²${s[2] ? ' (snapped)' : ''}`);
  }
  endPlotEdit(d) {
    this.draft = []; this.renderDraft(); this.hint = ''; this.cb.hint?.();
    if (d.changed) this.cb.plotEdited?.(d.plot, d.newFronts, d.h.kind === 'plotmid' ? `Corner added on edge ${d.h.edge + 1}` : `Corner ${d.i + 1} moved`, d.newEdgeSetbacks);
  }

  pickHandle(ray) {
    // Handles draw without depth testing: pick the visually topmost handle first as well.
    return ray.intersectObjects(this.gHandles.children,false).sort((a,b)=>b.object.renderOrder-a.object.renderOrder||a.distance-b.distance)[0];
  }

  hover(ev) {
    const ray = this.rayAt(ev);
    const hh = this.pickHandle(ray);
    this.gHandles.children.forEach((o) => { const want = o === hh?.object ? 0xff4fd8 : o.userData.h.base; if (o.material.color.getHex() !== want) { o.material.color.setHex(want); this.need = true; } });
    const hctx = (!hh && this.tool === 'select' && this.contextMeshes?.length) ? ray.intersectObjects(this.contextMeshes, false)[0] : null;
    const nextHoverCtx = hctx ? hctx.object.userData.ctxIdx : null;
    if (nextHoverCtx !== this.hoverCtx) {
      this.hoverCtx = nextHoverCtx;
      if (this.contextMeshes && this.ctxMats) {
        this.contextMeshes.forEach((m) => {
          const isSel = m.userData.ctxIdx === this.selCtx;
          const isHov = m.userData.ctxIdx === this.hoverCtx;
          m.material = isSel ? this.ctxMats.sel : (isHov ? this.ctxMats.hover : this.ctxMats.base);
        });
        this.need = true;
      }
    }
    this.cb.hoverContext?.(hctx ? { ctxIdx: hctx.object.userData.ctxIdx, bd: hctx.object.userData.bd, x: ev.clientX, y: ev.clientY } : null);
    // the wall under the pointer on the selected building: highlight it, it can be pushed or pulled directly
    let face = null;
    if (!hh && this.tool === 'select' && !this.preview && !this.scopeSelection && this.sel != null) {
      const hm = ray.intersectObjects(this.gMass.children, true).find((hit) => hit.object.userData.mass);
      if (hm && hm.object.userData.mass === this.sel) face = this.wallFaceAt(hm);
    }
    this.showFaceHover(face);
    if (this.tool === 'select') this.canvas.style.cursor = hh ? 'grab' : face ? 'move' : (hctx ? 'pointer' : 'default');
    const fr = face && this.faceRangeActive() ? this.faceRange : null;
    const hint = face ? `Drag this face to push or pull it${fr ? ` on floors ${fr.from + 1}–${fr.through + 1}` : ''} · drag the roof to move the building` : '';
    if (hint !== (this.faceHint || '')) { this.faceHint = hint; this.hint = hint; this.cb.hint?.(); }
  }

  /** Floors the face push/pull applies to: null = the whole building, or {from, through} (0 = ground, inclusive). */
  setFaceRange(range) { this.faceRange = range && Number.isInteger(range.from) && Number.isInteger(range.through) ? { from: range.from, through: range.through } : null; this.faceHoverKey = null; this.showFaceHover(null); }
  faceRangeActive() {
    const m = this.selected(), r = this.faceRange;
    return !!(m && r && r.from >= 0 && r.through >= r.from && r.through < m.floors && !(r.from === 0 && r.through === m.floors - 1));
  }
  /** A face drag on a floor range: nothing changes until release; the blue panel shows where the face will be. */
  dragFaceRange(ev, d) {
    const m = this.selected(); if (!m) return;
    const p = this.planeHit(ev, d.p0.y); if (!p) return;
    const [nx, ny] = d.h.n, r = this.faceRange;
    d.dist = this.sn((p.x - d.p0.x) * nx + (-p.z + d.p0.z) * ny);
    const o = m.outline?.points || m.shapes[0].outer, i = d.h.edge;
    this.faceHoverKey = null;
    this.showFaceHover({ edge: i, n: d.h.n, a: o[i], b: o[(i + 1) % o.length] }, d.dist);
    this.live(`Face ${d.dist >= 0 ? '+' : ''}${d.dist.toFixed(2)} m on floors ${r.from + 1}–${r.through + 1} · release to apply`);
  }

  /** The wall face of the selected building under a ray hit: {edge, n, a, b}, or null on the roof or a shape that has no editable faces. */
  wallFaceAt(hit) {
    const m = this.selected();
    if (!m || m.pathDefinition || m.shapes.length !== 1 || !hit.face) return null;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (Math.abs(n.y) > 0.5) return null; // roof or floor: not a wall
    const r = m.outline?.points || m.shapes[0].outer, q = toPlan(hit.point);
    let best = null;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.5) continue;
      const d = P.segDist(q, a, b);
      if (!best || d < best.d) best = { d, edge: i, a, b, n: [(b[1] - a[1]) / L, -(b[0] - a[0]) / L] };
    }
    if (!best || best.d > 3) return null; // balconies and other parts that stand off the wall line are not a face
    // the hit must face the same way as the wall (not the inside of a courtyard notch behind it)
    return n.x * best.n[0] + -n.z * best.n[1] > 0.3 ? best : null;
  }

  showFaceHover(face, shift = 0) {
    const key = face ? `${this.sel}:${face.edge}:${shift}` : '';
    if (key === (this.faceHoverKey || '')) return;
    this.faceHoverKey = key;
    if (this.faceHoverMesh) { this.scene.remove(this.faceHoverMesh); this.faceHoverMesh.geometry.dispose(); this.faceHoverMesh.material.dispose(); this.faceHoverMesh = null; }
    const m = face && this.selected();
    if (m) {
      const rng = this.faceRangeActive() ? this.faceRange : null;
      const top = rng ? floorBase(m, rng.through + 1) : massTop(m), base = rng ? floorBase(m, rng.from) : (m.base || 0), off = 0.12 + shift, [nx, ny] = face.n;
      const pts = [[face.a, base], [face.b, base], [face.b, top], [face.a, top]].map(([p, h]) => W(p[0] + nx * off, p[1] + ny * off, h));
      const geo = new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]]);
      this.faceHoverMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2f80ed, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthTest: false }));
      this.faceHoverMesh.renderOrder = 19;
      this.scene.add(this.faceHoverMesh);
    }
    this.need = true;
  }

  selected() { return this.masses.find((m) => m.id === this.sel); }
  begin(d) {
    const m = this.selected();
    this.showFaceHover?.(null); this.faceHint = '';
    d.orig = JSON.parse(JSON.stringify(m));
    d.riders = (d.kind==='move'?this.cb.moveCompanions?.(m):null) || this.cb.riders?.(m) || [];
    d.ridersOrig = d.riders.map((r) => structuredClone(r));
    if(d.h && m.outline) this.cb.controlEdge?.(d.h.edge ?? d.h.i);
    this.cb.beginEdit?.();
  }
  live(text) { this.hint = text; this.cb.hint?.(); this.cb.live?.(); }

  dragHeight(ev, d) {
    const m = this.selected(); if (!m) return;
    const n = new THREE.Vector3().subVectors(this.cam.position, d.p0); n.y = 0; if (n.lengthSq() < 1e-6) n.set(0, 0, 1); n.normalize();
    const p = new THREE.Vector3();
    if (!this.rayAt(ev).ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, d.p0), p)) return;
    const fl = Math.max(1, Math.min(250, Math.round(d.orig.floors + (p.y - d.p0.y) / m.ftf)));
    if (fl !== m.floors) {
      m.floors = fl;
      if(d.orig.floorOverrides)m.floorOverrides=structuredClone(d.orig.floorOverrides);
      d.changed = true;
    }
    this.live(`${m.floors} storeys · top ${(massTop(m)).toFixed(1)} m`);
  }
  dragFace(ev, d) {
    const m = this.selected(); if (!m) return;
    const p = this.planeHit(ev, d.p0.y); if (!p) return;
    const [nx, ny] = d.h.n;
    const dist = this.sn((p.x - d.p0.x) * nx + (-p.z + d.p0.z) * ny);
    const o = d.orig.outline?.points || d.orig.shapes[0].outer, i = d.h.edge, j = (i + 1) % o.length;
    const r = o.map((q) => q.slice());
    r[i] = [o[i][0] + nx * dist, o[i][1] + ny * dist]; r[j] = [o[j][0] + nx * dist, o[j][1] + ny * dist];
    const holes = d.orig.shapes[0].holes || [];
    if (P.area2(r) < 4 || !P.isSimple(r) || holes.some((h) => h.some((q) => !P.inRing(q, r)))) { this.live('Cannot push further'); return; }
    if(d.orig.outline) {try{setOutline(m,{points:r,bows:d.orig.outline.bows});}catch(e){this.live(e.message);return;}}
    else m.shapes[0].outer=r;
    delete m.footprintPreset;
    d.changed = true;
    this.live(`Face ${dist >= 0 ? '+' : ''}${dist.toFixed(2)} m · footprint ${Math.round(P.regionArea(m.shapes))} m²`);
  }
  dragVertex(ev, d) {
    const m = this.selected(); if (!m) return;
    const p = this.planeHit(ev, m.base + 0.2); if (!p) return;
    const s = this.snapPoint(toPlan(p));
    const r = (d.orig.outline?.points || d.orig.shapes[0].outer).map((q) => q.slice());
    r[d.h.i] = [s[0], s[1]];
    const holes = d.orig.shapes[0].holes || [];
    if (P.area2(r) < 4 || !P.isSimple(r) || holes.some((h) => h.some((q) => !P.inRing(q, r)))) { this.live('That corner would fold the outline or cross a courtyard'); return; }
    if(d.orig.outline) {try{setOutline(m,{points:r,bows:d.orig.outline.bows});}catch(e){this.live(e.message);return;}}
    else m.shapes[0].outer=r;
    delete m.footprintPreset;
    d.changed = true;
    this.live(`Corner at ${s[0].toFixed(1)}, ${s[1].toFixed(1)} m${s[2] ? ' (snapped)' : ''}`);
  }
  dragPathPoint(ev,d) {
    const m=this.selected(),p=this.planeHit(ev,m?.base+.2);if(!m||!p)return;
    const point=this.snapPoint(toPlan(p)),def=structuredClone(d.orig.pathDefinition);def.points[d.h.i]=point.slice(0,2);
    try{applyBuildingPath(m,def);}catch(e){this.live(e.message);return;}
    d.changed=true;this.live(`Path point ${d.h.i+1} · ${Math.round(P.regionArea(m.shapes))} m²`);
  }
  dragPathWidth(ev,d) {
    const m=this.selected(),p=this.planeHit(ev,d.p0.y);if(!m||!p)return;
    const distance=(p.x-d.p0.x)*d.h.n[0]+(-p.z+d.p0.z)*d.h.n[1],def=structuredClone(d.orig.pathDefinition);
    def.width=Math.round(Math.max(2,Math.min(100,def.width+this.sn(distance)*d.h.factor))*100)/100;
    try{applyBuildingPath(m,def);}catch(e){this.live(e.message);return;}
    d.changed=true;this.live(`Path width ${def.width.toFixed(2)} m · ${Math.round(P.regionArea(m.shapes))} m²`);
  }
  dragCurve(ev,d) {
    const m=this.selected(),p=this.planeHit(ev,d.p0.y);if(!m||!p)return;
    const outline=editableOutline(d.orig),i=d.h.edge,path=edgePath(outline.points[i],outline.points[(i+1)%outline.points.length],outline.bows[i]);
    const delta=(p.x-d.p0.x)*path.normal[0]+(-p.z+d.p0.z)*path.normal[1];
    outline.bows[i]=Math.round((path.bow+this.sn(delta)) *100)/100;
    try{setOutline(m,outline);}catch(e){this.live(e.message);return;}
    d.changed=true;this.live(`Edge ${i+1} · curve bow ${outline.bows[i].toFixed(2)} m · footprint ${Math.round(P.regionArea(m.shapes))} m²`);
  }
  dragMove(ev, d) {
    const m = this.selected(); if (!m) return;
    const p = this.planeHit(ev, d.y); if (!p) return;
    const dx = this.sn(p.x - d.p0.x), dy = this.sn(-(p.z - d.p0.z));
    const f = (q) => [q[0] + dx, q[1] + dy];
    if(d.orig.corePlan)m.corePlan=structuredClone(d.orig.corePlan);
    if(d.orig.templatePlacement)m.templatePlacement=structuredClone(d.orig.templatePlacement);m.shapes=structuredClone(d.orig.shapes);if(d.orig.outline)m.outline=structuredClone(d.orig.outline);if(d.orig.footprintPreset)m.footprintPreset=structuredClone(d.orig.footprintPreset);if(d.orig.pathDefinition)m.pathDefinition=structuredClone(d.orig.pathDefinition);transformBuilding(m,f);
    d.riders.forEach((r,k)=>{if(d.ridersOrig[k].templatePlacement)r.templatePlacement=structuredClone(d.ridersOrig[k].templatePlacement);r.shapes=structuredClone(d.ridersOrig[k].shapes);if(d.ridersOrig[k].corePlan)r.corePlan=structuredClone(d.ridersOrig[k].corePlan);if(d.ridersOrig[k].outline)r.outline=structuredClone(d.ridersOrig[k].outline);if(d.ridersOrig[k].footprintPreset)r.footprintPreset=structuredClone(d.ridersOrig[k].footprintPreset);if(d.ridersOrig[k].pathDefinition)r.pathDefinition=structuredClone(d.ridersOrig[k].pathDefinition);transformBuilding(r,f);});
    d.changed = dx !== 0 || dy !== 0;
    this.live(`Move ${dx.toFixed(1)} m, ${dy.toFixed(1)} m`);
  }

  drawingElevation(){return this.tool==='path'?(this.cb.pathSettings?.().elevation||0):0;}
  drawHover(ev) {
    const p = this.planeHit(ev, this.drawingElevation()); if (!p) return;
    if (this.tool === 'calibrate') {
      const q = toPlan(p);
      const pt = [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100];
      this.cursor = pt; this.renderDraft();
      const first = this.draft[0];
      this.hint = first
        ? `Measured ${Math.hypot(pt[0] - first[0], pt[1] - first[1]).toFixed(2)} m — click second reference point (Esc to cancel)`
        : 'Click first reference point on the site image (e.g. start of scale bar or known edge)';
      this.cb.hint?.();
      return;
    }
    const s = this.snapPoint(toPlan(p));
    this.cursor = s; this.renderDraft();
    if (['draw','path','villaline'].includes(this.tool)) {
      const last = this.draft[this.draft.length - 1];
      this.hint = this.draft.length ? `${Math.hypot(s[0] - last[0], s[1] - last[1]).toFixed(1)} m${s[3] ? ' · ' + s[3] : s[2] ? ' · corner' : ''} — click the first point or press Enter to finish` : 'Click the first corner of the footprint';
    } else this.hint = 'Drag a rectangle on the ground';
    if(this.tool==='path')this.hint=this.pathError||`${this.draft.length} points · width ${this.cb.pathSettings().width} m${this.cb.pathSettings().offset ? ` · offset ${this.cb.pathSettings().offset} m` : ''} · click turns, Enter to finish · Backspace removes last point`;
    if(this.tool==='villaline')this.hint=`${this.draft.length} points · click along road/frontage line, Enter or double-click to place villas · Esc cancels`;
    this.cb.hint?.();
  }
  renderDraft(closed) {
    const g = this.gDraft; g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); g.clear();
    const pts = this.draft.slice(); if (this.cursor && ['draw','path','calibrate','villaline'].includes(this.tool) && (this.tool!=='path'&&this.tool!=='villaline'||!pts.length||Math.hypot(this.cursor[0]-pts.at(-1)[0],this.cursor[1]-pts.at(-1)[1])>.001)) pts.push(this.cursor);
    this.pathError='';
    if(this.tool==='path'&&pts.length>=2) {
      try {
        const region=pathFootprint({...this.cb.pathSettings(),points:pts.map(p=>p.slice(0,2))});
        const mesh=new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(region[0])),new THREE.MeshBasicMaterial({color:0x9a46ca,transparent:true,opacity:.35,side:THREE.DoubleSide,depthTest:false}));
        mesh.geometry.rotateX(-Math.PI/2);mesh.position.y=this.drawingElevation()+.1;mesh.renderOrder=29;g.add(mesh);
      }catch(e){this.pathError=e.message;}
    }
    if (this.tool === 'villaline' && pts.length >= 2 && this.cb.previewVillaLine) {
      try {
        const prev = this.cb.previewVillaLine(pts.map((p) => p.slice(0, 2)));
        for (const m of prev?.masses || []) {
          for (const sh of m.shapes || []) {
            const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(sh)), new THREE.MeshBasicMaterial({ color: 0x0d9488, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthTest: false }));
            mesh.geometry.rotateX(-Math.PI / 2); mesh.position.y = 0.14; mesh.renderOrder = 29; g.add(mesh);
          }
        }
      } catch (_) {}
    }
    if (closed && pts.length) pts.push(pts[0]);
    const stroke = this.tool === 'calibrate' ? 0x06b6d4 : this.tool === 'villaline' ? 0x0d9488 : 0xff2fb9;
    if (pts.length) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => W(p[0], p[1], this.drawingElevation()+0.2))), new THREE.LineBasicMaterial({ color: stroke, depthTest: false }));
      line.renderOrder = 30; g.add(line);
      pts.forEach((p, k) => { const s = new THREE.Mesh(new THREE.SphereGeometry(k === 0 ? 0.9 : 0.55, 12, 8), new THREE.MeshBasicMaterial({ color: k === 0 ? 0x111111 : stroke, depthTest: false })); s.position.copy(W(p[0], p[1], this.drawingElevation()+0.2)); s.renderOrder = 31; g.add(s); });
    } else if (this.cursor) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color: stroke, depthTest: false })); s.position.copy(W(this.cursor[0], this.cursor[1], this.drawingElevation()+0.2)); s.renderOrder = 31; g.add(s);
    }
    this.need = true;
  }
  drawClick(ev) {
    const p = this.planeHit(ev, this.drawingElevation()); if (!p) return;
    if (this.tool === 'calibrate') {
      const q = toPlan(p);
      const pt = [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100];
      if (!this.draft.length) {
        this.draft = [pt];
        this.renderDraft();
        this.hint = 'First point set — click second reference point on the site image';
        this.cb.hint?.();
        return;
      }
      const ptA = this.draft[0];
      if (Math.hypot(pt[0] - ptA[0], pt[1] - ptA[1]) < 0.05) return;
      this.draft = []; this.cursor = null; this.hint = ''; this.renderDraft(); this.cb.hint?.();
      this.cb.underlayCalibrate?.(ptA, pt);
      return;
    }
    const s = this.snapPoint(toPlan(p)), f = this.draft[0];
    if (this.tool==='draw' && f && this.draft.length >= 3 && Math.hypot(s[0] - f[0], s[1] - f[1]) < 0.05) { this.finishDraft(); return; }
    const last = this.draft[this.draft.length - 1];
    if (last && Math.hypot(s[0] - last[0], s[1] - last[1]) < (['path','villaline'].includes(this.tool)?1:.3)) return;
    this.draft.push([s[0], s[1]]); this.renderDraft();
  }
  finishDraft() {
    if(this.tool==='path'){
      const settings=this.cb.pathSettings(),definition={points:this.draft.map(p=>p.slice()),width:settings.width,alignment:settings.alignment,offset:settings.offset||0};
      if(!settings.free){try{pathFootprint(definition);}catch(e){this.hint=e.message;this.cb.hint?.();return;}} // free: tree points, not a building path
      if(this.cb.addPath?.(definition,settings.elevation)===false)return;
      this.draft=[];this.cursor=null;this.hint='';this.renderDraft();this.cb.hint?.();return;
    }
    if (this.tool === 'villaline') {
      if (this.draft.length < 2) { this.hint = 'Click at least 2 points along the villa line'; this.cb.hint?.(); return; }
      const pts = this.draft.map((p) => p.slice());
      this.draft = []; this.cursor = null; this.hint = ''; this.renderDraft(); this.cb.hint?.();
      this.cb.addVillaLine?.(pts);
      return;
    }
    if (this.draft.length < 3) { this.hint = 'A footprint needs at least 3 corners'; this.cb.hint?.(); return; }
    const r = P.ccw(this.draft.map((q) => q.slice()));
    this.draft = []; this.cursor = null; this.renderDraft();
    if (!P.isSimple(r) || Math.abs(P.area2(r)) < 4) { this.hint = 'The outline crosses itself; try again'; this.cb.hint?.(); return; }
    this.cb.addShape?.(r);
  }
  cancelDraft() { const had=this.draft.length>0;this.draft=[];this.cursor=null;this.hint='';this.renderDraft();this.cb.hint?.();return had; }

}

export function shapeOf(s) {
  const sh = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1])));
  (s.holes || []).forEach((h) => sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1])))));
  return sh;
}
function ring(r, h, color, dashed) {
  const pts = r.map((p) => W(p[0], p[1], h)); pts.push(pts[0].clone());
  const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 1.6, gapSize: 1 }) : new THREE.LineBasicMaterial({ color });
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
  if (dashed) l.computeLineDistances();
  return l;
}
const ringFor = ring;
