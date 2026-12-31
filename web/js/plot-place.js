// The plot on the real ground: a plot of which only the size is known is put on the chosen address, and can be moved and turned.
// The first half has no page code (tests/plot-place.mjs).
import { toLocal, toLatLon } from './geo.js';
import { rot, centroid, ccw } from './poly.js';
import { transformBuilding } from './curves.js';

const near = (v) => Math.round(v * 100) / 100, r2 = (p) => [near(p[0]), near(p[1])];
/** The map position of the project's zero point when the middle of the plot stands at this place. */
export function originFor(ring, lat, lon) { const c = centroid(ring), [a, o] = toLatLon({ lat, lon }, -c[0], -c[1]); return { lat: a, lon: o }; }
export function middleOf(site) { if (!site.origin) return null; const c = centroid(site.plot), [lat, lon] = toLatLon(site.origin, c[0], c[1]); return { lat, lon }; }

/** Corners from the map as a plot. Buildings that are there keep their place: on the ground when the project had a map position
 *  close by, otherwise in the middle of the new plot as they were in the middle of the old one. */
export function plotForDesigns(pts, site) {
  const lat = pts.reduce((t, p) => t + p[0], 0) / pts.length, lon = pts.reduce((t, p) => t + p[1], 0) / pts.length, was = site.origin;
  const local = (origin) => ({ origin, plot: pts.map((p) => r2(toLocal(origin, p[0], p[1]))) });
  if (was && Math.hypot(...toLocal(was, lat, lon)) < 3000) return local({ ...was });
  const fresh = local({ lat, lon }), a = centroid(ccw(fresh.plot)), b = centroid(ccw(site.plot)), [oLat, oLon] = toLatLon({ lat, lon }, a[0] - b[0], a[1] - b[1]);
  return local({ lat: oLat, lon: oLon });
}

/** Turns everything that lies on the plot by the same angle (degrees, counter-clockwise) around the middle of the plot. */
export function turnProject(project, degrees) {
  if (!Number.isFinite(degrees) || Math.abs(degrees) < 1e-9) return project;
  const s = project.site, c = centroid(ccw(s.plot)), a = degrees * Math.PI / 180, f = (p) => rot(p, c, a), fin = Number.isFinite;
  /** Every [x, y] and every { x, y } inside. */
  const walk = (v) => {
    if (Array.isArray(v)) { if (v.length === 2 && fin(v[0]) && fin(v[1])) return f(v); return v.map(walk); }
    if (!v || typeof v !== 'object') return v;
    const o = Object.fromEntries(Object.entries(v).map(([k, w]) => [k, w && typeof w === 'object' ? walk(w) : w]));
    if (fin(o.x) && fin(o.y)) [o.x, o.y] = f([o.x, o.y]); return o;
  };
  for (const k of ['plot', 'plotHoles', 'villaRoads', 'villaSubPlots', 'landmarks']) if (s[k]) s[k] = walk(s[k]);
  for (const pad of s.gradingPads || []) pad.ring = walk(pad.ring);
  for (const k of ['surface_boundary', 'basement_boundary', 'surface_entry', 'basement_entry']) if (project.parking?.[k]?.length) project.parking[k] = walk(project.parking[k]);
  if (project.parking?.surface_lots?.length) project.parking.surface_lots = walk(project.parking.surface_lots);
  if (fin(project.parking?.layout_angle)) project.parking.layout_angle += degrees;
  for (const k of ['noiseSources', 'noiseWalls', 'roofZones']) if (project[k]) project[k] = walk(project[k]);
  for (const d of project.alternatives || []) {
    for (const m of d.masses || []) transformBuilding(m, f);
    for (const k of ['streets', 'landscape', 'villaSite', 'curvedGreens']) if (d[k]) d[k] = walk(d[k]);
  }
  return project;
}

// ------------------------------------------------------------------ on the map
import { H } from './util.js';
import { tr } from './i18n.js';
import { coordinates, findPlace } from './site-start.js';

/** "Place it": the plot is dragged on the map and turned with the round handle or the angle box. sm: SiteMap.
 *  d: { site, at: { lat, lon } | null, address, done({ lat, lon, angle, address }), cancel() } */
export function startPlace(sm, d) {
  const L = window.L, map = sm.map, layer = L.layerGroup().addTo(map), c = centroid(ccw(d.site.plot)), ring = d.site.plot.map((p) => [p[0] - c[0], p[1] - c[1]]), reach = Math.max(...ring.map((p) => Math.hypot(...p)));
  sm.stopPlace?.(); if (sm.drawing) sm.stopDraw(); sm.placing = true; sm.layer.clearLayers();
  let at = d.at ? { ...d.at } : null, angle = 0, address = null, moved = false;
  const card = document.createElement('section'); card.id = 'site-place'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'spTitle');
  card.innerHTML = `<h2 id="spTitle">${H(tr('place.title', 'Place your plot'))}</h2><p class="sp-hint" role="status"></p>
    <form class="sp-find"><input type="search" id="spFind" autocomplete="off" value="${H(d.address || '')}" placeholder="${H(tr('start.find_hint', 'Address, area, or 25.08, 55.14'))}" aria-label="${H(tr('start.find', 'Address or place'))}"><button class="btn" type="submit">${H(tr('start.search', 'Search'))}</button></form><div class="ss-list" aria-live="polite"></div>
    <div class="sp-turn"><label for="spAngle">${H(tr('place.turn', 'Turn'))}</label><button type="button" class="btn" data-sp="-5" aria-label="${H(tr('place.right', 'Turn 5 degrees clockwise'))}">−5°</button><input id="spAngle" type="number" step="1" min="-180" max="180" value="0"><span>°</span><button type="button" class="btn" data-sp="5" aria-label="${H(tr('place.left', 'Turn 5 degrees counter-clockwise'))}">+5°</button></div>
    <div class="sp-acts"><button type="button" class="btn primary" data-sp="done">${H(tr('place.done', 'Put it here'))}</button><button type="button" class="btn" data-sp="cancel">${H(tr('common.cancel', 'Cancel'))}</button></div>`;
  sm.wrap.append(card); const q = (s) => card.querySelector(s);
  const ll = (p) => toLatLon(at, ...rot(p, [0, 0], angle * Math.PI / 180));
  let shape = null, knob = null, stem = null;
  function draw() {
    q('.sp-hint').textContent = at ? tr('place.hint', 'Drag the plot to its place. Turn it with the round handle or type the angle.') : tr('place.find', 'Find the address first. Your plot is then put there.');
    q('[data-sp="done"]').disabled = !at; q('.sp-turn').hidden = !at; if (!at) return;
    const pts = ring.map(ll), top = ll([0, reach * 1.35]);
    if (!shape) {
      stem = L.polyline([], { color: '#0f4c4a', weight: 2, dashArray: '4 4', interactive: false }).addTo(layer);
      shape = L.polygon(pts, { color: '#0f4c4a', weight: 3, fillOpacity: 0.25 }).addTo(layer);
      knob = L.marker(top, { draggable: true, keyboard: false, icon: L.divIcon({ className: 'plot-turn', html: '' }), title: tr('place.turn', 'Turn') }).addTo(layer);
      knob.on('drag', () => { const p = toLocal(at, knob.getLatLng().lat, knob.getLatLng().lng); setAngle(Math.round(Math.atan2(p[1], p[0]) * 180 / Math.PI - 90), true); });
      knob.on('dragend', draw);
      shape.getElement()?.style.setProperty('cursor', 'move');
      shape.getElement()?.addEventListener('pointerdown', (e) => {
        if (e.button) return; e.preventDefault(); e.stopPropagation(); map.dragging.disable(); const r = map.getContainer().getBoundingClientRect(), to = (ev) => map.containerPointToLatLng([ev.clientX - r.x, ev.clientY - r.y]), from = to(e), was = { ...at };
        const go = (ev) => { const p = to(ev); at = { lat: was.lat + p.lat - from.lat, lon: was.lon + p.lng - from.lng }; moved = true; draw(); }, up = () => { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); map.dragging.enable(); };
        window.addEventListener('pointermove', go); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      });
      shape.getElement()?.style.setProperty('touch-action', 'none');
    }
    shape.setLatLngs(pts); stem.setLatLngs([ll([0, 0]), top]); if (!knob.dragging?._draggable?._moving) knob.setLatLng(top);
  }
  function setAngle(v, live) { angle = ((v + 180) % 360 + 360) % 360 - 180; q('#spAngle').value = angle; draw(); if (!live) knob?.setLatLng(ll([0, reach * 1.35])); }
  function show() { sm.map.invalidateSize(); if (at) map.fitBounds(L.latLngBounds([toLatLon(at, -reach, -reach), toLatLon(at, reach, reach)]).pad(innerWidth > 760 ? 1 : 0.15), innerWidth > 760 ? {} : { paddingTopLeft: [10, 150], paddingBottomRight: [10, 330] }); draw(); }
  const go = (r) => { at = { lat: r.lat, lon: r.lon }; address = r.name || null; moved = true; show(); };
  const stop = () => { layer.remove(); card.remove(); sm.placing = false; sm.stopPlace = null; }; sm.stopPlace = stop;
  const search = () => findPlace(q('#spFind').value, q('.ss-list'), go);
  q('.sp-find').addEventListener('submit', (e) => { e.preventDefault(); search(); });
  card.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { stop(); d.cancel(); } if (e.key === 'Enter' && e.target.id === 'spAngle') { e.preventDefault(); setAngle(Number(e.target.value) || 0); } });
  q('#spAngle').addEventListener('change', (e) => setAngle(Number(e.target.value) || 0));
  card.addEventListener('click', (e) => {
    const a = e.target.closest('[data-sp]')?.dataset.sp; if (!a) return;
    if (a === 'cancel') { stop(); d.cancel(); } else if (a === 'done') { if (at) { stop(); d.done({ ...at, angle, address, moved }); } } else setAngle(angle + Number(a));
  });
  setTimeout(() => { show(); if (!at && d.address) search(); }, 80);
  return { at: () => at, angle: () => angle };
}
