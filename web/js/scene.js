import { pathFootprint, applyBuildingPath } from './building-path.js';
import { editableOutline, edgePath, setOutline, transformBuilding } from './curves.js';
import { detailedBuilding } from './building-view.js';
import { hasFacadeStudy } from './facade-study.js';
import { floorBase, bodyHeight, roofFaces, shapeRoofLights, facadeFloors, floorIndex } from './parametric.js';
import { hasRoofShape, ROOF_DEFAULTS } from './roof-shapes.js';
import { houseRoof } from './villa-plan.js';
import { gardenOf, buildGarden } from './house-garden.js';
import { movePlotCorner, addPlotCorner, deletePlotCorner } from './plot-edit.js';
// 3D viewport: site context, building volumes, direct editing (push / pull / move / draw),
// sun light and shadows, analysis overlays. Plan (x, y) maps to world (x, height, -y).
import * as THREE from 'three';
import * as P from './poly.js';
import { typedPoint } from './measure.js';
import { USES, massTop } from './model.js';
import { tr } from './i18n.js';
import { heightAt, baseOf, contours } from './terrain.js';
import { ZONE_KINDS } from './landscape.js';
import { roadNetwork, nearPart } from './real-roads.js';
import { BANDS, streetMarks, streetLine } from './streets.js';
import { makeSky, makeHaze, skyLook, fadingGround, glassMaterial } from './scene-sky.js';
import { buildFacade, buildRoof, garageDoor } from './scene-facade.js';
import { hasFacadeSystem, facadeCells } from './facade-system.js';
import { facadeMeshes, facadeTones, pergolaSpot } from './facade-view.js';
import { adoptMarks } from './facade-marks.js';
import { facadePaths } from './curves.js';
import { mainDoors } from './scene-doors.js';
import { treeMeshes, shrubMeshes, carMeshes, peopleMeshes, streetSides, streetParts, streetLife } from './scene-site.js';
import { Solids, groundTexture, textureQuality, steady } from './scene-kit.js';

export const W = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const toPlan = (v) => [v.x, -v.z];

/** Which parts of the plain sky background are the app's own; another colour (dark basemap mode) hides the sky. */
const DAY_BACKGROUND = 0xdfe4ea;

/**
 * Distance and target that make every point fill the frame. points: world vectors; th, ph: the orbit angles;
 * box: the part of the frame to use, in screen fractions from -1 to 1. Pure, tested in Node.
 */
export function frameFit(points, th, ph, fov, aspect, box = { x0: -0.86, x1: 0.86, y0: -0.8, y1: 0.78 }) {
  const back = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, ph, th)), right = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th)), up = new THREE.Vector3().crossVectors(back, right);
  const tv = Math.tan(fov * Math.PI / 360), tx = tv * aspect, t = new THREE.Vector3(); points.forEach((p) => t.add(p)); t.divideScalar(points.length || 1);
  let r = 10;
  for (let k = 0; k < 24; k++) {
    const q = points.map((p) => { const v = p.clone().sub(t); return [v.dot(right), v.dot(up), v.dot(back)]; });
    const ex = (dist) => { let a = [Infinity, -Infinity, Infinity, -Infinity]; for (const [x, y, z] of q) { const d = Math.max(0.5, dist - z), X = x / d / tx, Y = y / d / tv; a = [Math.min(a[0], X), Math.max(a[1], X), Math.min(a[2], Y), Math.max(a[3], Y)]; } return a; };
    let lo = Math.max(2, ...q.map((v) => v[2] + 1)), hi = lo + 40000;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, e = ex(m); if (e[1] - e[0] > box.x1 - box.x0 || e[3] - e[2] > box.y1 - box.y0) lo = m; else hi = m; }
    r = hi; const e = ex(r), dx = ((e[0] + e[1]) - (box.x0 + box.x1)) / 2 * r * tx, dy = ((e[2] + e[3]) - (box.y0 + box.y1)) / 2 * r * tv;
    t.addScaledVector(right, dx).addScaledVector(up, dy);
    if (Math.abs(dx) + Math.abs(dy) < r * 1e-4) break;
  }
  return { t, r };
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
    const info = this.r.getContext().getExtension('WEBGL_debug_renderer_info');
    /** No graphics card: smaller shadows, one pixel per pixel. The picture has the same parts. */
    this.software = /swiftshader|llvmpipe|software|basic render/i.test(String(info ? this.r.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL) : ''));
    this.fullRatio = this.software ? 1 : Math.min(2, window.devicePixelRatio || 1); this.ratio = this.fullRatio;
    this.r.setPixelRatio(this.fullRatio);
    this.r.shadowMap.autoUpdate = false;                                       // shadows are redrawn when something moves, not on every camera step
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = this.software ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; textureQuality(this.software ? 1 : 4); this.r.localClippingEnabled = true;
    this.clipH = null;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(DAY_BACKGROUND);
    this.sky = makeSky(); this.haze = makeHaze(); this.scene.add(this.sky.mesh);
    this.scene.fog = null;
    this.cam = this.persp = new THREE.PerspectiveCamera(38, 1, 0.5, 20000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000); this.ortho.fov = 38; this.ortho.aspect = 1;      // the plan: parallel, seen from above
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xb8bfca, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.9);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(this.software ? 2048 : 4096, this.software ? 2048 : 4096); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.07;
    this.scene.add(this.sun, this.sun.target);
    this.gContext = new THREE.Group(); this.gMass = new THREE.Group(); this.gHandles = new THREE.Group(); this.gDraft = new THREE.Group(); this.gOverlay = new THREE.Group(); this.gUnits = new THREE.Group(); this.gEnvelope = new THREE.Group(); this.gDecor = new THREE.Group();
    this.scene.add(this.gDecor, this.gContext, this.gMass, this.gHandles, this.gDraft, this.gOverlay, this.gUnits, this.gEnvelope);
    this.ray = new THREE.Raycaster();
    this.home = { th: -0.62, ph: 1.24 }; this.orbit = { t: new THREE.Vector3(), r: 300, ...this.home };
    this.extent = { x0: 0, y0: 0, x1: 100, y1: 100 }; this.span = 100;
    this.sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
    this.bindEvents();
    new ResizeObserver(() => this.resize()).observe(host);
    this.need = true;
    this.setSun(this.sunDir.clone());
    const loop = (now) => { if (this.need) { this.need = false; this.pace(now); this.render(); } else if (this.ratio !== this.fullRatio && now - this.lastFrame > 160) { this.setRatio(this.fullRatio); this.render(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /** While the view keeps moving on a slow computer, draw fewer pixels; the full picture returns as soon as it rests. */
  pace(now) {
    const gap = now - (this.lastFrame || 0); this.lastFrame = now;
    if (gap > 400) { this.slow = 0; return; }
    this.slow = gap > 75 ? Math.min(6, (this.slow || 0) + 1) : Math.max(0, (this.slow || 0) - 0.25);
    if (this.slow >= 4 && this.ratio === this.fullRatio) this.setRatio(this.fullRatio * 0.6);
  }
  setRatio(k) { this.ratio = k; this.r.setPixelRatio(k); }

  // ----------------------------------------------------------- context
  setSite(project, D) {
    const g = this.gContext;
    g.traverse((o) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear(); for (const t of this.roadNames || []) t.dispose(); this.roadNames = [];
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
    // the drawn ground: straight between its points, and the points inside the plot lie on the platform
    const knot = T && ((i, j) => (!useGradedPlot && P.inRegion([T.x0 + i * T.dx, T.y0 + j * T.dx], plotR) ? 0 : T.z[j * T.nx + i] - pl)), knots = new Map(), at = (i, j) => { const k = j * T.nx + i; if (!knots.has(k)) knots.set(k, knot(i, j)); return knots.get(k); };
    const level = (x, y) => {
      if (!T) return 0;
      const fx = Math.max(0, Math.min(T.nx - 1.0001, (x - T.x0) / T.dx)), fy = Math.max(0, Math.min(T.ny - 1.0001, (y - T.y0) / T.dx)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      return u + v <= 1 ? at(i, j) + u * (at(i + 1, j) - at(i, j)) + v * (at(i, j + 1) - at(i, j)) : at(i + 1, j + 1) + (1 - u) * (at(i, j + 1) - at(i + 1, j + 1)) + (1 - v) * (at(i + 1, j) - at(i + 1, j + 1));
    };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), fadingGround(0xd9d2c5, this.haze));
    ground.rotation.x = -Math.PI / 2; ground.position.set(cx, T ? Math.min(...T.z) - pl - 0.5 : -0.16, -cy); ground.receiveShadow = true; ground.userData.ground = true;
    g.add(ground);
    this.haze.hazeAt.value.set(cx, -cy); this.haze.hazeRange.value.set(this.span * 1.1 + 40, this.span * 4.5 + 260);
    if (T) {
      const geo = new THREE.BufferGeometry(), pos = [], idx = [];
      for (let j = 0; j < T.ny; j++) for (let i = 0; i < T.nx; i++) { const x = T.x0 + i * T.dx, y = T.y0 + j * T.dx; pos.push(x, (!useGradedPlot && P.inRegion([x, y], plotR)) ? -0.06 : T.z[j * T.nx + i] - pl - 0.06, -y); }
      for (let j = 0; j < T.ny - 1; j++) for (let i = 0; i < T.nx - 1; i++) { const a = j * T.nx + i, b = a + 1, c = a + T.nx, d = c + 1; idx.push(a, b, c, b, d, c); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const tm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xe6e2d8 })); tm.receiveShadow = true; tm.castShadow = true; tm.userData.terrain = true;
      g.add(tm); this.terrainMesh = tm;
      const segs = [];
      for (const c of contours(T, (Math.max(...T.z) - Math.min(...T.z)) > 40 ? 5 : 1)) for (const [a, b2] of c.segs) segs.push(W(a[0], a[1], c.level - pl), W(b2[0], b2[1], c.level - pl));
      if (segs.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), new THREE.LineBasicMaterial({ color: 0xa79f8c, transparent: true, opacity: 0.55 })));
    } else this.terrainMesh = null;
    const flat = (R, h, color, opacity = 1, drape = true, grain = null) => {
      for (const s of R) {
        const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2);
        if (T && drape) { const a = geo.attributes.position; for (let k = 0; k < a.count; k++) a.setY(k, relSite(a.getX(k), -a.getZ(k))); a.needsUpdate = true; }
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, map: grain ? groundTexture(grain) : null, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, polygonOffset: true, polygonOffsetFactor: -1 - h * 10, polygonOffsetUnits: -1 - h * 40 }));
        m.position.y = h; m.receiveShadow = true; g.add(m);
      }
    };
    (ctx.waters || []).forEach((w) => flat([{ outer: w, holes: [] }], 0.0, 0xa9cbe8));
    (ctx.greens || []).forEach((w) => flat([{ outer: w, holes: [] }], 0.01, 0xbcd9a8, 1, true, 'lawn'));
    // the real roads (real-roads.js); a made-up front street is only drawn when the site has no road data at all
    const real = (ctx.roads || []).length ? this.realRoads(ctx.roads, D.plot) : null; this.carsOnRoads = real && !T ? real.cars : [];
    if (real && !T) {
      flat(real.path, 0.012, 0xe2dbcd, 1, true, 'paving'); flat(real.road, 0.02, 0xc9cdd3, 1, true, 'asphalt');
      flat(real.walk, 0.015, 0xe7e1d5, 1, true, 'paving');
      const lines = new Solids(); for (const d of real.dashes) lines.box(d.p[0], d.p[1], 0.045, 0.05, 3, 0.16, d.angle, 0xf7f5ef);
      if (!lines.empty) { const m = lines.mesh({}, false); Object.assign(m.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -30 }); g.add(m); }
    } else if (real) g.add(this.roadsOnGround(ctx.roads, level, D.plot));
    if (real) this.addRoadNames(g, real.labels, level);
    this.drives = this.carWays(site, D);
    this.street = T || real || (site.underlay?.src && site.underlay.visible !== false) || (site.villaRoads || []).length ? null : streetParts(site, D.plot, this.span * 5 + 260, this.drives);
    if (this.street) {
      const st = this.street, fade = (R, y, color, grain) => { for (const s of R) { const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2); const mat = fadingGround(color, this.haze); mat.map = groundTexture(grain); const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = true; m.userData.street = true; g.add(m); } };
      fade(st.road, -0.12, 0xc9cdd3, 'asphalt');
      for (const k of [st.solids, st.lines]) { const m = k.mesh({}, false), mat = fadingGround(0xffffff, this.haze); mat.vertexColors = true; m.material.dispose(); m.material = mat; m.userData.street = true; g.add(m); }
    }
    this.plotMeshes = [];
    for (const s of D.plot) {
      const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2);
      const pm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: this.selPlot ? 0xdbeafe : 0xebe5da, map: groundTexture('paving'), transparent: useGradedPlot, opacity: useGradedPlot ? 0.12 : 1, depthWrite: !useGradedPlot, polygonOffset: true, polygonOffsetFactor: -1.3, polygonOffsetUnits: -5 }));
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
    this.setbackLines = [];
    for (const s of D.buildable) {
      const l = ring(s.outer, 0.09, 0xe0a526, true); g.add(l); this.setbackLines.push(l);
      for (const h of s.holes || []) { const hl = ring(h, 0.09, 0xe0a526, true); g.add(hl); this.setbackLines.push(hl); }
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
    const ctxMat = new THREE.MeshLambertMaterial({ color: 0xf1efeb });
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
    if (this.groundPic) this.setGroundMap(this.groundPic);      // the map lies on the new ground
    this.setUnderlay(site.underlay);
    this.site = site; this.decorKey = null;
    // the first look: three quarters on to the street side (between both streets on a corner plot)
    const sides = streetSides(site), o = sides.slice(0, 2).reduce((t, s) => [t[0] + s.o[0], t[1] + s.o[1]], [0, 0]);
    if (sides.length && Math.hypot(...o) > 0.2) this.home.th = Math.atan2(o[0], -o[1]) - (sides.length > 1 && Math.hypot(...o) < 1.9 ? 0.12 : 0.62);
    this.updateSunBox();
    this.need = true;
  }
  /** Where cars meet the street: the design's own basement ramp or car park entry, as [{side, x along it, w}]. */
  carWays(site, D) {
    const sides = streetSides(site), out = [];
    const near = (pts, w) => {
      let best = null;
      sides.forEach((s, side) => { const xs = pts.map((p) => (p[0] - s.a[0]) * s.d[0] + (p[1] - s.a[1]) * s.d[1]), off = Math.min(...pts.map((p) => Math.abs((p[0] - s.a[0]) * s.o[0] + (p[1] - s.a[1]) * s.o[1]))); if (off < 3.2 && (!best || off < best.off)) best = { side, off, x: (Math.min(...xs) + Math.max(...xs)) / 2, w: Math.min(7.5, w || Math.max(...xs) - Math.min(...xs)) }; });
      if (best && best.w > 2 && best.x > 0 && best.x < sides[best.side].len) out.push({ ...best, ...(w ? {} : { ramp: pts }) });
    };
    for (const s of [...(D.parking?.layout?.ramp || []), ...(D.parking?.surface?.ramp || [])]) near(s.outer, 0);
    for (const e of D.parking?.surface?.entries || []) if (e.points?.length) near(e.points, 6);
    return out;
  }
  /** The road network, worked out again only when the roads or the plot change. */
  realRoads(roads, plot) {
    const key = JSON.stringify(plot.map((s) => s.outer)); if (this.roadsMade?.roads !== roads || this.roadsMade.key !== key) this.roadsMade = { roads, key, net: roadNetwork(roads, plot, this.center) };
    return this.roadsMade.net;
  }
  /** Roads on sloping ground: small pieces, each corner at the height of the ground there. */
  roadsOnGround(roads, level, plot) {
    const pos = [], uv = [], put = (p) => { pos.push(p[0], level(p[0], p[1]) + 0.05, -p[1]); uv.push(p[0], p[1]); };
    for (const r of roads) for (const l of nearPart(r.pts, this.center, 520)) for (let i = 1; i < l.length; i++) {
      const w = (r.width || 7) / 2, L = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (L < 0.01) continue;
      const d = [(l[i][0] - l[i - 1][0]) / L, (l[i][1] - l[i - 1][1]) / L], n = Math.ceil(L / 5), across = Math.ceil(w / 2.5), q = (t, o) => [l[i - 1][0] + d[0] * t - d[1] * o, l[i - 1][1] + d[1] * t + d[0] * o];
      for (let k = 0; k < n && pos.length < 1.5e6; k++) for (let o = 0; o < across; o++) {
        const t0 = k * L / n - (k ? 0 : w * 0.4), t1 = (k + 1) * L / n + (k + 1 < n ? 0 : w * 0.4), o0 = -w + 2 * w * o / across, o1 = -w + 2 * w * (o + 1) / across, c = [q(t0, o0), q(t1, o0), q(t1, o1), q(t0, o1)];
        if (P.inRegion(q((t0 + t1) / 2, (o0 + o1) / 2), plot)) continue; for (const v of [0, 1, 2, 0, 2, 3]) put(c[v]);
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xc9cdd3, map: groundTexture('asphalt'), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -10 })); m.receiveShadow = true; m.userData.roads = true; return m;
  }
  /** Street names lying on the road, as on a map. */
  addRoadNames(g, labels, level) {
    for (const l of labels) {
      const cv = document.createElement('canvas'), c = cv.getContext('2d'), font = '600 44px Inter, "Segoe UI", Tahoma, sans-serif'; c.font = font; const w = Math.ceil(c.measureText(l.text).width) + 24; cv.width = w; cv.height = 64;
      c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 9; c.lineJoin = 'round'; c.strokeStyle = 'rgba(70,74,82,.75)'; c.strokeText(l.text, w / 2, 33); c.fillStyle = '#fff'; c.fillText(l.text, w / 2, 33);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = this.r.capabilities.getMaxAnisotropy(); this.roadNames.push(map);
      const geo = new THREE.PlaneGeometry(l.size * w / 64, l.size); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60 }));
      m.position.set(l.p[0], level(l.p[0], l.p[1]) + 0.08, -l.p[1]); m.rotation.y = l.angle; m.renderOrder = 2; m.raycast = () => {}; m.userData.roadName = l.text; g.add(m);
    }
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
      this.plotMeshes.forEach(m => m.material.color.setHex(this.selPlot ? 0xdbeafe : 0xebe5da));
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

  /** The street map under the model (ground-map.js), or null to take it away. */
  setGroundMap(g) {
    if (this.groundMap) { this.scene.remove(this.groundMap); this.groundMap.geometry.dispose(); this.groundMap.material.dispose(); if (this.groundPic !== g) this.groundMap.material.map.dispose(); }
    const old = this.groundPic === g ? this.groundMap?.material.map : null; this.groundMap = null; this.groundPic = g;
    if (g) {
      let map = old; if (!map) { map = new THREE.CanvasTexture(g.canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = this.r.capabilities.getMaxAnisotropy(); }
      const m = new THREE.Mesh(this.terrain ? this.onGround(g) : new THREE.PlaneGeometry(g.w, g.d).rotateX(-Math.PI / 2).translate(g.x, 0, -g.y), new THREE.MeshBasicMaterial({ map, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
      m.position.y = this.terrain ? 0.02 : -0.03; m.renderOrder = 0; this.groundMap = m; this.scene.add(m);
    }
    this.need = true;
  }
  /** The map picture on the same triangles as the ground, so that it follows the slopes. */
  onGround(g) {
    const src = this.terrainMesh.geometry, p = src.attributes.position, uv = [], keep = [], ix = src.index.array, x0 = g.x - g.w / 2, y0 = g.y - g.d / 2;
    for (let i = 0; i < p.count; i++) uv.push((p.getX(i) - x0) / g.w, (-p.getZ(i) - y0) / g.d);
    for (let i = 0; i < ix.length; i += 3) if ([ix[i], ix[i + 1], ix[i + 2]].every((k) => uv[2 * k] >= 0 && uv[2 * k] <= 1 && uv[2 * k + 1] >= 0 && uv[2 * k + 1] <= 1)) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', p.clone()); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(keep); return geo;
  }

  updateSunBox() {
    const cx = this.center?.[0] || 0, cy = this.center?.[1] || 0, d = this.sunDir, h = Math.max(10, ...this.masses.map(massTop));
    // wide enough for the plot and the longest useful shadow; as tight as possible so shadow edges stay crisp
    const reach = h * Math.max(0.7, Math.min(2.4, Math.hypot(d.x, d.z) / Math.max(0.05, d.y))), e = this.shadowReach || Math.max(45, this.span * 0.72 + reach, this.contextMeshes?.length ? this.span * 1.6 + 60 : 0);
    this.sun.position.set(cx + d.x * e * 2, Math.max(5, d.y * e * 2), -cy + d.z * e * 2);
    this.sun.target.position.set(cx, 0, -cy);
    const sc = this.sun.shadow.camera;
    sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = 0.1; sc.far = e * 5; sc.updateProjectionMatrix();
    this.shadows();
  }
  shadows() { this.r.shadowMap.needsUpdate = true; this.need = true; }
  setSun(dir) {
    const up = dir && dir.y > 0.01, look = skyLook(dir ? dir.y : -1);
    if (up) this.sunDir.copy(dir).normalize();
    this.sun.intensity = up ? look.sunPower : 0; this.sun.color.copy(look.sun).lerp(new THREE.Color(0xffffff), 0.45);
    this.hemi.intensity = look.skyPower; this.hemi.color.copy(look.skyLight); this.hemi.groundColor.copy(look.groundLight);
    this.sky.set(look, up ? this.sunDir : new THREE.Vector3(0, -1, 0)); this.haze.hazeColor.value.copy(look.low); this.look = look;
    this.updateSunBox();
  }

  // ----------------------------------------------------------- masses
  /** Landscape zones (flat, coloured; roof gardens on the roof) and trees (trunk + crown). LF from landscapeFigures. */
  setLandscape(LF) {
    if (!this.gLand) { this.gLand = new THREE.Group(); this.scene.add(this.gLand); }
    const g = this.gLand;
    g.traverse((o) => { if (o === g) return; o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear();
    this.gTrees = null; this.trees = [];
    this.bare = !LF || LF.empty !== false;
    if (!LF) { this.updateDecor(); this.shadows(); return; }
    const LOOK = { lawn: [0x9fc27c, 'lawn'], planting: [0x9aa678, 'bed'], paving: [0xe0d8ca, 'paving'], road: [0xa9abad, 'paving'], water: [0x86b8cc, null], play: [0xe2b877, 'lawn'], pool: [0xc9e6f3, 'deck'], gravel: [0xe2d3b4, 'gravel'], wadi: [0xcdb995, 'gravel'] };
    for (const z of LF.zones || []) {
      const kind = ZONE_KINDS[z.kind];
      if (!kind) continue;
      for (const s of z.region || []) {
        const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2);
        const [tone, grain] = z.band ? [BANDS[z.band].tone, { walk: 'paving', shared: 'paving', plant: 'bed' }[z.band] || null] : LOOK[z.kind] || [kind.color, null], offset = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 };
        const mat = z.kind === 'water' ? glassMaterial(tone, 0.35, { ...offset, name: '' }) : new THREE.MeshLambertMaterial({ color: tone, map: grain ? groundTexture(grain) : null, ...offset });
        const m = new THREE.Mesh(geo, mat);
        m.position.y = z.level === 'roof' ? (z.top || 0) + 0.06 : 0.07;
        m.receiveShadow = true; m.userData.landscape = z.id;
        g.add(m);
        if (z.band === 'walk' || z.band === 'shared') { const edge = P.difference([s], P.offset([s], -0.18)); if (edge.length) { const e = new Solids().slab(edge, m.position.y, m.position.y + 0.1, 0xa89f90).mesh(); e.userData.landscape = z.id; g.add(e); } }
        if (kind.soft || z.kind === 'water') { const edge = P.difference([s], P.offset([s], -0.14)); if (edge.length) { const e = new Solids().slab(edge, m.position.y, m.position.y + 0.12, 0xe9e3d8).mesh(); e.userData.landscape = z.id; g.add(e); } }
      }
    }
    for (const m of shrubMeshes((LF.zones || []).filter((z) => z.kind === 'planting' || z.kind === 'wadi').map((z) => ({ region: z.region || [], h: z.level === 'roof' ? (z.top || 0) + 0.06 : 0.07, dry: z.kind === 'wadi' })), { most: this.software ? 500 : 900 })) g.add(m);
    this.drawStreetMarks(g, LF);
    this.gTrees = new THREE.Group(); g.add(this.gTrees); this.trees = LF.treeList || []; this.placeTrees();
    this.updateDecor(); this.shadows();
  }
  /** Lane lines, bay lines and some parked cars of the streets of the design (streets.js). */
  drawStreetMarks(g, LF) {
    if (!LF.streets?.length) return; const lines = new Solids(), cars = [];
    for (const s of this.cb.streets?.() || []) {
      if (!LF.streets.some((f) => f.id === s.id)) continue; const on = LF.zones.filter((z) => z.street === s.id && (z.band === 'lane' || z.band === 'parking')).flatMap((z) => z.region), M = streetMarks(s, (m) => P.inRegion([m.x, m.y], on));
      for (const d of M.dashes) lines.box(d.x, d.y, 0.075, 0.09, d.l, 0.12, d.angle, 0xf4f4f0); for (const d of M.ticks) lines.box(d.x, d.y, 0.075, 0.09, 0.1, d.l, d.angle, 0xf4f4f0);
      M.bays.forEach((c, i) => { if (steady(`${s.id}${i}`) % 5 < 3 && cars.length < 160) cars.push({ ...c, h: 0.08 }); });
    }
    if (!lines.empty) g.add(lines.mesh()); if (cars.length) g.add(...carMeshes(cars));
  }
  /** Trees of the design; one that would stand inside a building being shown (another option, a drag) is left out of the picture. */
  placeTrees() {
    if (!this.gTrees) return;
    const g = this.gTrees; g.traverse((o) => { if (o !== g) { o.geometry?.dispose(); o.material?.dispose(); } }); g.clear();
    const list = (this.trees || []).filter((t) => !this.masses.some((m) => (m.base || 0) < 1 && m.shapes.some((s) => P.inShape([t.x, t.y], s))));
    if (list.length) g.add(...treeMeshes(list));
  }

  setMasses(masses, sel, opts = {}) {
    this.masses = masses; this.sel = sel; this.preview = !!opts.preview; this.bad = opts.bad || new Set();
    this.rebuild(); this.placeTrees();
  }
  /** The roof shape of a building that has no detailed envelope. */
  roofMesh(m, clip, selected) {
    const pos = roofFaces(m).flatMap((f) => Array.from({ length: f.length - 2 }, (_, i) => [f[0], f[i + 1], f[i + 2]]).flat()).flatMap(([x, y, z]) => [x, z, -y]);
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: this.overlayOn ? 0xf0f0f0 : m.roof.color || ROOF_DEFAULTS.color, roughness: 0.82, side: THREE.DoubleSide, clippingPlanes: clip, emissive: selected ? 0x142032 : 0, emissiveIntensity: 0.25 }));
    mesh.castShadow = mesh.receiveShadow = true; mesh.userData.mass = m.id; mesh.userData.roof = true;
    const lights = shapeRoofLights(m);
    if (lights.length) for (const [faces, color] of [[lights.map((l) => l.glass), 0x7fa8c4], [lights.flatMap((l) => l.frames), 0xe8e8e4]]) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap((f) => [f[0], f[1], f[2], f[0], f[2], f[3]]).flatMap(([x, y, z]) => [x, z, -y]), 3)); g.computeVertexNormals();
      const glass = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.2, metalness: 0.1, side: THREE.DoubleSide, clippingPlanes: clip })); glass.userData = { ...mesh.userData }; mesh.add(glass);
    }
    return mesh;
  }
  rebuild() {
    this.showFaceHover?.(null); this.facadeRows = new Map(); adoptMarks(this.design, this.masses);
    const g = this.gMass;
    g.traverse((o) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
    g.clear();
    const designed = (id) => this.design?.masses?.find((x) => x.m.id === id), same = this.masses.every((m) => designed(m.id)), plain = this.masses.length > 24;
    const doors = this.mainDoors(), gardens = new Set((same && this.design?.landscape?.zones || []).filter((z) => z.level === 'roof').map((z) => z.massId));
    const roofOf = (m, more = {}) => {
      const top = massTop(m), x = designed(m.id), L = x?.floorData?.at(-1)?.layout || x?.layout;
      const covered = this.masses.filter((o) => o !== m && Math.abs((o.base || 0) - top) < 1.2 || (o !== m && (o.base || 0) < top - 0.1 && massTop(o) > top + 0.1)).flatMap((o) => o.shapes);
      return buildRoof(m, { cores: covered.length ? [] : L?.cores || [], covered, garden: gardens.has(m.id), plain, ...more });
    };
    const starts = [];
    for (const m of this.masses) {
      starts.push([m.id, g.children.length]);
      const isSel = m.id === this.sel, bad = this.bad.has(m.id);
      const col = new THREE.Color(USES[m.use]?.color ?? 0xcccccc);
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, metalness: 0, emissive: isSel ? new THREE.Color(0x203060) : 0x000000, emissiveIntensity: isSel ? 0.6 : 0 });
      if (this.overlayOn) { mat.color.set(0xf0f0f0); }
      const clip = this.clipH != null ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), this.clipH)] : null;
      mat.clippingPlanes = clip; mat.side = clip ? THREE.DoubleSide : THREE.FrontSide;
      const h = bodyHeight(m);
      if (hasFacadeSystem(m) && !this.overlayOn) { this.addFacade(g, m, { clip, isSel, bad, plain, roofOf, x: designed(m.id), garage: this.design?.parking?.basements > 0 ? this.garageOf(m) : null }); mat.dispose(); continue; }
      if(m.details || hasFacadeStudy(m)) {
        mat.dispose();
        const x=this.design?.masses.find(x=>x.m.id===m.id);
        const built = detailedBuilding(m,x?.floorData||x?.layout,clip,isSel);
        built.traverse((o) => { if (o.isMesh && o.material.color?.getHex() === 0x526e83) { const old = o.material; o.material = glassMaterial(0x5a7688, 0.4, { transparent: old.transparent, opacity: old.opacity, depthWrite: old.depthWrite, side: old.side, clippingPlanes: clip }); old.dispose(); } });
        g.add(built);
        if (!this.overlayOn && (m.details?.roof ?? 'flat') === 'flat' && !x?.roofSpace && !hasRoofShape(m)) { const crown = roofOf(m, { clip, parapet: true }); if (crown.length) g.add(...crown); }
        continue;
      }
      const facade = this.overlayOn ? [] : buildFacade(m, { clip, selected: isSel, others: this.masses, door: doors.find((d) => d.massId === m.id) || null, garage: this.garageOf(m), plain });
      if (hasRoofShape(m)) { const r = this.roofMesh(m, clip, isSel); if (r) g.add(r); }
      if (facade.length) { g.add(...facade); const crown = hasRoofShape(m) ? [] : roofOf(m, { clip }); if (crown.length) g.add(...crown); }
      for (const s of m.shapes) {
        const geo = new THREE.ExtrudeGeometry(shapeOf(s), { depth: h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, mat); mesh.position.y = m.base; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.mass = m.id;
        mesh.visible = !facade.length;                                        // the plain body stays as the part that clicks, pushes and pulls act on
        g.add(mesh);
        if (facade.length && !bad && !isSel) continue;
        const seg = [];
        const rings = [s.outer, ...(s.holes || [])];
        for (let k = 1; k < m.floors; k++) {
          const y = floorBase(m,k);
          for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; seg.push(W(a[0], a[1], y), W(b[0], b[1], y)); }
        }
        if (!facade.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, clippingPlanes: clip })));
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
    starts.push([null, g.children.length]);
    this.massParts = new Map(starts.slice(0, -1).map(([id, k], i) => [id, g.children.slice(k, starts[i + 1][1])]));
    this.paintTint();
    const parking=this.design?.parking?.surface;
    for(const route of parking?.pedestrianRoutes||[])for(const s of route.region){const geo=new THREE.ShapeGeometry(shapeOf(s));geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:route.passed?0x91c9a4:0xe9b091}));mesh.position.y=.12;g.add(mesh);}
    for(const entry of parking?.entries||(parking?.entry?[parking.entry]:[])){const points=entry.points.map(p=>W(p[0],p[1],.14));g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:entry.valid?0x188655:0xc0392b})));}
    if(parking?.bays.length){for(const [i,s]of parking.bays.entries()){const tag=parking.bayTags?.[i]?.kind;if(tag==='accessible'||tag==='ev'){const geo=new THREE.ShapeGeometry(shapeOf(s));geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:tag==='accessible'?0xb8d7f4:0xcde9d1}));mesh.position.y=.06;g.add(mesh);}}for(const s of parking.accessAisles||[]){const geo=new THREE.ShapeGeometry(shapeOf(s));geo.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({color:0xdcecf9}));mesh.position.y=.06;g.add(mesh);}for(const island of parking.islands||[]){const geometry=new THREE.ShapeGeometry(shapeOf(island));geometry.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color:0xbfd4a0}));mesh.position.y=.06;g.add(mesh);}const points=[];for(const shape of [...parking.bays,...parking.aisles])for(const ring of [shape.outer,...(shape.holes||[])])for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];points.push(W(a[0],a[1],.08),W(b[0],b[1],.08));}g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0x397c96})));}
    this.buildHandles();
    this.updateDecor();
    this.updateSunBox();
    this.terrace?.redrawn();
  }
  /** Buildings shown as plain coloured bodies: { massId: { color, state: 'phase' | 'done' | 'building' | 'later', part } }, or null for the normal look. */
  setTint(tint) { if (!tint && !this.tint) return; this.tint = tint; this.rebuild(); this.need = true; }
  paintTint() {
    if (!this.tint || this.overlayOn) return;
    for (const m of this.masses) {
      const t = this.tint[m.id]; if (!t || t.state === 'done') continue;
      for (const o of this.massParts.get(m.id) || []) { o.traverse((q) => { q.castShadow = false; }); o.visible = false; }
      const full = bodyHeight(m), h = t.state === 'building' ? Math.max(0.4, full * t.part) : full, later = t.state === 'later';
      for (const s of m.shapes) {
        const geo = new THREE.ExtrudeGeometry(shapeOf(s), { depth: h, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
        if (!later) { const b = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: t.color, roughness: 0.85 })); b.position.y = m.base || 0; b.castShadow = b.receiveShadow = true; b.userData.mass = m.id; this.gMass.add(b); }
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: later ? t.color : 0x17252b, transparent: true, opacity: later ? 0.8 : 0.35 })); e.position.y = m.base || 0; this.gMass.add(e);
      }
    }
  }
  /** A building with a facade system: its real windows, balconies and shading, and a plain unseen body that takes the clicks. */
  addFacade(g, m, { clip, isSel, bad, plain, roofOf, x, garage }) {
    const S = facadeTones(m), look = { wall: new THREE.Color(S.wall).getHex(), accent: new THREE.Color(S.accent).getHex(), frame: new THREE.Color(S.frame).getHex(), dark: S.dark };
    const low = (b) => b.z, inside = (o, p, z) => (o.base || 0) < z + 1.2 && massTop(o) > z - 0.2 && o.shapes.some((s) => P.inShape(p, s));
    const blocked = (b) => this.masses.some((o) => o !== m && inside(o, [b.x, b.y], low(b)));
    const ring = this.plotRing ? [{ outer: P.ccw(this.plotRing), holes: [] }] : null, side = this.site && streetSides(this.site)[0], garden = gardenOf(m), sheds = m.homeOf || m.wholeHome ? pergolaSpot(m, (p) => (!ring || P.inRegion(p, ring)) && !garden.some((o) => o.kind !== 'terrace' && P.inShape(p, o.shape)) && !this.masses.some((o) => o.shapes.some((s) => P.inShape(p, s))), side?.o) : null;
    if (m.homeOf || m.wholeHome) {      // a house has a small stair room at one end of its roof, not a lift overrun in the middle
      const own = roofOf; roofOf = (q, more) => own(q, { ...more, plant: false, terrace: P.regionArea(m.shapes) > 130, cores: (() => { const r = houseRoof(m).stair; return r ? [r] : []; })() });
    }
    const opts = { clip, selected: isSel, plain, blocked, pergola: sheds };
    if (m.details) { const built = detailedBuilding(m, x?.floorData || x?.layout, clip, isSel, { inside: !!clip, facade: opts }); g.add(built); if ((m.details.roof ?? 'flat') === 'flat' && !x?.roofSpace && !hasRoofShape(m)) { const crown = roofOf(m, { clip, look }); if (crown.length) g.add(...crown); } }
    else { g.add(...facadeMeshes(m, opts)); if (hasRoofShape(m)) { const r = this.roofMesh(m, clip, isSel); if (r) g.add(r); } else { const crown = roofOf(m, { clip, look }); if (crown.length) g.add(...crown); } }
    if (garden.length) { const land = new Solids(), water = new Solids(); buildGarden(garden, land, water, m.base || 0); if (!land.empty) g.add(land.mesh()); if (!water.empty) g.add(water.mesh({ emissive: 0x0b3a4a, emissiveIntensity: 0.35 }, false)); }
    if (garage) g.add(garageDoor({ frame: S.frame, accent: S.accent, stone: S.wall }, garage, m.base || 0, { clippingPlanes: clip, clipShadows: true }));
    for (const s of m.shapes) {
      const geo = new THREE.ExtrudeGeometry(shapeOf(s), { depth: bodyHeight(m), bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
      const body = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); body.position.y = m.base; body.visible = false; body.userData.mass = m.id; body.userData.body = true; g.add(body);
      if (!isSel && !bad) continue;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: bad ? 0xff2d20 : 0x1d4ed8, clippingPlanes: clip })); edges.position.y = m.base; g.add(edges);
    }
  }
  /** The window or wall bay a ray meets first: { massId, wall, floor, bay, of, kind, cell, row, point } or null. The ray is a THREE.Raycaster (rayAt(event)). */
  facadeCellAt(ray) {
    const hit = ray.intersectObjects(this.gMass.children, true).find((h) => h.object.userData.mass), m = hit && this.masses.find((q) => q.id === hit.object.userData.mass);
    if (!m || !hasFacadeSystem(m) || !hit.face || Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y) > 0.5) return null;
    if (!this.facadeRows.has(m)) this.facadeRows.set(m, facadeCells(m, facadeFloors(m)));
    const q = toPlan(hit.point), floor = floorIndex(m, hit.point.y); let best = null;
    facadePaths(m).forEach((path, wall) => { for (let j = 0; j + 1 < path.pts.length; j++) { const a = path.pts[j], b = path.pts[j + 1], d = P.segDist(q, a, b); if (d < (best?.d ?? 2.6)) { const L = path.dist[j + 1] - path.dist[j] || 1, t = Math.max(0, Math.min(L, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L)); best = { d, wall, t: path.dist[j] + t }; } } });
    const row = best && this.facadeRows.get(m).find((r) => r.wall === best.wall && r.floor === floor), cell = row?.bays.find((b) => best.t >= b.a - 1e-6 && best.t <= b.b + 1e-6);
    return cell ? { massId: m.id, wall: best.wall, floor, bay: cell.i, of: cell.of, kind: cell.kind, cell, row, point: q } : null;
  }
  mainDoors() {
    const s = this.site && streetSides(this.site)[0]; if (!s || !this.masses.length) return [];
    const known = this.masses.every((m) => this.design?.masses?.some((x) => x.m.id === m.id));
    return mainDoors({ masses: this.masses.map((m) => ({ m })), parking: known ? this.design.parking : null }, [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]);
  }
  /** Where the design's own car ramp passes under this building: the opening in its street face. */
  garageOf(m) {
    if ((m.base || 0) > 0.6 || !this.site || !this.design?.masses?.some((x) => x.m.id === m.id)) return null;
    const sides = streetSides(this.site);
    for (const w of this.drives || []) {
      const s = sides[w.side]; if (!w.ramp || !s) continue;
      const deep = Math.max(...w.ramp.map((p) => -((p[0] - s.a[0]) * s.o[0] + (p[1] - s.a[1]) * s.o[1])));
      for (let q = 0.2; q < deep; q += 0.2) {
        const p = [s.a[0] + s.d[0] * w.x - s.o[0] * q, s.a[1] + s.d[1] * w.x - s.o[1] * q]; if (!P.inRegion(p, m.shapes)) continue;
        let best = null; for (const z of m.shapes) { const r = P.ccw(z.outer); r.forEach((a, i) => { const b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < w.w) return; const d = P.segDist(p, a, b), n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; if (d < 0.4 && n[0] * s.o[0] + n[1] * s.o[1] > 0.7 && (!best || d < best.d)) best = { d, n }; }); }
        return best ? { at: p, out: best.n, w: Math.min(6.4, w.w) } : null;
      }
    }
    return null;
  }
  /** Things for scale and calm around the building: never part of the design, its landscape or its figures. */
  updateDecor() {
    if (!this.gDecor) return;
    this.gDecor.visible = !this.overlayOn;
    if (!this.site || !this.plotRing) return;
    const key = JSON.stringify([this.carsOnRoads?.length, this.masses.map((m) => [m.id, m.base, m.shapes]), this.bare !== false, this.site.plot, this.site.frontEdges, this.drives?.length]); if (key === this.decorKey) return; this.decorKey = key;
    const g = this.gDecor; g.traverse((o) => { if (o !== g) { o.geometry?.dispose(); o.material?.dispose(); } }); g.clear();
    if (this.terrain) return;
    const doors = this.mainDoors(), plot = [{ outer: P.ccw(this.plotRing), holes: [] }], solid = this.masses.filter((m) => (m.base || 0) < 1).flatMap((m) => m.shapes), sides = streetSides(this.site);
    const drive = (this.drives || []).filter((w) => w.ramp).flatMap((w) => { const s = sides[w.side], q = (x, o) => [s.a[0] + s.d[0] * x - s.o[0] * o, s.a[1] + s.d[1] * x - s.o[1] * o]; return P.difference(P.intersect([{ outer: P.ccw([q(w.x - w.w / 2, 0), q(w.x + w.w / 2, 0), q(w.x + w.w / 2, 14), q(w.x - w.w / 2, 14)]), holes: [] }], plot), solid).filter((z) => P.ringDist(q(w.x, 0), z.outer) < 1.5); });
    if (drive.length) g.add(new Solids().slab(drive, 0.03, 0.085, 0xb4aea4).mesh({}, false));
    const life = streetLife(this.street, doors, this.drives || [], steady(this.masses.map((m) => m.id).join('/')));
    if (this.bare !== false && this.masses.length && !this.design?.parking?.surface?.bays?.length) this.addForecourt(g, plot, solid, doors, drive, life);
    for (const m of [...carMeshes([...life.cars, ...(this.carsOnRoads || [])]), ...peopleMeshes(life.people), ...(life.palms.length ? treeMeshes(life.palms, { pale: 1 }) : [])]) g.add(m);
  }
  /** No landscape designed yet: a paved approach and a low green edge, so the building does not stand on a bare sheet. */
  addForecourt(g, plot, solid, doors, drive, life) {
    const walks = [];
    for (const d of doors) { let q = 1; while (q < 80 && P.inRegion([d.at[0] + d.out[0] * q, d.at[1] + d.out[1] * q], plot)) q += 0.25; if (q < 79) walks.push(...P.strip([[d.at[0], d.at[1]], [d.at[0] + d.out[0] * q, d.at[1] + d.out[1] * q]], 3.4)); }
    const blocks = [...P.offset(solid, 1.5), ...(walks.length ? P.offset(walks, 0.3) : []), ...(drive.length ? P.offset(drive, 0.6) : [])];
    const edge = P.difference(P.difference(P.offset(plot, -0.35), P.offset(plot, -1.9)), blocks), beds = edge.filter((s) => P.shapeArea(s) > 3);
    if (walks.length) g.add(new Solids().slab(P.intersect(walks, plot), 0.03, 0.07, 0xd3c8b6).mesh({}, false));
    if (!beds.length) return;
    g.add(new Solids().slab(beds, 0.03, 0.1, 0x97a273).mesh({}, false)); for (const m of shrubMeshes([{ region: beds, h: 0.1 }], { most: 420, seed: 9 })) g.add(m);
    // small trees along the green edge, away from the street front
    const ringPts = P.offset(plot, -1.2)[0]?.outer || [], sides = streetSides(this.site); let carry = 4;
    for (let i = 0; i < ringPts.length; i++) { const a = ringPts[i], b = ringPts[(i + 1) % ringPts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (; carry < L; carry += 8.5) { const p = [a[0] + (b[0] - a[0]) * carry / L, a[1] + (b[1] - a[1]) * carry / L]; if (P.inRegion(p, beds) && !P.inRegion(p, P.offset(solid, 2.4)) && !sides.some((s) => P.segDist(p, s.a, s.b) < 3)) life.palms.push({ x: p[0], y: p[1], canopy: 4, species: 'sidr' }); } carry -= L; }
  }

  buildHandles() {
    const g = this.gHandles; g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); g.clear();
    if (this.locked) return;                       // a project that is only looked at
    if(this.scopeSelection)return;
    if (this.facadeMode) { this.setPart(null); return; }
    if (this.streetEdit && this.tool === 'select' && !this.preview) { this.setPart(null); this.buildStreetHandles(); return; }
    const m = this.masses.find((x) => x.id === this.sel);
    if (!m && this.selPlot && this.tool === 'select' && !this.preview && this.plotRing?.length >= 3) { this.buildPlotHandles(); return; }
    if (!m || this.tool !== 'select' || this.preview) return;
    const sz = Math.max(1.3, Math.min(4.5, this.span * 0.02));
    this.hs = sz; this.setPart(this.part);
    if (this.facesMode || this.part || this.terrace) return;                 // the chosen wall or roof itself is dragged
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
      if (it.walls) {                                  // partitions inside the homes: low walls, never picked
        const walls = new THREE.ExtrudeGeometry(it.walls.map(shapeOf), { depth: it.tall || 1.1, bevelEnabled: false }); walls.rotateX(-Math.PI / 2);
        const w = new THREE.Mesh(walls, new THREE.MeshBasicMaterial({ color: it.color })); w.position.y = it.h; g.add(w);
        continue;
      }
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
    this.r.setSize(w, h, false); this.persp.aspect = this.ortho.aspect = w / h; this.setShift(this.shift); this.need = true;
  }
  /** Moves the picture sideways or up inside the frame (Showcase keeps the building clear of its figures). Parts of the frame, 0 = centred. */
  setShift(shift) { this.shift = shift || null; this.lens(); const aspect = this.cam.aspect; if (shift) { this.cam.setViewOffset(1000, 1000, -shift[0] * 1000, -shift[1] * 1000, 1000, 1000); this.cam.aspect = aspect; } else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix(); this.need = true; }
  place() {
    const o = this.orbit;
    const plan = o.ph < 0.01; if (plan !== (this.cam === this.ortho)) { const aspect = this.cam.aspect; this.cam = plan ? this.ortho : this.persp; this.cam.aspect = aspect; this.setShift(this.shift); this.cb.planView?.(plan); }
    this.cam.position.copy(o.t).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(plan ? Math.max(o.r, 1500) : o.r, o.ph, o.th)));
    this.cam.lookAt(o.t); if (plan) this.lens(); else { this.cam.near = Math.max(0.3, o.r * 0.01); this.cam.updateProjectionMatrix(); } this.need = true;
  }
  /** The parallel picture of the plan shows as much of the ground as the 3D view does from the same distance. */
  lens() { const c = this.ortho, h = this.orbit.r * Math.tan(c.fov * Math.PI / 360); if (this.cam !== c) return; c.top = h; c.bottom = -h; c.right = h * c.aspect; c.left = -c.right; c.updateProjectionMatrix(); }
  /** In the plan the plot line and the setback line are drawn over the roofs. */
  planLines() { const plan = this.cam === this.ortho; for (const l of [...(this.plotLines || []), ...(this.setbackLines || [])]) if (l.material.depthTest === plan) { l.material.depthTest = !plan; l.material.transparent = plan; l.material.needsUpdate = true; l.renderOrder = plan ? 16 : 0; } }
  /** The points that must be in the picture: the plot, and the buildings to their full height. */
  framePoints() {
    const e = this.extent, plot = this.plotRing?.length ? this.plotRing : [[e.x0, e.y0], [e.x1, e.y0], [e.x1, e.y1], [e.x0, e.y1]];
    return [...plot.map((p) => W(p[0], p[1], 0)), ...this.masses.flatMap((m) => m.shapes.flatMap((s) => s.outer.map((p) => W(p[0], p[1], massTop(m) + 1))))];
  }
  /** The flattering first angle: low enough to see the front and some sky, a little higher for wide low buildings. */
  homeAngle() { const h = Math.max(0, ...this.masses.map(massTop)); this.home.ph = Math.PI / 2 - (h > this.span * 0.9 ? 0.2 : h > this.span * 0.45 ? 0.25 : 0.31); this.orbit.ph = this.home.ph; this.orbit.th = this.home.th; }
  fit(top) {
    if (top) { this.orbit.ph = 0.0001; this.orbit.th = 0; } else if (this.orbit.ph < 0.1 || !this.turned) this.homeAngle();
    const f = frameFit(this.framePoints(), this.orbit.th, this.orbit.ph, this.cam.fov, this.cam.aspect || 1, (top && this.clearBox?.()) || undefined);
    this.orbit.t.copy(f.t); if (top) this.orbit.t.y = 0; this.orbit.r = Math.max(18, f.r + (top ? f.t.y : 0));
    this.place();
  }
  view(kind) {
    if (kind === 'top') return this.fit(true);
    if (this.orbit.ph < 0.1) this.homeAngle();
    if (kind === 'eye') { const e = this.extent; this.orbit.ph = 1.5; this.orbit.t.set((e.x0 + e.x1) / 2, Math.max(4, Math.min(14, Math.max(0, ...this.masses.map(massTop)) * 0.42)), -(e.y0 + e.y1) / 2); this.orbit.r = this.span * 1.4 + 10; }
    this.place();
  }
  render() {
    const plainSky = this.scene.background.getHex() !== DAY_BACKGROUND; this.sky.mesh.visible = !plainSky; this.haze.hazeColor.value.copy(plainSky ? this.scene.background : this.look.low);
    const shown = `${this.gContext.visible}${this.gMass.visible}${this.gLand?.visible}`; if (shown !== this.shown) { this.shown = shown; this.r.shadowMap.needsUpdate = true; }
    this.planLines(); this.r.render(this.scene, this.cam);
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
  /** A clean picture of the design: no handles, overlays, setback lines or selection. Small pictures are drawn double size and reduced, so facades stay clear. */
  snapshot(w = 480, h = 300, type = 'image/jpeg') {
    const ow = this.host.clientWidth, oh = this.host.clientHeight, prevSel = this.sel, ov = this.overlayOn, redraw = prevSel != null || ov, shift = this.shift;
    this.sel = null; this.overlayOn = false; if (redraw) this.rebuild();
    const hidden = [this.gOverlay, this.gHandles, this.gDraft, this.gUnits, ...(this.setbackLines || []), ...(this.faceHoverMesh ? [this.faceHoverMesh] : [])].map((g) => [g, g.visible]);
    hidden.forEach(([g]) => (g.visible = false));
    const tint = (this.plotLines || []).map((l) => [l, l.material.color.getHex()]); tint.forEach(([l]) => l.material.color.setHex(0xd8877c));
    const small = Math.max(w, h) <= 700, k = small ? 2 : this.fullRatio;
    this.r.setPixelRatio(k); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.setShift(null);
    const plainSky = this.scene.background.getHex() !== DAY_BACKGROUND; this.sky.mesh.visible = !plainSky;
    this.r.render(this.scene, this.cam);
    let from = this.canvas;
    if (small) { from = document.createElement('canvas'); from.width = w; from.height = h; const c = from.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(this.canvas, 0, 0, w, h); }
    const url = from.toDataURL(type, 0.88);
    hidden.forEach(([g, v]) => (g.visible = v)); tint.forEach(([l, c]) => l.material.color.setHex(c));
    this.overlayOn = ov; this.sel = prevSel; if (redraw) this.rebuild();
    this.ratio = this.fullRatio; this.r.setPixelRatio(this.fullRatio); this.r.setSize(ow, oh, false); this.cam.aspect = ow / oh; this.setShift(shift); this.need = true;
    return url;
  }
  toScreen(x, y, h = 0) {
    const v = W(x, y, h).project(this.cam), r = this.canvas.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }

  // ----------------------------------------------------------- tools
  setTool(t) { this.tool = t; this.rectA = null; this.draft = []; this.cursor = null; this.hint = ''; this.renderDraft(); this.buildHandles(); this.canvas.style.cursor = t === 'select' ? 'default' : 'crosshair'; this.cb.hint?.(); }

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
    if (this.tool !== 'rect') cand.push(...this.draft);
    let best = null, bd = Math.max(1.2, this.orbit.r * 0.007);
    for (const q of cand) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; } }
    if (best) return [best[0], best[1], true];
    // right angles to the previous segment
    if (this.draft.length >= 2 && this.snap && this.tool !== 'rect') {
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
        if (this.tool === 'rect' && this.rectA) { drag = { ...st, kind: 'rectend' }; return; }
        if (this.tool === 'rect') { const p = this.planeHit(ev, 0); if (p) { const s = this.snapPoint(toPlan(p)); drag = { ...st, kind: 'rect', a: s }; } return; }
        drag = { ...st, kind: 'drawclick' }; return;
      }
      if (this.facadeMode && this.tool === 'select' && ev.button === 0 && !ev.shiftKey) { drag = { ...st, kind: 'orbit', facade: true, o: { ...this.orbit, t: this.orbit.t.clone() } }; return; }
      if (this.terrace?.active() && ev.button === 0 && !ev.shiftKey) { drag = this.terrace.down(ev) ? { ...st, kind: 'terrace' } : { ...st, kind: 'orbit', o: { ...this.orbit, t: this.orbit.t.clone() } }; return; }
      if (ev.button === 0 && !ev.shiftKey && !this.preview) {
        const ray = this.rayAt(ev);
        const hh = this.pickHandle(ray);
        if (hh && hh.object.userData.h.kind.startsWith('street')) {
          const h = hh.object.userData.h; if (h.kind === 'streetpoint' && (ev.altKey || ev.ctrlKey || ev.metaKey)) { if (this.streetEdit.points.length > 2) this.cb.streetEdited?.(this.streetEdit.points.filter((_, i) => i !== h.i)); return; }
          if (h.kind === 'streetmid') this.streetEdit.points.splice(h.i + 1, 0, toPlan(hh.object.position)); drag = { ...st, kind: 'streetpoint', i: h.kind === 'streetmid' ? h.i + 1 : h.i, fresh: h.kind === 'streetmid' }; return;
        }
        if (hh && hh.object.userData.h.kind.startsWith('plot')) {
          drag = { ...st, kind: hh.object.userData.h.kind === 'plotmid' ? 'plotmid' : 'plotcorner', h: hh.object.userData.h };
          if (!this.beginPlotEdit(drag, ev)) drag = null;
          return;
        }
        if (hh) {
          if (hh.object.userData.h.kind === 'face' && this.faceLimited()) { drag = { ...st, kind: 'facerange', h: hh.object.userData.h, p0: hh.point.clone(), dist: 0 }; this.showFaceHover(null); return; }
          drag = { ...st, kind: hh.object.userData.h.kind, h: hh.object.userData.h, p0: hh.point.clone() }; this.begin(drag); return;
        }
        const object=ray.intersectObjects(this.gUnits.children,false).find(hit=>hit.object.userData.scope);
        if(object){drag={...st,kind:'scopepick',scope:object.object.userData.scope};return;}
        const hm = ray.intersectObjects(this.gMass.children, true).find(hit=>hit.object.userData.mass);
        if (hm) {
          const id = hm.object.userData.mass;
          if (this.facesMode && id !== this.sel) this.cb.select?.(id);          // Push / pull works on any building at once
          if (id === this.sel&&!this.scopeSelection&&!this.locked) {
            // a wall of the selected building: push or pull that face; the roof: move the building
            const face = this.wallFaceAt(hm);
            if (face && this.faceLimited(face.edge)) { drag = { ...st, kind: 'facerange', h: { kind: 'face', edge: face.edge, n: face.n }, p0: hm.point.clone(), dist: 0 }; this.showFaceHover(null); return; }
            if (face) { drag = { ...st, kind: 'face', h: { kind: 'face', edge: face.edge, n: face.n }, p0: hm.point.clone() }; this.begin(drag); return; }
            if (this.facesMode && this.isRoof(hm)) { drag = { ...st, kind: 'height', roof: true, h: { kind: 'height' }, p0: hm.point.clone() }; this.begin(drag); return; }
            drag = { ...st, kind: this.facesMode ? 'still' : 'move', roof: this.isRoof(hm), p0: hm.point.clone(), y: hm.point.y }; this.begin(drag); return;
          }
          drag = { ...st, kind: 'pick', id }; return;
        }
        const hctx = this.contextMeshes?.length ? ray.intersectObjects(this.contextMeshes, false)[0] : null;
        if (hctx && (ev.ctrlKey || ev.metaKey)) {
          drag = { ...st, kind: 'ctxpick', ctxIdx: hctx.object.userData.ctxIdx }; return;
        }
        const hplot = this.plotMeshes?.length ? ray.intersectObjects(this.plotMeshes, false)[0] : null;
        if (hplot && this.tool === 'select' && !this.locked) {
          drag = { ...st, kind: 'plotpick' };
          return;
        }
      }
      drag = { ...st, kind: ev.button === 2 || ev.button === 1 || ev.shiftKey ? 'pan' : 'orbit', o: { ...this.orbit, t: this.orbit.t.clone() } };
    });
    el.addEventListener('pointermove', (ev) => {
      if ((['draw','rect','path','calibrate','villaline'].includes(this.tool)) && !drag) this.drawHover(ev);
      if (this.tool === 'rect' && this.rectA && (!drag || drag.kind === 'rectend')) { const p = this.planeHit(ev, 0); if (p) this.stretchRect(this.rectA, this.snapPoint(toPlan(p))); }
      if (!drag) { this.hover(ev); return; }
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.kind === 'plotpick' && drag.moved) {
        drag.kind = 'orbit';
        drag.o = { ...this.orbit, t: this.orbit.t.clone() };
      }
      if (drag.kind === 'orbit') {
        this.turned = true; this.orbit.th = drag.o.th - dx * 0.006; this.orbit.ph = Math.max(0.0001, Math.min(1.53, drag.o.ph - dy * 0.006)); this.place();
      } else if (drag.kind === 'pan') {
        const k = this.orbit.r * 0.0015;
        const right = new THREE.Vector3().setFromMatrixColumn(this.cam.matrix, 0); right.y = 0; right.normalize();
        const fwd = new THREE.Vector3().setFromMatrixColumn(this.cam.matrix, 1); fwd.y = 0;
        if (fwd.lengthSq() < 1e-6) fwd.crossVectors(new THREE.Vector3(0, 1, 0), right);
        fwd.normalize();
        this.orbit.t.copy(drag.o.t).addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k); this.place();
      } else if (drag.kind === 'rect') {
        const p = this.planeHit(ev, 0); if (!p) return;
        if (drag.moved) { drag.b = this.snapPoint(toPlan(p)); this.stretchRect(drag.a, drag.b); }
      } else if (drag.kind === 'height') this.dragHeight(ev, drag);
      else if (drag.kind === 'face') this.dragFace(ev, drag);
      else if (drag.kind === 'facerange') this.dragFaceRange(ev, drag);
      else if (drag.kind === 'streetpoint') { const p = this.planeHit(ev, 0); if (p) { this.streetEdit.points[drag.i] = this.snapPoint(toPlan(p)).slice(0, 2); this.buildHandles(); } }
      else if (drag.kind === 'terrace') { if (drag.moved) this.terrace?.drag(ev); }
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
      if (d.kind === 'streetpoint') { if (d.moved || d.fresh) this.cb.streetEdited?.(this.streetEdit.points); return; }
      if (!d.moved && ['plotpick', 'orbit', 'pick', 'move', 'still', 'face'].includes(d.kind) && this.tool === 'select' && ev.button === 0) { const p = this.planeHit(ev, 0); if (p && this.cb.groundClick?.(toPlan(p), d.kind === 'plotpick' || d.kind === 'orbit')) { if (!['plotpick', 'orbit', 'pick'].includes(d.kind)) this.cb.cancel?.(); return; } }
      if (d.kind === 'terrace') { this.terrace?.up(d.moved); return; }
      if (d.facade) { if (!d.moved) this.cb.facadeClick?.(this.facadeRay(ev)); return; }
      if (d.kind === 'drawclick' && !d.moved) this.drawClick(ev);
      else if (d.kind === 'rect') {
        if (d.moved) this.finishRect();
        else { this.rectA = d.a; this.draft = [d.a]; this.cursor = null; this.renderDraft(); this.hint = ''; this.cb.hint?.(); }       // a click: the second click sets the opposite corner
      } else if (d.kind === 'rectend') {
        const p = this.planeHit(ev, 0); if (p) this.stretchRect(this.rectA, this.snapPoint(toPlan(p)));
        if (this.draft.length === 4) this.finishRect();
      } else if (d.kind === 'plotcorner' || d.kind === 'plotmid') this.endPlotEdit(d);
      else if(d.kind==='scopepick'&&!d.moved){this.cb.selectScope?.(d.scope);}
      else if (d.kind === 'pick' && !d.moved) { this.cb.selectPlot?.(false); this.cb.selectContext?.(null); this.cb.select?.(d.id); }
      else if (d.kind === 'ctxpick' && !d.moved) { this.cb.selectPlot?.(false); this.cb.select?.(null); this.cb.selectContext?.(d.ctxIdx); }
      else if (d.kind === 'plotpick' && !d.moved) { this.cb.select?.(null); this.cb.selectContext?.(null); this.cb.selectPlot?.(true); }
      else if (d.kind === 'orbit' && !d.moved && (this.sel != null || this.selCtx != null || this.selPlot) && this.tool === 'select') { this.cb.select?.(null); this.cb.selectContext?.(null); this.cb.selectPlot?.(false); }
      else if (d.kind === 'facerange') {
        this.showFaceHover(null); this.hint = ''; this.cb.hint?.();
        const m = this.selected(), r = this.faceRangeActive() ? this.faceRange : { from: 0, through: (m?.floors || 1) - 1 };
        if (!d.moved) this.cb.pickPart?.({ kind: 'wall', edge: d.h.edge });
        else if (Math.abs(d.dist) >= 0.1) this.cb.faceRange?.(d.h.edge, r.from, r.through, d.dist);
      }
      else if (['height', 'face', 'move', 'vertex', 'curve', 'pathpoint', 'pathwidth'].includes(d.kind)) { this.hint = ''; this.cb.hint?.(); if (d.moved && d.changed) this.cb.commit?.(); else this.cb.cancel?.(); if (!d.moved && d.kind === 'face') this.cb.pickPart?.({ kind: 'wall', edge: d.h.edge }); else if (!d.moved && d.roof) this.cb.pickPart?.({ kind: 'roof' }); }
      else if (d.kind === 'still') this.cb.cancel?.();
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

  // ---- the street being edited: { points, curved } or null; its points are dragged, a small dot adds a point, Alt+click removes one
  setStreet(street) { this.streetEdit = street ? structuredClone(street) : null; this.buildHandles(); this.need = true; }
  buildStreetHandles() {
    const g = this.gHandles, r = this.streetEdit.points, sz = Math.max(0.9, Math.min(3.2, this.span * 0.013)); this.hs = sz;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(streetLine(this.streetEdit).map((q) => W(q.p[0], q.p[1], 0.35))), new THREE.LineBasicMaterial({ color: 0x0f766e, depthTest: false })); line.renderOrder = 20; line.userData.h = { base: 0x0f766e }; line.raycast = () => {}; g.add(line);
    const dot = (p, size, color, h) => { const s = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false })); s.position.copy(W(p[0], p[1], 0.35)); s.renderOrder = h.kind === 'streetpoint' ? 22 : 21; s.userData.h = { ...h, base: color }; g.add(s); };
    r.forEach((p, i) => dot(p, sz * 0.62, 0xffffff, { kind: 'streetpoint', i }));
    for (let i = 0; i + 1 < r.length; i++) if (Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]) > 6) dot(nearLine(this.streetEdit, i), sz * 0.42, 0x0f766e, { kind: 'streetmid', i });
    this.need = true;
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

  // ---- the facade panel is open: a click chooses a wall or a window, a drag turns the view, nothing is pushed or pulled
  /** The Terrace tool (terrace-tool.js) takes the pointer while it is on; null gives it back. */
  setTerrace(control) { this.terrace = control || null; this.showFaceHover(null); this.showRoofHover(null); this.hint = ''; this.cb.hint?.(); this.canvas.style.cursor = 'default'; this.buildHandles(); this.need = true; }
  setFacadeMode(on) { if (!!on === !!this.facadeMode) return; this.facadeMode = !!on; this.showFaceHover(null); this.canvas.style.cursor = on ? 'pointer' : 'default'; this.buildHandles(); this.need = true; }
  /** The ray under the pointer in plan coordinates (z up), and the other building it meets first, if any. */
  facadeRay(ev) {
    const ray = this.rayAt(ev), { origin: o, direction: d } = ray.ray, hit = ray.intersectObjects(this.gMass.children, true).find((h) => h.object.userData.mass && h.object.userData.mass !== this.sel);
    return { o: [o.x, -o.z, o.y], d: [d.x, -d.z, d.y], other: hit ? { id: hit.object.userData.mass, s: hit.distance } : null };
  }
  /** Outlines on the facade: [{ path, from, to, z0, z1, kind: 'wall' | 'window' | 'hover' }], or null. */
  setFacadeMarks(list) {
    if (this.facadeMarks) { this.scene.remove(this.facadeMarks); this.facadeMarks.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.facadeMarks = null; }
    this.need = true; if (!list?.length) return;
    const g = new THREE.Group(), add = (o) => { o.renderOrder = 19; o.raycast = () => {}; g.add(o); };
    for (const q of list) {
      const n = Math.max(1, Math.min(48, Math.ceil(Math.abs(q.path.bow || 0) > 1e-4 ? (q.to - q.from) / 1.5 : 1))), pts = Array.from({ length: n + 1 }, (_, i) => { const { p, n: out } = q.path.at(q.from + (q.to - q.from) * i / n); return [p[0] + out[0] * 0.12, p[1] + out[1] * 0.12]; });
      const line = q.kind === 'wall' ? 0xb45309 : q.kind === 'hover' ? 0xffffff : 0x0b6bff, ring = [...pts.map((p) => W(p[0], p[1], q.z0)), ...pts.slice().reverse().map((p) => W(p[0], p[1], q.z1))];
      add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color: line, depthTest: false })));
      if (q.kind === 'wall') continue;
      const tri = pts.slice(0, -1).flatMap((a, i) => { const b = pts[i + 1], A = W(a[0], a[1], q.z0), B = W(b[0], b[1], q.z0), C = W(b[0], b[1], q.z1), D = W(a[0], a[1], q.z1); return [A, B, C, A, C, D]; });
      add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(tri), new THREE.MeshBasicMaterial({ color: q.kind === 'hover' ? 0xffffff : 0x2f80ed, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthTest: false })));
    }
    this.facadeMarks = g; this.scene.add(g);
  }

  hover(ev) {
    if (this.facadeMode && this.tool === 'select') { this.cb.facadeHover?.(this.facadeRay(ev)); this.canvas.style.cursor = 'pointer'; return; }
    if (this.terrace?.active()) { this.terrace.hover(ev); return; }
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
    let roof = false;
    if (!hh && this.facesMode && !this.preview && !this.scopeSelection) {      // Push / pull: any wall or roof of any building
      const hm = ray.intersectObjects(this.gMass.children, true).find((hit) => hit.object.userData.mass), m = hm && this.masses.find((q) => q.id === hm.object.userData.mass);
      if (m) { face = this.wallFaceAt(hm, m); if (face) face.m = m; roof = !face && this.isRoof(hm) ? m : false; }
    }
    this.showFaceHover(face);
    if (this.facesMode) this.showRoofHover(roof || null);
    if (this.tool === 'select') this.canvas.style.cursor = hh ? 'grab' : face ? 'move' : roof ? 'ns-resize' : (hctx ? 'pointer' : 'default');
    const fr = face && this.faceRangeActive() ? this.faceRange : null;
    const hint = roof ? tr('shape.hint_roof', 'Drag the roof up or down to change storeys · click it for roof shapes') : face ? `${tr('shape.hint_wall', 'Drag this wall to push or pull it · click it to type a distance')}${fr ? ` (${fr.from + 1}–${fr.through + 1})` : ''}` : '';
    if (hint !== (this.faceHint || '')) { this.faceHint = hint; this.hint = hint; this.cb.hint?.(); }
  }

  /** Floors the face push/pull applies to: null = the whole building, or {from, through} (0 = ground, inclusive). */
  setFaceRange(range) { this.faceRange = range && Number.isInteger(range.from) && Number.isInteger(range.through) ? { from: range.from, through: range.through } : null; this.faceHoverKey = null; this.showFaceHover(null); }
  /** Push / pull tool: walls and roofs of every building react directly, without the handles. */
  setFacesMode(on) { this.facesMode = !!on; this.showFaceHover(null); this.showRoofHover(null); this.buildHandles(); this.need = true; }
  /** Only a stretch of one wall is moved: { edge, from, to } in metres along it, or null. */
  setFacePart(part) { this.facePart = part || null; this.faceHoverKey = null; this.showFaceHover(null); }
  faceLimited(edge = null) { return this.faceRangeActive() || !!(this.facePart && (edge === null || this.facePart.edge === edge)); }
  isRoof(hit) { if (hit.object.userData.roof) return true; if (!hit.face) return false; const y = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y; const m = this.masses.find((q) => q.id === hit.object.userData.mass); return y > 0.3 && !!m && hit.point.y > (m.base || 0) + bodyHeight(m) - 0.6; }
  /** The wall or roof that is chosen for editing stays marked. */
  setPart(part) {
    this.part = part || null;
    if (this.partMesh) { this.scene.remove(this.partMesh); this.partMesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.partMesh = null; }
    const m = part && this.selected(); this.need = true; if (!m) return;
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: part.kind === 'roof' && hasRoofShape(m) ? 0 : 0.34, side: THREE.DoubleSide, depthTest: false }), line = new THREE.LineBasicMaterial({ color: 0xb45309, depthTest: false });
    const add = (pts) => { const geo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: pts.length - 2 }, (_, i) => [pts[0], pts[i + 1], pts[i + 2]]).flat()); const q = new THREE.Mesh(geo, mat); q.renderOrder = 18; g.add(q); const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), line); l.renderOrder = 19; g.add(l); };
    if (part.kind === 'wall') {
      const r = m.outline?.points || m.shapes[0]?.outer; if (!r?.[part.edge]) return;
      const a = r[part.edge], b = r[(part.edge + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], rng = this.faceRangeActive() ? this.faceRange : null, cut = this.facePart?.edge === part.edge ? this.facePart : { from: 0, to: L };
      const at = (t, h) => W(a[0] + (b[0] - a[0]) * t / L + n[0] * 0.1, a[1] + (b[1] - a[1]) * t / L + n[1] * 0.1, h), z0 = rng ? floorBase(m, rng.from) : m.base || 0, z1 = rng ? floorBase(m, rng.through + 1) : (m.base || 0) + bodyHeight(m);
      add([at(cut.from, z0), at(cut.to, z0), at(cut.to, z1), at(cut.from, z1)]);
    } else this.roofOutline(m, g, mat, line, add);
    this.partMesh = g; this.scene.add(g);
  }
  roofOutline(m, g, mat, line, add) {
    const faces = roofFaces(m), top = (m.base || 0) + bodyHeight(m) + 0.12;
    if (faces.length) { for (const f of faces) add(f.map(([x, y, z]) => W(x, y, z + 0.08))); return; }
    for (const s of m.shapes) { const geo = new THREE.ShapeGeometry(shapeOf(s)); geo.rotateX(-Math.PI / 2); const q = new THREE.Mesh(geo, mat); q.position.y = top; q.renderOrder = 18; g.add(q); const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(s.outer.map((p) => W(p[0], p[1], top))), line); l.renderOrder = 19; g.add(l); }
  }
  showRoofHover(m) {
    const key = m ? `${m.id}` : ''; if (key === (this.roofHoverKey || '')) return; this.roofHoverKey = key;
    if (this.roofHoverMesh) { this.scene.remove(this.roofHoverMesh); this.roofHoverMesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.roofHoverMesh = null; }
    if (m) {
      const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x2f80ed, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthTest: false }), line = new THREE.LineBasicMaterial({ color: 0x2f80ed, depthTest: false });
      this.roofOutline(m, g, mat, line, (pts) => { const q = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(Array.from({ length: pts.length - 2 }, (_, i) => [pts[0], pts[i + 1], pts[i + 2]]).flat()), mat); q.renderOrder = 18; g.add(q); });
      this.roofHoverMesh = g; this.scene.add(g);
    }
    this.need = true;
  }
  faceRangeActive() {
    const m = this.selected(), r = this.faceRange;
    return !!(m && r && r.from >= 0 && r.through >= r.from && r.through < m.floors && !(r.from === 0 && r.through === m.floors - 1));
  }
  /** A face drag on a floor range: nothing changes until release; the blue panel shows where the face will be. */
  dragFaceRange(ev, d) {
    const m = this.selected(); if (!m) return;
    const p = this.planeHit(ev, d.p0.y); if (!p) return;
    const [nx, ny] = d.h.n, r = this.faceRangeActive() ? this.faceRange : { from: 0, through: m.floors - 1 };
    d.dist = this.sn((p.x - d.p0.x) * nx + (-p.z + d.p0.z) * ny);
    const o = m.outline?.points || m.shapes[0].outer, i = d.h.edge;
    this.faceHoverKey = null;
    const A = o[i], B = o[(i + 1) % o.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, cut = this.facePart?.edge === i ? this.facePart : { from: 0, to: L }, on = (t) => [A[0] + (B[0] - A[0]) * t / L, A[1] + (B[1] - A[1]) * t / L];
    this.showFaceHover({ edge: i, n: d.h.n, a: on(cut.from), b: on(cut.to) }, d.dist);
    this.live(`Face ${d.dist >= 0 ? '+' : ''}${d.dist.toFixed(2)} m on floors ${r.from + 1}–${r.through + 1} · release to apply`);
  }

  /** The wall face of the selected building under a ray hit: {edge, n, a, b}, or null on the roof or a shape that has no editable faces. */
  wallFaceAt(hit, m = this.selected()) {
    if (!m || m.pathDefinition || m.shapes.length !== 1 || !hit.face || hit.object.userData.roof || hit.point.y > (m.base || 0) + bodyHeight(m) + 0.05) return null;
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
    const key = face ? `${face.m?.id ?? this.sel}:${face.edge}:${shift}` : '';
    if (key === (this.faceHoverKey || '')) return;
    this.faceHoverKey = key;
    if (this.faceHoverMesh) { this.scene.remove(this.faceHoverMesh); this.faceHoverMesh.geometry.dispose(); this.faceHoverMesh.material.dispose(); this.faceHoverMesh = null; }
    const m = face && (face.m || this.selected());
    if (m) {
      const rng = this.faceRangeActive() ? this.faceRange : null;
      const top = rng ? floorBase(m, rng.through + 1) : (m.base || 0) + bodyHeight(m), base = rng ? floorBase(m, rng.from) : (m.base || 0), off = 0.12 + shift, [nx, ny] = face.n;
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
    this.showFaceHover?.(null); this.showRoofHover?.(null); this.faceHint = '';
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

  /** The rectangle between two opposite corners, as it will be. */
  stretchRect(a, b) {
    this.rectB = b; this.draft = [a, [b[0], a[1]], b, [a[0], b[1]]]; this.cursor = null; this.renderDraft(true);
    this.hint = `${Math.abs(b[0] - a[0]).toFixed(1)} × ${Math.abs(b[1] - a[1]).toFixed(1)} m`; this.cb.hint?.();
  }
  finishRect() {
    const pts = this.draft; this.draft = []; this.rectA = null; this.renderDraft(); this.hint = '';
    if (pts.length === 4 && P.ringArea(pts) > 8) this.cb.addShape?.(P.ccw(pts.map((q) => [q[0], q[1]])));
    this.cb.hint?.();
  }
  /** A typed length: the next side in the direction of the pointer, or (without a pointer) the side that was drawn last. */
  typeLength(v) {
    const next = typedPoint(this.draft, this.cursor, v); if (!next) return false;
    this.draft = next; this.cursor = null; this.renderDraft(); this.cb.hint?.(); return true;
  }
  /** Typed width and depth of the rectangle, on the side where the pointer is. */
  typeSize(w, d) {
    if (!this.rectA || !(w > 0) || !(d > 0)) return false;
    const a = this.rectA, b = this.draft.length === 4 ? this.rectB : null; this.stretchRect(a, [a[0] + (b && b[0] < a[0] ? -w : w), a[1] + (b && b[1] < a[1] ? -d : d)]); this.finishRect(); return true;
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
    } else this.hint = '';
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
    if (!P.isSimple(r) || Math.abs(P.area2(r)) < 4) { this.hint = tr('draw.crosses', 'These lines cross. Click one more corner, or press Backspace to take the last one away.'); this.cb.hint?.(); this.cb.crosses?.(this.hint); return; }      // nothing drawn is lost
    this.draft = []; this.cursor = null; this.renderDraft();
    this.cb.addShape?.(r);
  }
  cancelDraft() { const had=this.draft.length>0;this.rectA=null;this.draft=[];this.cursor=null;this.hint='';this.renderDraft();this.cb.hint?.();return had; }

}

/** Half way between two points of a street, on its line. */
function nearLine(s, i) { const l = streetLine(s), at = (p) => l.reduce((a, q) => { const v = Math.hypot(q.p[0] - p[0], q.p[1] - p[1]); return v < a.v ? { v, d: q.d } : a; }, { v: Infinity, d: 0 }).d, m = (at(s.points[i]) + at(s.points[i + 1])) / 2; return l.reduce((a, q) => (Math.abs(q.d - m) < Math.abs(a.d - m) ? q : a)).p; }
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
