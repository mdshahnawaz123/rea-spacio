import { buildingGrid } from './structure.js';
import { floorBase, bodyHeight, storeyHeight, buildingParts, roofFrame, roofElevation, detailsOf, floorUse, floorIndex, floorLayout } from './parametric.js';
// Automatic drawings: numbered A3 sheets (cover, site plan, basement parking, floor plans, elevations,
// sections) as SVG for viewing / printing to PDF, and DXF in real-world metres.
import * as P from './poly.js';
import { USES, UNIT_TYPES, massTop } from './model.js';
import { unitLabel } from './layout.js';
import { DXF } from './dxf.js';
import { contours, heightAt, baseOf } from './terrain.js';
import { H, N } from './util.js';

const PAPER = { w: 420, h: 297 };
const AREA = { x: 12, y: 12, w: 318, h: 273 };            // drawing area, title block on the right
const SCALES = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000];
const UCOL = Object.fromEntries(UNIT_TYPES.map((t) => [t.key, t.css]));
UCOL.key = '#d8c8f0';

const ST = {
  plot: 'fill:none;stroke:#c0392b;stroke-width:.35',
  setback: 'fill:none;stroke:#d49a1c;stroke-width:.25;stroke-dasharray:2 1',
  ctx: 'fill:#e4e4e4;stroke:#9a9a9a;stroke-width:.15',
  road: 'fill:#f0f0f0;stroke:none',
  green: 'fill:#e3efd9;stroke:none',
  water: 'fill:#dbe9f6;stroke:none',
  outline: 'fill:none;stroke:#111;stroke-width:.6',
  unit: 'stroke:#333;stroke-width:.18',
  room: 'fill:none;stroke:#777;stroke-width:.06',
  bayLost: 'stroke:#c0392b;stroke-width:.12;stroke-dasharray:.5 .3',
  balcony: 'stroke:#65a30d;stroke-width:.08;stroke-dasharray:.6 .4',
  lobby: 'stroke:#3b82f6;stroke-width:.12',
  core: 'fill:#5a5a5a;stroke:#222;stroke-width:.3',
  corr: 'fill:#ececec;stroke:#a0a0a0;stroke-width:.12',
  face: 'fill:#fff;stroke:#222;stroke-width:.25',
  faceCtx: 'fill:#f3f3f3;stroke:#aaa;stroke-width:.15',
  floor: 'fill:none;stroke:#8a8a8a;stroke-width:.1',
  win: 'fill:#d6e6f3;stroke:#6f8fac;stroke-width:.08',
  cut: 'fill:#2b2b2b;stroke:#000;stroke-width:.35',
  slab: 'fill:none;stroke:#fff;stroke-width:.18',
  ground: 'fill:none;stroke:#000;stroke-width:.7',
  basement: 'fill:#f1f1f1;stroke:#555;stroke-width:.2;stroke-dasharray:1.5 1',
  bay: 'fill:none;stroke:#7a7a7a;stroke-width:.12',
  aisle: 'fill:#f3f3f3;stroke:none',
  ramp: 'fill:#d9d9d9;stroke:#555;stroke-width:.2',
  cutline: 'fill:none;stroke:#d63b3b;stroke-width:.3;stroke-dasharray:4 1 1 1',
  grid: 'fill:none;stroke:#5b8fd6;stroke-width:.12;stroke-dasharray:3 1 .5 1',
  dim: 'fill:none;stroke:#444;stroke-width:.12',
  contour: 'fill:none;stroke:#b4ab95;stroke-width:.12',
  contourMajor: 'fill:none;stroke:#9a8f75;stroke-width:.25',
  exground: 'fill:none;stroke:#7a6b4a;stroke-width:.35;stroke-dasharray:2 1',
};
const LAYER = { plot: ['A-SITE-PLOT', 1], setback: ['A-SITE-SETBACK', 2], ctx: ['A-CONTEXT', 8], road: ['A-ROADS', 9], green: ['A-GREEN', 3], water: ['A-WATER', 5],
  outline: ['A-WALL', 7], unit: ['A-AREA-UNITS', 30], room: ['A-AREA-ROOMS', 9], bayLost: ['A-PARK-BAYS-NOT-COUNTED', 1], balcony: ['A-AREA-BALCONY', 3], lobby: ['A-AREA-LOBBY', 5], core: ['A-CORE', 250], corr: ['A-CORRIDOR', 9], face: ['A-ELEV', 7], faceCtx: ['A-ELEV-CONTEXT', 8], floor: ['A-ELEV-FLOOR', 9],
  win: ['A-GLAZ', 4], cut: ['A-SECT-CUT', 7], slab: ['A-SECT-SLAB', 7], ground: ['A-GRND', 7], basement: ['A-BASEMENT', 8], bay: ['A-PARK-BAYS', 8], aisle: ['A-PARK-AISLE', 9],
  ramp: ['A-PARK-RAMP', 8], contour: ['C-TOPO-MINR', 9], contourMajor: ['C-TOPO-MAJR', 8], exground: ['C-TOPO-SECT', 8], cutline: ['A-SECT-LINE', 1], grid: ['S-GRID', 5], dim: ['A-DIMS', 7], text: ['A-TEXT', 7] };

// ------------------------------------------------------------------ view builders (model units: metres)
function ringPrims(R, cls, extra = {}) { const o = []; for (const s of R) { o.push({ t: 'poly', pts: s.outer, closed: true, cls, ...extra }); for (const h of s.holes || []) o.push({ t: 'poly', pts: h, closed: true, cls, hole: true, ...extra }); } return o; }
const shapeFill = (s, cls, fill) => ({ t: 'path', shape: s, cls, fill });

function contextPrims(project) {
  const c = project.site.context || {}, o = [];
  (c.waters || []).forEach((r) => o.push({ t: 'poly', pts: r, closed: true, cls: 'water' }));
  (c.greens || []).forEach((r) => o.push({ t: 'poly', pts: r, closed: true, cls: 'green' }));
  (c.roads || []).forEach((rd) => P.strip(rd.pts, rd.width || 7).forEach((s) => o.push(shapeFill(s, 'road'))));
  (c.buildings || []).forEach((b) => o.push({ t: 'poly', pts: b.outer, closed: true, cls: 'ctx' }));
  return o;
}

function sitePlan(project, D) {
  const o = [...contextPrims(project)];
  const T = project.site.terrain;
  if (T) {
    const pb = P.bbox(D.plot[0].outer), pad = Math.max(40, Math.max(pb.w, pb.h) * 0.4);
    const inside = (p) => p[0] > pb.x0 - pad && p[0] < pb.x1 + pad && p[1] > pb.y0 - pad && p[1] < pb.y1 + pad;
    const rng = Math.max(...T.z) - Math.min(...T.z);
    for (const c of contours(T, rng > 40 ? 5 : rng > 10 ? 1 : 0.5)) {
      let labelled = false;
      for (const [a, b] of c.segs) if (inside(a) && inside(b)) {
        o.push({ t: 'poly', pts: [a, b], closed: false, cls: c.major ? 'contourMajor' : 'contour' });
        if (c.major && !labelled) { o.push({ t: 'text', p: a, s: N(c.level, 1), size: 1.5, color: '#8a7f65' }); labelled = true; }
      }
    }
  }
  o.push(...ringPrims(D.plot, 'plot'), ...ringPrims(D.buildable, 'setback'));
  const ms = [...D.masses].sort((a, b) => a.top - b.top);
  ms.forEach((x, i) => {
    for (const s of x.m.shapes) o.push(shapeFill(s, 'outline', USES[x.m.use]?.css + '55'));
  });
  ms.forEach((x) => {
    const c = P.regionCentroid(x.m.shapes);
    o.push({ t: 'text', p: c, s: `${x.storeys}F`, size: 2.6, bold: true });
    o.push({ t: 'text', p: [c[0], c[1]], s: `+${N(x.top, 1)}`, size: 1.8, dy: 3 });
  });
  // plot edge lengths
  const r = D.plot[0].outer, cc = P.centroid(r);
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 4) continue;
    let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if ((mx + nx - cc[0]) ** 2 + (my + ny - cc[1]) ** 2 < (mx - cc[0]) ** 2 + (my - cc[1]) ** 2) { nx = -nx; ny = -ny; }
    o.push({ t: 'text', p: [mx + nx * 2.5, my + ny * 2.5], s: `${N(L, 2)}`, size: 1.9, rot: Math.atan2(b[1] - a[1], b[0] - a[0]), color: '#c0392b' });
  }
  (project.site.context?.roads || []).filter((rd) => rd.name).slice(0, 12).forEach((rd) => {
    const m = rd.pts[Math.floor(rd.pts.length / 2)], n = rd.pts[Math.min(rd.pts.length - 1, Math.floor(rd.pts.length / 2) + 1)];
    o.push({ t: 'text', p: m, s: rd.name, size: 1.8, rot: Math.atan2(n[1] - m[1], n[0] - m[0]), color: '#777' });
  });
  return o;
}

/** A saved surface layout (residential workflow) as revalidated against the current design: counted bays,
 *  bays that are no longer reachable (with the reason), the usable aisle network and the entry. */
function storedParkingPlan(D, acc) {
  const o = [...ringPrims(D.plot, 'plot')];
  acc.drivable.forEach((s) => o.push(shapeFill(s, 'aisle')));
  acc.reachable.forEach((s) => o.push({ t: 'path', shape: s, cls: 'aisle', fill: '#dcecf9' }));
  for (const st of acc.stalls) for (const s of st.shape) {
    o.push({ t: 'poly', pts: s.outer, closed: true, cls: st.status === 'reachable' ? 'bay' : 'bayLost', fill: st.status === 'reachable' ? '#e6f4e6' : '#f6d0bc' });
  }
  // building outlines only (no fill), so bays lost under a building stay visible
  for (const x of D.masses) for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline' });
  for (const e of acc.entries) {
    const pts = e.route || [e.from, e.to];
    if (pts?.length >= 2) o.push({ t: 'poly', pts, closed: false, cls: 'cutline' }, { t: 'text', p: pts[0], s: `ENTRY (${e.kind}${e.valid ? '' : ' — blocked'})`, size: 1.8, bold: true });
  }
  const b = P.bbox(P.regionPts(D.plot));
  const lost = acc.stalls.filter((x) => x.status !== 'reachable');
  o.push({ t: 'text', p: [b.x0, b.y0 - 4], s: `${acc.bays} of ${acc.recorded} recorded bays reachable (green); ${lost.length} not counted (red). Entry: ${acc.entryStatus}.`, size: 2, bold: true });
  o.push({ t: 'text', p: [b.x0, b.y0 - 7.5], s: 'Plan-geometry connectivity only; swept paths, turning radii and the road connection are not verified.', size: 1.6 });
  return o;
}

function basementPlan(project, D, L=D.parking.layout) {
  const o = [];
  o.push(...ringPrims(D.plot, 'plot'));
  (L.islands||[]).forEach(s=>o.push(shapeFill(s,'green')));
  L.aisles.forEach((s) => o.push(shapeFill(s, 'aisle')));
  (L.accessAisles||[]).forEach(s=>o.push({t:'path',shape:s,cls:'bay',fill:'#dcecf9'}));
  L.bays.forEach((s,i)=>{const kind=L.bayTags?.[i]?.kind;o.push({t:'poly',pts:s.outer,closed:true,cls:'bay',...(kind==='accessible'?{fill:'#b8d7f4'}:kind==='ev'?{fill:'#cde9d1'}:{})});if(kind==='accessible'||kind==='ev')o.push({t:'text',p:P.regionCentroid([s]),s:kind==='accessible'?'AC':'EV',size:1.6,rot:0});});
  L.ramp.forEach((s) => o.push(shapeFill(s, 'ramp')));
  (L.cores || []).forEach((s) => o.push(shapeFill(s, 'core')));
  o.push(...ringPrims(L.region, 'outline'));
  if(L.allocation?.accessibleTarget||L.allocation?.evTarget){const b=P.bbox(P.regionPts(L.region).length?P.regionPts(L.region):[[0,0]]);o.push({t:'text',p:[b.x0,b.y0-4],s:'Concept bay provisions only; pedestrian routes and charger equipment not verified',size:2.4,anchor:'start',rot:0});}
  for(const route of L.pedestrianRoutes||[]){route.region.forEach(shape=>o.push({t:'path',shape,cls:'bay',fill:route.passed?'#cde9d1':'#f6d0bc'}));o.push({t:'text',p:route.points.at(-1),s:(route.name||'')+' PEDESTRIAN — '+(route.passed?'PLAN CLEAR':'REVIEW'),size:1.8,rot:0});}
  for(const entry of L.entries||(L.entry?[L.entry]:[]))if(entry.points.length)o.push({t:'poly',pts:entry.points,closed:false,cls:'cutline'},{t:'text',p:entry.points[0],s:(entry.name?entry.name+' · ':'')+(entry.valid?'ENTRY':'ENTRY — REVIEW'),size:1.8,rot:0});
  if(L.rampConnection){o.push({t:'poly',pts:L.rampConnection.points,closed:false,cls:'cutline'},{t:'text',p:L.rampConnection.points.at(-1),s:'RAMP LINK',size:1.8,rot:0});}
  if (L.ramp.length) o.push({ t: 'text', p: P.regionCentroid(L.ramp), s: 'RAMP', size: 1.8, rot: 0 });
  return o;
}

/** Storey levels: one entry per floor height band, with the volumes present. */
export function levels(D) {
  const cuts = new Set([0]);
  for (const x of D.masses) for (let k = 0; k <= x.m.floors; k++) cuts.add(Math.round((floorBase(x.m,k)) * 100) / 100);
  const hs = [...cuts].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < hs.length - 1; i++) {
    const mid = (hs[i] + hs[i + 1]) / 2;
    const present = D.masses.filter((x) => mid > x.m.base && mid < x.m.base + bodyHeight(x.m));
    if (!present.length) continue;
    out.push({ h: hs[i], top: hs[i + 1], present, sig: present.map(x=>{const k=floorIndex(x.m,mid);return `${x.m.id}:${x.stairs?.length?k:''}:${floorUse(x.m,k)}:${storeyHeight(x.m,k)}:${(x.floorData?.[k]?.layout.units||[]).map(u=>u.area.toFixed(1)).join(',')}:${x.floorData?.[k]?.layout.access?.automatic&&k===0?'entry':''}:${JSON.stringify((x.m.doorPlan?.doors||[]).filter(d=>d.floor===k).map(({floor,...d})=>d))}`;}).join(',') });
  }
  // group consecutive identical levels
  const groups = [];
  for (const l of out) {
    const g = groups[groups.length - 1];
    if (g && g.sig === l.sig) { g.to = groups.length && out.indexOf(l); g.levels.push(l); }
    else groups.push({ sig: l.sig, levels: [l], present: l.present });
  }
  return { list: out, groups };
}

function floorPlan(project, D, group) {
  const o = [];
  o.push(...ringPrims(D.plot, 'plot'), ...ringPrims(D.buildable, 'setback'));
  // volumes not on this level, as a dashed outline for orientation
  for (const x of D.masses) if (!group.present.includes(x)) for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'setback' });
  for (const x of group.present) {
    const k=floorIndex(x.m,group.levels[0].h),L = floorLayout(x,k),use=floorUse(x.m,k);
    for (const s of x.m.shapes) o.push(shapeFill(s, 'outline', '#fafafa'));
    L.corridor.forEach((s) => o.push(shapeFill(s, 'corr')));
    (L.lobby || []).forEach((s) => o.push(shapeFill(s, 'lobby', '#eff6ff'), { t: 'text', p: P.centroid(s.outer), s: `LOBBY ${N(P.shapeArea(s), 1)} m²`, size: 1.6, bold: true }));
    for (const u of L.units) {
      for (const s of u.shape) o.push(shapeFill(s, 'unit', (UCOL[u.type] || '#ddd') + 'aa'));
      // schematic homes carry their measured floor model: balcony, rooms and the area breakdown
      for (const s of u.balcony || []) o.push(shapeFill(s, 'balcony', '#dce8d2'));
      for (const r of u.rooms || []) for (const s of r.shape) o.push(shapeFill(s, 'room', 'none'));
      const c = P.regionCentroid(u.shape);
      const fs = Math.max(1.2, Math.min(2.2, Math.sqrt(u.area) * 0.22));
      o.push({ t: 'text', p: c, s: u.module ? `${u.module} ${N(u.length, 1)}×${N(u.width, 1)}` : unitLabel(u.type), size: fs, bold: true });
      o.push({ t: 'text', p: c, s: u.areas ? `${N(u.areas.internal, 1)} m² int. · ${N(u.areas.balcony, 1)} balc.` : `${N(u.area)} m²`, size: fs * 0.85, dy: fs * 1.2 });
    }
    for(const b of buildingParts(x.m).doors.filter(b=>b.floor===k)){const a=[Math.cos(b.angle)*b.w/2,Math.sin(b.angle)*b.w/2];o.push({t:'poly',pts:[[b.x-a[0],b.y-a[1]],[b.x+a[0],b.y+a[1]]],closed:false,cls:'core'},{t:'text',p:[b.x,b.y],s:`Door ${N(b.w,1)} m`,size:1,dy:-1});}
    if(L.access?.entryPoint)o.push({t:'text',p:L.access.entryPoint,s:'ENTRY',size:1.5,bold:true});
    L.cores.forEach((s) => o.push(shapeFill(s, 'core')));
    L.cores.forEach((s) => o.push({ t: 'text', p: P.centroid(s.outer), s: 'CORE', size: 1.5, color: '#fff' }));
    for(const stair of (x.stairs||[]).filter(s=>s.floor===k&&s.valid)){
      for(const shape of stair.region)o.push(shapeFill(shape,'corr','#ffffff'));
      for(const pts of stair.treads)o.push({t:'poly',pts,closed:false,cls:'room'});
      o.push({t:'poly',pts:stair.path.map(v=>v.p),closed:false,cls:'cutline'},{t:'text',p:stair.path[0].p,s:`UP ${stair.roof?'ROOF':'L'+stair.toFloor} · ${stair.risers}R × ${N(stair.riser,3)} / ${N(stair.going,2)} · CONCEPT`,size:.8,dy:-1});
    }
    // indicative column grid (structure.js): dashed grid lines and 0.6 m columns, with the bay sizes
    if (use !== 'parking') {
      const sg = buildingGrid(x, project);
      if (sg) {
        for (const [a, b] of sg.grid.lines) o.push({ t: 'poly', pts: [a, b], closed: false, cls: 'grid' });
        for (const c of sg.grid.columns) o.push({ t: 'poly', pts: [[c[0] - .3, c[1] - .3], [c[0] + .3, c[1] - .3], [c[0] + .3, c[1] + .3], [c[0] - .3, c[1] + .3]], closed: true, cls: 'core' });
        const lp = sg.grid.lines[0][0];
        o.push({ t: 'text', p: lp, s: `INDICATIVE GRID ${N(sg.grid.spans[0], 1)} × ${N(sg.grid.spans[1], 1)} m · limit ${N(sg.maxSpan, 1)} m · not a structural design`, size: 1, anchor: 'start', dy: -1.5 });
      }
    }
    if (!L.units.length && use !== 'parking') x.m.shapes.forEach((s) => o.push({ t: 'text', p: P.centroid(s.outer), s: `${USES[use]?.label || use} · NIA ${N(L.nia)} m²`, size: 2, bold: true, dy: 4 }));
    for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline' }, ...(s.holes || []).map((h) => ({ t: 'poly', pts: h, closed: true, cls: 'outline' })));
  }
  return o;
}

/** Elevation / section projection: viewer looks along v; a = right-hand axis. */
function projectView(project, D, v, opts = {}) {
  const a = [v[1], -v[0]];
  const pr = (p) => p[0] * a[0] + p[1] * a[1];
  const dp = (p) => p[0] * v[0] + p[1] * v[1];
  const faces = [];
  const wwr = project.units.wwr / 100;
  const addFaces = (shapes, base, top, kind, m) => {
    for (const s of shapes) for (const r of [s.outer, ...(s.holes || [])]) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.05) continue;
      const nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
      if (nx * v[0] + ny * v[1] >= -1e-6) continue;          // facing away from the viewer
      const d = (dp(p) + dp(q)) / 2;
      if (opts.minDepth != null && d < opts.minDepth) continue;
      const s0 = pr(p), s1 = pr(q);
      faces.push({ s0: Math.min(s0, s1), s1: Math.max(s0, s1), base, top, d, kind, m, facing: Math.abs(nx * v[0] + ny * v[1]) });
    }
  };
  const T = project.site.terrain, pl = D.platform || 0;
  const ctxRange = (b) => { const base = baseOf(T, pl, b.outer); const top = (T ? Math.max(...b.outer.map((p) => heightAt(T, p[0], p[1]) - pl)) : 0) + (b.h || 10); return [base, top]; };
  for (const b of project.site.context?.buildings || []) addFaces([{ outer: b.outer, holes: [] }], ...ctxRange(b), 'ctx');
  for (const x of D.masses) addFaces(x.m.shapes, x.m.base, x.m.base+bodyHeight(x.m), 'mass', x.m);
  faces.sort((p, q) => q.d - p.d);
  const o = [];
  for (const f of faces) {
    const pts = [[f.s0, f.base], [f.s1, f.base], [f.s1, f.top], [f.s0, f.top]];
    o.push({ t: 'poly', pts, closed: true, cls: f.kind === 'ctx' ? 'faceCtx' : 'face' });
    if (f.kind !== 'mass') continue;
    const m = f.m;
    for (let k = 1; k < m.floors; k++) { const y = floorBase(m,k); o.push({ t: 'poly', pts: [[f.s0, y], [f.s1, y]], closed: false, cls: 'floor' }); }
    if (!m.details && f.facing > 0.25 && f.s1 - f.s0 > 2) {
      const bay = 3.0, n = Math.max(1, Math.round((f.s1 - f.s0) / bay)), bw = (f.s1 - f.s0) / n;
      for (let k = 0; k < m.floors; k++) {
        if(floorUse(m,k)==='parking')continue;
        const fh=storeyHeight(m,k),wh=fh*.58,ww=Math.min(bw*.86,(wwr*bw*fh)/wh);
        const y0 = floorBase(m,k) + storeyHeight(m,k) * 0.22;
        for (let j = 0; j < n; j++) { const cx = f.s0 + (j + 0.5) * bw; o.push({ t: 'poly', pts: [[cx - ww / 2, y0], [cx + ww / 2, y0], [cx + ww / 2, y0 + wh], [cx - ww / 2, y0 + wh]], closed: true, cls: 'win' }); }
      }
    }
  }
  for(const x of D.masses) if(x.m.details) {
    const parts=buildingParts(x.m);
    for(const face of parts.roof)o.push({t:'poly',pts:face.map(p=>[pr(p),p[2]]),closed:true,cls:'face'});
    for(const light of parts.roofLights)for(const [faces,cls] of [[[light.glass],'win'],[light.frames,'outline'],[light.walls,'face'],[light.cap,'face']])for(const face of faces)o.push({t:'poly',pts:face.map(p=>[pr(p),p[2]]),closed:true,cls});
    for(const [key,cls] of [['doors','outline'],['windows','win'],['frames','outline'],['balconies','outline'],['rails','outline'],['cornices','floor']])for(const b of parts[key]) {
      const normal=[Math.sin(b.angle),-Math.cos(b.angle)];if(normal[0]*v[0]+normal[1]*v[1]>=-1e-6)continue;
      const axis=[Math.cos(b.angle),Math.sin(b.angle)],p0=pr([b.x-axis[0]*b.w/2,b.y-axis[1]*b.w/2]),p1=pr([b.x+axis[0]*b.w/2,b.y+axis[1]*b.w/2]);
      o.push({t:'poly',pts:[[p0,b.z-b.h/2],[p1,b.z-b.h/2],[p1,b.z+b.h/2],[p0,b.z+b.h/2]],closed:true,cls});
    }
  }
  return { o, pr, dp, a, ctxRange };
}

function elevation(project, D, v) {
  const { o, pr } = projectView(project, D, v);
  const xs = D.plot[0].outer.map(pr);
  const x0 = Math.min(...xs) - 15, x1 = Math.max(...xs) + 15;
  o.push({ t: 'poly', pts: [[x0, 0], [x1, 0]], closed: false, cls: 'ground' });
  levelMarks(o, D, x1 + 2);
  return o;
}
function levelMarks(o, D, x) {
  const hs = [...new Set(D.masses.map((m) => Math.round(m.top * 10) / 10))].sort((a, b) => a - b);
  o.push({ t: 'text', p: [x, 0], s: D.earth ? `±0.00 = +${N(D.platform, 2)} m ASL` : '±0.00', size: 1.7, anchor: 'start' });
  hs.forEach((h) => { o.push({ t: 'poly', pts: [[x - 1.5, h], [x, h]], closed: false, cls: 'dim' }); o.push({ t: 'text', p: [x + 0.5, h], s: `+${N(h, 2)}`, size: 1.7, anchor: 'start' }); });
}

/** Section through point c along direction u (plan); the viewer looks along v. */
function section(project, D, c, u) {
  const v = [-u[1], u[0]];
  const a = [v[1], -v[0]];
  const dc = c[0] * v[0] + c[1] * v[1];
  const { o, pr, ctxRange } = projectView(project, D, v, { minDepth: dc });
  // cut volumes
  const cutIntervals = (shape) => {
    const ts = [];
    for (const r of [shape.outer, ...(shape.holes || [])]) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      const dp = (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1], dq = (q[0] - c[0]) * v[0] + (q[1] - c[1]) * v[1];
      if ((dp > 0) === (dq > 0)) continue;
      const t = dp / (dp - dq), x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
      ts.push(x * a[0] + y * a[1]);
    }
    ts.sort((x, y) => x - y);
    const out = [];
    for (let i = 0; i + 1 < ts.length; i += 2) out.push([ts[i], ts[i + 1]]);
    return out;
  };
  const xs = D.plot[0].outer.map(pr);
  const x0 = Math.min(...xs) - 15, x1 = Math.max(...xs) + 15;
  // basements
  const bl = isFinite(D.parking.basements) ? D.parking.basements : 0, bh = project.parking.basement_h;
  for (const iv of cutIntervals({ outer: P.offset(D.plot, -0.6)[0]?.outer || D.plot[0].outer })) {
    for (let k = 1; k <= bl; k++) o.push({ t: 'poly', pts: [[iv[0], -k * bh], [iv[1], -k * bh], [iv[1], -(k - 1) * bh], [iv[0], -(k - 1) * bh]], closed: true, cls: 'basement' });
  }
  for (const x of D.masses) for (const s of x.m.shapes) for (const iv of cutIntervals(s)) {
    const at=sx=>[c[0]+a[0]*(sx-pr(c)),c[1]+a[1]*(sx-pr(c))], frame=roofFrame(x.m);
    const top=[iv[1],iv[0]];
    if(frame && detailsOf(x.m).roof==='gable') {
      const local=sx=>P.rot(at(sx),frame.c,-frame.angle)[1]-frame.c[1], y0=local(iv[0]), y1=local(iv[1]);
      if(y0*y1<0) top.splice(1,0,iv[0]+(iv[1]-iv[0])*(-y0)/(y1-y0));
    }
    o.push({t:'poly',pts:[[iv[0],x.m.base],[iv[1],x.m.base],...top.map(sx=>[sx,roofElevation(x.m,at(sx))])],closed:true,cls:'cut'});
    for (let k = 1; k < x.m.floors; k++) { const y = floorBase(x.m,k); o.push({ t: 'poly', pts: [[iv[0] + 0.3, y], [iv[1] - 0.3, y]], closed: false, cls: 'slab' }); }
  }
  for (const b of project.site.context?.buildings || []) { const [b0, b1] = ctxRange(b); for (const iv of cutIntervals({ outer: b.outer, holes: [] })) o.push({ t: 'poly', pts: [[iv[0], b0], [iv[1], b0], [iv[1], b1], [iv[0], b1]], closed: true, cls: 'cut' }); }
  o.push({ t: 'poly', pts: [[x0, 0], [x1, 0]], closed: false, cls: 'ground' });
  const T = project.site.terrain;
  if (T) {
    // existing ground along the section line, relative to the platform
    const pts = [];
    for (let sx = x0; sx <= x1; sx += 2) { const px = c[0] + a[0] * (sx - (c[0] * a[0] + c[1] * a[1])), py = c[1] + a[1] * (sx - (c[0] * a[0] + c[1] * a[1])); pts.push([sx, heightAt(T, px, py) - (D.platform || 0)]); }
    o.push({ t: 'poly', pts, closed: false, cls: 'exground' });
    o.push({ t: 'text', p: [x0, pts[0][1] + 1.5], s: 'existing ground', size: 1.6, anchor: 'start', color: '#7a6b4a' });
  }
  levelMarks(o, D, x1 + 2);
  return o;
}

// ------------------------------------------------------------------ sheets
function bboxOf(prims) {
  const pts = [];
  for (const p of prims) {
    if (p.t === 'poly') pts.push(...p.pts);
    else if (p.t === 'path') pts.push(...p.shape.outer);
    else if (p.t === 'text') pts.push(p.p);
  }
  return P.bbox(pts.length ? pts : [[0, 0], [1, 1]]);
}
function fitScale(b, w, h) { for (const s of SCALES) if (b.w * 1000 / s <= w && b.h * 1000 / s <= h) return s; return SCALES[SCALES.length - 1]; }

export function buildSheets(project, D, opts = {}) {
  const sheets = [];
  const add = (num, title, views, extra) => sheets.push({ num, title, views, extra: extra || {} });
  add('A-000', 'Cover and key figures', [], { cover: true });
  add('A-100', 'Site plan', [{ title: 'Site plan', prims: sitePlan(project, D), plan: true }]);
  const acc=D.parking.surfaceAccess;
  if(acc)add('A-102', `Surface parking (${acc.bays}/${acc.recorded} bays reachable)`, [{title:'Surface parking · saved layout, revalidated',prims:storedParkingPlan(D,acc),plan:true}]);
  else if(D.parking.surfaceBays)add('A-102', `Surface parking (${D.parking.surfaceBays} bays)`, [{title:'Surface parking · concept layout',prims:basementPlan(project,D,D.parking.surface),plan:true}]);
  if(D.parking.perLevel&&(D.parking.layout.rampInfo||D.parking.basements>0&&isFinite(D.parking.basements)))add('A-101',D.parking.basements>0&&isFinite(D.parking.basements)?`Basement parking (${D.parking.basements} level${D.parking.basements>1?'s':''})`:'Basement parking (concept preview)',[{title:`Typical basement level · ${D.parking.perLevel} bays`,prims:basementPlan(project,D),plan:true}]);
  const vehicleViews=[];for(const [name,L]of [['Surface',D.parking.surface],['Underground',D.parking.layout]])if(L.vehicle?.enabled&&L.vehicle.routes.length){const prims=basementPlan(project,D,L),box=P.bbox(P.regionPts(L.region).length?P.regionPts(L.region):[[0,0]]),v=L.vehicle.vehicle;prims.push({t:'text',p:[box.x0,box.y1+6],s:`Body ${v.length} × ${v.width} m · margin ${v.margin} m · centre radius ${v.radius} m`,size:2.8,anchor:'start',rot:0});L.vehicle.routes.forEach((r,i)=>prims.push({t:'text',p:[box.x0,box.y1+10+i*4],s:`${r.name}: ${r.passed?'fits sampled check':r.issue||r.failedPoses+' overlapping poses'}`,size:2.8,anchor:'start',rot:0}));for(const route of L.vehicle.routes){for(const s of route.envelope)prims.push({t:'path',shape:s,cls:'setback'});for(const s of route.failures)prims.push({t:'poly',pts:s.outer,closed:true,cls:'cutline'});}vehicleViews.push({title:`${name} sampled vehicle envelopes · ${L.vehicle.passed?'fits sampled check':'review required'}`,prims,plan:true});}if(vehicleViews.length)add('A-104','Vehicle clearance screening',vehicleViews);
  const ramp=D.parking.layout.rampInfo;if(ramp){const prims=[{t:'poly',pts:ramp.profile,closed:false,cls:'outline'},{t:'text',p:[0,2],s:`Inclination 1:${N(ramp.ratio)} · ${N(ramp.grade,2)}% · main run ${N(ramp.run,2)} m`,size:3,anchor:'start',rot:0},{t:'text',p:[0,4],s:`Drop ${N(ramp.drop,2)} m · total ${N(ramp.length,2)} m · landings ${N(ramp.landing,2)} m · easing ${N(ramp.transition||0,2)} m each`,size:3,anchor:'start',rot:0},{t:'text',p:[0,-ramp.drop-2],s:ramp.valid?(ramp.connected?`Aisle connection: ${ramp.servedBays} served bays · steering / overhead geometry not checked`:ramp.connectionIssue):ramp.issue,size:2.8,anchor:'start',rot:0}];if(ramp.clearance?.enabled)prims.push({t:'text',p:[0,-ramp.drop-4],s:`Underside ${N(ramp.clearance.minimumBottom*1000,0)} mm after margin · declared roof allowance ${N(ramp.clearance.roofClearance,2)} m · no overhead survey`,size:2.8,anchor:'start',rot:0});add('A-103','First-basement ramp section',[{title:'Concept ramp profile · declared clearance requires independent verification',prims,plan:false}]);}
  const roofSpaces=D.masses.filter(x=>x.roofSpace);if(roofSpaces.length){roofSpaces.forEach((x,i)=>{const r=x.roofSpace,b=P.bbox(P.regionPts(x.m.shapes)),prims=[...ringPrims(x.m.shapes,'outline'),...r.headroomRegion.map(s=>shapeFill(s,'aisle','#e9edf0')),...r.region.map(s=>shapeFill(s,'unit','#b9dae5')),...r.cores.map(s=>shapeFill(s,'core')), {t:'text',p:[b.x0,b.y0-4],s:r.valid?`${N(r.area,1)} m² candidate · min clear height ${N(r.minimum,2)} m · floor +${N(r.base,2)} m`:r.issue,size:2.4,anchor:'start',rot:0},{t:'text',p:[b.x0,b.y0-8],s:'Excluded from floor totals; access, habitable use and approval not verified',size:2.4,anchor:'start',rot:0}];if(r.layout){for(const room of r.layout.rooms)prims.push(...room.shape.map(s=>shapeFill(s,'unit','#d7e8cf')),{t:'text',p:P.regionCentroid(room.shape),s:`${room.id}${room.planConnected?'':' — ROUTE REVIEW'} · ${N(room.area,1)} m²`,size:1.3,rot:0});for(const s of r.layout.corridor)prims.push(shapeFill(s,'corr'));for(const s of r.layout.walls)prims.push(shapeFill(s,'core'));for(const room of r.layout.rooms)prims.push({t:'poly',pts:room.door,closed:false,cls:'win'});prims.push({t:'text',p:[b.x0,b.y0-12],s:r.layout.valid?`${r.layout.rooms.length} concept rooms · ${N(r.layout.unusedArea,1)} m² unallocated; no verified roof-level access`:r.layout.issue,size:2.4,anchor:'start',rot:0});} add(i?'A-191.'+(i+1):'A-191','Roof-space candidate plan · '+(x.m.name||'Building'),[{title:(x.m.name||'Building')+' roof-space candidate',prims,plan:true}],{massId:x.m.id});});}
  const roofReservations=(D.verticalAccess||[]).filter(v=>v.roofEnabled&&v.roofRegion.length);if(roofReservations.length){const prims=[...ringPrims(D.plot,'plot')];for(const x of D.masses)prims.push(...ringPrims(x.m.shapes,'outline'));for(const r of roofReservations)for(const s of r.roofRegion)prims.push(shapeFill(s,'core'),{t:'text',p:P.centroid(s.outer),s:'ROOF ACCESS',size:1.2,bold:true});add('A-190','Flat-roof access reservations',[{title:'Concept shaft reservations · no detailed stairs/doors',prims,plan:true}]);}
  const L = levels(D);
  let n = 110;
  L.groups.forEach((g) => {
    const first = L.list.indexOf(g.levels[0]), last = L.list.indexOf(g.levels[g.levels.length - 1]);
    const name = first === last ? `Level ${first}` : `Levels ${first}–${last}`;
    add(`A-${n++}`, `Floor plan ${name}`, [{ title: `${name} · +${N(g.levels[0].h, 2)}`, prims: floorPlan(project, D, g), plan: true }]);
  });
  add('A-200', 'Elevations south and north', [{ title: 'South elevation', prims: elevation(project, D, [0, 1]) }, { title: 'North elevation', prims: elevation(project, D, [0, -1]) }]);
  add('A-201', 'Elevations east and west', [{ title: 'East elevation', prims: elevation(project, D, [-1, 0]) }, { title: 'West elevation', prims: elevation(project, D, [1, 0]) }]);
  const big = [...D.masses].sort((p, q) => q.gfa - p.gfa)[0];
  const m = P.mrr(big ? P.regionPts(big.m.shapes) : D.plot[0].outer), u = [Math.cos(m.angle), Math.sin(m.angle)];
  const c = big ? P.regionCentroid(big.m.shapes) : m.c;
  const pm = P.mrr(D.plot[0].outer);
  add('A-300', 'Sections', [{ title: 'Section A–A', prims: section(project, D, c, u) }, { title: 'Section B–B', prims: section(project, D, c, [-u[1], u[0]]) }],
    { cutLines: [[c, u, 'A'], [c, [-u[1], u[0]], 'B']] });
  // the site plan shows where the sections are
  const sp = sheets.find((s) => s.num === 'A-100');
  const span = Math.max(pm.w, pm.d) * 0.65;
  for (const [cc, uu, lab] of sheets.find((s) => s.num === 'A-300').extra.cutLines) {
    sp.views[0].prims.push({ t: 'poly', pts: [[cc[0] - uu[0] * span, cc[1] - uu[1] * span], [cc[0] + uu[0] * span, cc[1] + uu[1] * span]], closed: false, cls: 'cutline' });
    sp.views[0].prims.push({ t: 'text', p: [cc[0] + uu[0] * (span + 3), cc[1] + uu[1] * (span + 3)], s: lab, size: 3, bold: true, color: '#d63b3b' });
  }
  // layout views on paper
  for (const sh of sheets) {
    const k = sh.views.length;
    sh.views.forEach((v, i) => {
      const b = bboxOf(v.prims);
      const cellH = (AREA.h - 8 * k) / k;
      v.bbox = b;
      v.scale = fitScale({ w: b.w, h: b.h }, AREA.w - 10, cellH - 10);
      v.box = { x: AREA.x, y: AREA.y + i * (cellH + 8), w: AREA.w, h: cellH };
    });
  }
  // one common scale for the elevations / sections of a sheet
  for (const sh of sheets) if (sh.views.length > 1) { const s = Math.max(...sh.views.map((v) => v.scale)); sh.views.forEach((v) => (v.scale = s)); }
  sheets.forEach((s) => { s.project = project; s.D = D; s.opts = opts; });
  return sheets;
}

// ------------------------------------------------------------------ SVG
const esc = H;
function styleOf(p) {
  let s = ST[p.cls] || 'fill:none;stroke:#333;stroke-width:.2';
  if (p.fill) s = s.replace(/fill:[^;]+/, '') + `;fill:${p.fill}`;
  return s;
}
export function sheetSVG(sh) {
  const { project, D } = sh;
  let body = '';
  for (const v of sh.views) {
    const k = 1000 / v.scale, b = v.bbox;
    const ox = v.box.x + (v.box.w - b.w * k) / 2, oy = v.box.y + (v.box.h - b.h * k) / 2 + b.h * k;
    const X = (x) => ox + (x - b.x0) * k, Y = (y) => oy - (y - b.y0) * k;
    let g = '';
    for (const p of v.prims) {
      if (p.t === 'poly') g += `<${p.closed ? 'polygon' : 'polyline'} points="${p.pts.map((q) => `${X(q[0]).toFixed(2)},${Y(q[1]).toFixed(2)}`).join(' ')}" style="${styleOf(p)}"/>`;
      else if (p.t === 'path') {
        const d = [p.shape.outer, ...(p.shape.holes || [])].map((r) => 'M' + r.map((q) => `${X(q[0]).toFixed(2)},${Y(q[1]).toFixed(2)}`).join('L') + 'Z').join('');
        g += `<path d="${d}" fill-rule="evenodd" style="${styleOf(p)}"/>`;
      } else if (p.t === 'text') {
        const x = X(p.p[0]), y = Y(p.p[1]) + (p.dy || 0);
        let ang = p.rot ? -p.rot * 180 / Math.PI : 0;
        if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
        g += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${p.size}" text-anchor="${p.anchor || 'middle'}" dominant-baseline="middle" fill="${p.color || '#222'}" ${p.bold ? 'font-weight="700"' : ''} ${ang ? `transform="rotate(${ang.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})"` : ''}>${esc(p.s)}</text>`;
      }
    }
    body += `<g>${g}</g>`;
    body += `<text x="${v.box.x}" y="${v.box.y + v.box.h - 1}" font-size="3.4" font-weight="700" fill="#111">${esc(v.title)}</text><text x="${v.box.x}" y="${v.box.y + v.box.h + 3.5}" font-size="2.4" fill="#555">Scale 1:${v.scale} at A3</text>`;
    if (v.plan) body += northArrow(v.box.x + v.box.w - 12, v.box.y + 10) + scaleBar(v.box.x + 40, v.box.y + v.box.h - 2, v.scale);
  }
  if (sh.extra.cover) body += coverBody(project, D, sh.opts);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAPER.w} ${PAPER.h}" width="${PAPER.w}mm" height="${PAPER.h}mm" font-family="Arial, Helvetica, sans-serif">
    <rect x="0" y="0" width="${PAPER.w}" height="${PAPER.h}" fill="#fff"/>
    <rect x="6" y="6" width="${PAPER.w - 12}" height="${PAPER.h - 12}" fill="none" stroke="#111" stroke-width=".5"/>
    ${body}${titleBlock(sh)}</svg>`;
}
function northArrow(x, y) { return `<g><path d="M${x},${y - 6} L${x + 3},${y + 4} L${x},${y + 2} L${x - 3},${y + 4}Z" fill="#111"/><text x="${x}" y="${y - 8}" font-size="3" text-anchor="middle" font-weight="700">N</text></g>`; }
function scaleBar(x, y, scale) {
  const m = scale <= 200 ? 10 : scale <= 500 ? 20 : scale <= 1000 ? 50 : 100, len = (m * 1000) / scale;
  return `<g><rect x="${x}" y="${y - 2}" width="${len / 2}" height="1.4" fill="#111"/><rect x="${x + len / 2}" y="${y - 2}" width="${len / 2}" height="1.4" fill="#fff" stroke="#111" stroke-width=".2"/><text x="${x}" y="${y - 3}" font-size="2.2">0</text><text x="${x + len}" y="${y - 3}" font-size="2.2" text-anchor="end">${m} m</text></g>`;
}
function titleBlock(sh) {
  const p = sh.project, x = 340, w = PAPER.w - 6 - x;
  const date = new Date().toISOString().slice(0, 10);
  const alt = sh.opts.altName || '';
  return `<g font-size="2.6">
    <line x1="${x}" y1="6" x2="${x}" y2="${PAPER.h - 6}" stroke="#111" stroke-width=".4"/>
    <text x="${x + 4}" y="16" font-size="4.6" font-weight="700">${esc(p.name)}</text>
    <text x="${x + 4}" y="22" fill="#555">${esc((p.site.address || '').slice(0, 60))}</text>
    <text x="${x + 4}" y="28" fill="#555">Design: ${esc(alt)}</text>
    <line x1="${x}" y1="${PAPER.h - 64}" x2="${PAPER.w - 6}" y2="${PAPER.h - 64}" stroke="#111" stroke-width=".3"/>
    <text x="${x + 4}" y="${PAPER.h - 56}" fill="#555">Drawing</text>
    <text x="${x + 4}" y="${PAPER.h - 50}" font-size="3.6" font-weight="700">${esc(sh.title)}</text>
    <text x="${x + 4}" y="${PAPER.h - 38}" fill="#555">Status</text><text x="${x + 4}" y="${PAPER.h - 33}">Feasibility – not for construction</text>
    <text x="${x + 4}" y="${PAPER.h - 24}" fill="#555">Date</text><text x="${x + 4}" y="${PAPER.h - 19}">${date}</text>
    <text x="${x + w - 4}" y="${PAPER.h - 24}" fill="#555" text-anchor="end">Sheet</text>
    <text x="${x + w - 4}" y="${PAPER.h - 13}" font-size="7" font-weight="700" text-anchor="end">${esc(sh.num)}</text>
  </g>`;
}
function coverBody(project, D, opts) {
  const rows = [
    ['Plot area', `${N(D.plotArea)} m²`], ['Gross floor area (GFA)', `${N(D.gfa)} m²`], ['GIA estimate', `${N(D.gia)} m²`], ['Net internal area (NIA)', `${N(D.nia)} m²`],
    ['Efficiency', `${N(100 * D.efficiency, 1)}%`], ['Floor area ratio', N(D.far, 2)], ['Site coverage', `${N(D.coverage, 1)}%`],
    ['Height / storeys', `${N(D.height, 1)} m / ${D.storeys}`], ['Homes', N(D.units)], ['Average home', `${N(D.avgUnit)} m²`],
    ['Parking required / provided', `${N(D.parking.required)} / ${N(D.parking.provided)}`], ['Open space', `${N(D.openSpace, 1)}%`],
    ...(D.earth ? [['Platform level', `+${N(D.platform, 2)} m ASL`], ['Cut / fill', `${N(D.earth.cut)} / ${N(D.earth.fill)} m³`]] : []),
  ];
  let s = `<text x="${AREA.x}" y="${AREA.y + 10}" font-size="8" font-weight="700">${esc(project.name)}</text>
    <text x="${AREA.x}" y="${AREA.y + 18}" font-size="3.6" fill="#555">${esc(opts.altName || '')} · Feasibility study</text>`;
  if (opts.image) s += `<image href="${opts.image}" x="${AREA.x}" y="${AREA.y + 26}" width="190" height="125" preserveAspectRatio="xMidYMid slice"/><rect x="${AREA.x}" y="${AREA.y + 26}" width="190" height="125" fill="none" stroke="#ccc" stroke-width=".3"/>`;
  const tx = AREA.x + 200;
  s += `<text x="${tx}" y="${AREA.y + 30}" font-size="3.6" font-weight="700">Key figures</text>`;
  rows.forEach((r, i) => { const y = AREA.y + 38 + i * 6.2; s += `<text x="${tx}" y="${y}" font-size="2.8" fill="#555">${esc(r[0])}</text><text x="${tx + 110}" y="${y}" font-size="2.8" text-anchor="end" font-weight="700">${esc(r[1])}</text><line x1="${tx}" y1="${y + 2}" x2="${tx + 110}" y2="${y + 2}" stroke="#e5e5e5" stroke-width=".2"/>`; });
  const mixY = AREA.y + 160;
  s += `<text x="${AREA.x}" y="${mixY}" font-size="3.6" font-weight="700">Unit mix</text>`;
  const tot = Object.values(D.mix).reduce((a, b) => a + b, 0) || 1;
  UNIT_TYPES.forEach((t, i) => { const n = D.mix[t.key] || 0, y = mixY + 7 + i * 6; s += `<rect x="${AREA.x}" y="${y - 3}" width="3.4" height="3.4" fill="${t.css}"/><text x="${AREA.x + 6}" y="${y}" font-size="2.8">${t.label}</text><text x="${AREA.x + 60}" y="${y}" font-size="2.8" text-anchor="end">${n} (${N((100 * n) / tot)}%)</text>`; });
  s += `<text x="${tx}" y="${mixY}" font-size="3.6" font-weight="700">Checks</text>`;
  D.checks.slice(0, 15).forEach((c, i) => { const y = mixY + 7 + i * 5.6; const col = c.status === 'ok' ? '#1f9d55' : c.status === 'fail' ? '#d63b3b' : c.status === 'unverified' ? '#d08a00' : '#999'; s += `<circle cx="${tx + 1.4}" cy="${y - 1}" r="1.3" fill="${col}"/><text x="${tx + 5}" y="${y}" font-size="2.6">${esc(c.rule)}</text><text x="${tx + 110}" y="${y}" font-size="2.6" text-anchor="end" fill="#555">${esc(c.value)}</text>`; });
  return s;
}

// ------------------------------------------------------------------ DXF (model units)
export function sheetsDXF(sheets) {
  const dx = new DXF();
  let ox = 0;
  for (const sh of sheets) {
    for (const v of sh.views) {
      const b = v.bbox, sx = ox - b.x0, sy = -b.y0;
      dx.text(ox, b.h + 6, `${sh.num} ${v.title}`, 2.5, dx.layer(...LAYER.text));
      for (const p of v.prims) {
        const [ln, col] = LAYER[p.cls] || LAYER.text;
        if (p.t === 'poly') dx.poly(p.pts.map((q) => [q[0] + sx, q[1] + sy]), p.closed, dx.layer(ln, col));
        else if (p.t === 'path') for (const r of [p.shape.outer, ...(p.shape.holes || [])]) dx.poly(r.map((q) => [q[0] + sx, q[1] + sy]), true, dx.layer(ln, col));
        else if (p.t === 'text') dx.text(p.p[0] + sx, p.p[1] + sy - (p.dy ? p.dy * v.scale / 1000 : 0), p.s, (p.size * v.scale) / 1000, dx.layer(...LAYER.text), p.rot ? (p.rot * 180) / Math.PI : 0, 1);
      }
      ox += b.w + 30;
    }
  }
  return dx.toString();
}
