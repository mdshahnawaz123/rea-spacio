// Map view for site setup (Leaflet + OpenStreetMap tiles): find an address, draw the plot,
// and import the surrounding buildings, roads, green areas and water.
import { toLocal, toLatLon } from './geo.js';
import { H, N, icon } from './util.js';
import { tr } from './i18n.js';
import { ringArea } from './poly.js';
import { drawBar, metres, typedChar } from './draw-bar.js';
import { dist, squared, typedPoint, cleanCorners } from './measure.js';

/** Below this zoom a street block is a few pixels wide: a click there moves closer instead of setting a corner. */
export const DRAW_ZOOM = 16;

export class SiteMap {
  constructor(host, cb) {
    this.host=host;
    this.cb = cb;
    this.wrap = document.createElement('div');
    this.wrap.className = 'mapwrap';
    this.wrap.innerHTML = `<div class="map"></div>
      <div class="maptools">
        <button class="btn primary sm" data-a="draw">${icon('draw')}Draw plot</button>
        <button class="btn sm" data-a="finish" style="display:none">Finish plot</button>
        <button class="btn sm" data-a="clear">Clear</button>
        <button class="btn sm" data-a="basemap">Hide basemap</button>
        <button class="btn sm" data-a="close">${icon('cube')}Back to 3D</button>
      </div>
      <div class="maphint" style="display:none"></div>
      <div class="mapstatus note warn" role="status" style="display:none;position:absolute;inset-inline-start:92px;top:122px;z-index:1000;max-width:420px;background:white;padding:10px"></div>`;
    host.appendChild(this.wrap);
    const L = window.L;
    this.map = L.map(this.wrap.querySelector('.map'), { zoomControl: true }).setView([25.2048, 55.2708], 12);
    this.map.zoomControl?.setPosition('bottomright'); L.control?.scale({ imperial: false, maxWidth: 160, position: 'bottomleft' }).addTo(this.map);
    // OSM requires a browser Referer. Override only tile images: the app's
    // same-origin policy still protects project URLs on other external requests.
    this.tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom:20,maxNativeZoom:19,referrerPolicy:'origin',
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    this.basemapVisible=true;this.tileErrors=0;
    this.tiles.on('loading',()=>{this.tileErrors=0;});
    this.tiles.on('tileerror',()=>{this.tileErrors++;this.mapStatus('Map tiles could not load. You can hide the basemap and keep drawing, or use a site image / CAD plot.');});
    this.tiles.on('load',()=>{if(!this.tileErrors)this.mapStatus('');});
    this.tiles.addTo(this.map);
    this.pts = []; this.drawing = false;
    this.layer = L.layerGroup().addTo(this.map);
    this.ctxLayer = L.layerGroup().addTo(this.map);
    this.bar = drawBar(this.wrap, { length: (v) => this.typeLength(v), finish: () => this.finish(), cancel: () => this.cancelDraw() }); this.bar.onLeave(() => this.map.getContainer().focus());
    this.map.on('click', (e) => { if (this.placing) return; if (this.drawing) this.corner(e.latlng, e.originalEvent); else this.cb.pick?.(e.latlng.lat, e.latlng.lng); });
    this.map.on('dblclick', (e) => { if (this.drawing) { e.originalEvent.preventDefault(); this.finish(); } });
    this.map.on('mousemove', (e) => { if (this.drawing && this.pts.length) { this.cursor = this.aim(e.latlng, e.originalEvent); this.redraw(); } });
    this.map.on('zoomend', () => { if (this.drawing) this.redraw(); });
    this.wrap.addEventListener('keydown', (e) => {
      if (!this.drawing) return; const c = typedChar(e);
      if (c && this.pts.length && this.bar.type(c)) e.preventDefault();
      else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); this.finish(); }
      else if (e.key === 'Backspace') { e.preventDefault(); this.pts.pop(); this.cursor = null; this.redraw(); }
      else if (e.key === 'Escape') { e.stopPropagation(); this.cancelDraw(); }
    });
    this.wrap.querySelector('.maptools').addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'draw') { if (this.stopPlace) this.stopPlace(); this.startDraw(); }
      if (b.dataset.a === 'finish') this.finish();
      if (b.dataset.a === 'clear') { this.pts = []; this.cursor = null; this.redraw(); }
      if (b.dataset.a === 'basemap') {
        this.basemapVisible=!this.basemapVisible;
        if(this.basemapVisible)this.tiles.addTo(this.map);else{this.map.removeLayer(this.tiles);this.mapStatus('Basemap hidden. Plot drawing and coordinates remain available.');}
        b.textContent=this.basemapVisible?'Hide basemap':'Show basemap';
      }
      if (b.dataset.a === 'close') this.cb.close?.();
    });
  }
  mapStatus(text){const el=this.wrap.querySelector('.mapstatus');el.textContent=text;el.style.display=text?'block':'none';}
  show(on) { this.wrap.style.display = on ? 'block' : 'none'; this.host.closest?.('.main')?.classList.toggle('map-mode',on); if (on) setTimeout(() => this.map.invalidateSize(), 50); }
  hint(t) { const h = this.wrap.querySelector('.maphint'); h.style.display = t ? 'block' : 'none'; h.textContent = t || ''; }
  goTo(lat, lon, z = 18) { this.map.setView([lat, lon], z); }
  /** Metres around the first corner, so that right angles and lengths are true on the ground. */
  local(p, from = this.pts[0]) { return toLocal({ lat: from[0], lon: from[1] }, p[0], p[1]); }
  world(p, from = this.pts[0]) { return toLatLon({ lat: from[0], lon: from[1] }, p[0], p[1]); }
  /** The pointer as the next corner: on the first corner when it is over it, on a right angle when nearly there (Shift: free). */
  aim(ll, ev) {
    const p = [ll.lat, ll.lng]; if (!this.pts.length) return p;
    if (this.pts.length > 2 && this.map.latLngToContainerPoint(ll).distanceTo(this.map.latLngToContainerPoint(this.pts[0])) < 12) return this.pts[0].slice();
    return ev?.shiftKey ? p : this.world(squared(this.pts.map((q) => this.local(q)), this.local(p)));
  }
  corner(ll, ev) {
    if (!this.pts.length && this.map.getZoom() < DRAW_ZOOM) { this.map.setView(ll, 18); this.zoomed = true; this.redraw(); return; }
    const p = this.aim(ll, ev), last = this.pts[this.pts.length - 1];
    if (this.pts.length > 2 && p[0] === this.pts[0][0] && p[1] === this.pts[0][1]) { this.finish(); return; }
    if (last && dist(this.local(last), this.local(p)) < 0.3) return;
    this.pts.push(p); this.cursor = null; this.redraw();
  }
  typeLength(v) {
    if (!this.pts.length) return false; const from = this.pts[0], next = typedPoint(this.pts.map((q) => this.local(q)), this.cursor && this.local(this.cursor), v); if (!next) return false;
    this.pts = next.map((q) => this.world(q, from)); this.cursor = null; this.redraw(); this.map.panInside(this.pts[this.pts.length - 1], { padding: [80, 160] }); return true;
  }
  startDraw() {
    this.stopPlace?.(); this.drawing = true; this.zoomed = false; this.pts = []; this.cursor = null; this.redraw();
    this.map.doubleClickZoom.disable();
    this.wrap.querySelector('[data-a="finish"]').style.display = '';
    this.map.getContainer().focus();
  }
  stopDraw() {
    this.drawing = false; this.cursor = null; this.map.doubleClickZoom.enable(); this.wrap.querySelector('[data-a="finish"]').style.display = 'none'; this.bar.hide(); this.hint('');
  }
  /** First the corners go, then the tool. A plot that was there before is shown again. */
  cancelDraw() { if (this.pts.length) { this.pts = []; this.cursor = null; this.redraw(); return; } this.stopDraw(); this.redraw(); this.cb.cancelled?.(); }
  async finish() {
    const from = this.pts[0], pts = from ? cleanCorners(this.pts.map((q) => this.local(q))).map((q) => this.world(q, from)) : [];
    if (pts.length < 3) { this.short = true; this.redraw(); return; }
    this.pts = pts; this.stopDraw(); this.redraw();
    const answer = this.cb.ask ? await this.cb.ask(pts.map((q) => this.local(q, from))) : true;
    if (answer === 'again') { this.startDraw(); return; }
    if (!answer) { this.pts = []; this.redraw(); this.cb.cancelled?.(); return; }
    this.cb.plot?.(this.pts.slice());
  }
  redraw() {
    const L = window.L;
    this.layer.clearLayers();
    const pts = this.cursor && this.drawing ? [...this.pts, this.cursor] : this.pts, flat = pts.map((q) => this.local(q));
    if (this.drawing && pts.length >= 3) L.polygon(pts, { stroke: false, color: '#e5534b', fillOpacity: 0.1, interactive: false }).addTo(this.layer);
    if (pts.length >= 2) L.polyline(this.drawing ? pts : [...pts, pts[0]], { color: '#e5534b', weight: 3, interactive: false }).addTo(this.layer);
    if (!this.drawing && this.pts.length >= 3) L.polygon(this.pts, { color: '#e5534b', weight: 2, fillOpacity: 0.12 }).addTo(this.layer);
    this.pts.forEach((p) => L.circleMarker(p, { radius: 4, color: '#e5534b', fillColor: '#fff', fillOpacity: 1, weight: 2, interactive: false }).addTo(this.layer));
    if (pts.length >= 2) this.lengths(this.layer, pts, flat, !this.drawing);
    if (!this.drawing) return;
    const next = this.cursor && this.pts.length ? dist(flat[flat.length - 2], flat[flat.length - 1]) : 0, far = !this.pts.length && this.map.getZoom() < DRAW_ZOOM;
    const hint = far ? tr('draw.far', 'The map is too far away to draw. Click where your plot is, to come closer.') : this.short ? tr('draw.three', 'A plot needs at least 3 corners.') : !this.pts.length ? (this.zoomed ? tr('draw.closer', 'Closer now. Click the first corner of the plot.') : tr('draw.shape_1', 'Click each corner of the outline.')) : tr('draw.shape_2', 'Point and click the next corner, or type a length and press Enter. Click the first corner to finish.');
    this.short = false; this.bar.show({ hint, live: [next > 0.3 ? metres(next) : '', flat.length > 2 ? `${N(ringArea(flat))} m²` : ''].filter(Boolean).join(' · ') });
  }
  /** The length of every side, in its middle; the side at the pointer in another colour. */
  lengths(layer, pts, flat, closed) {
    const L = window.L, px = pts.map((p) => this.map.latLngToContainerPoint(p));
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % pts.length, v = dist(flat[i], flat[j]), live = !closed && this.cursor && j === pts.length - 1; if (v < 0.3 || px[i].distanceTo(px[j]) < 34) continue;
      L.marker([(pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'draw-tag-box', html: `<span class="draw-tag"${live ? ' style="background:#a21a78"' : ''}>${H(metres(v))}</span>` }) }).addTo(layer);
    }
  }
  /** Show an existing plot (local metres) and the imported context. */
  showSite(site) {
    if (this.placing) return;
    const L = window.L;
    this.ctxLayer.clearLayers();
    if (!site.origin) { this.pts = []; this.redraw(); return; }
    const ll = (p) => toLatLon(site.origin, p[0], p[1]);
    this.pts = site.plot.map(ll); if (this.drawing) this.stopDraw(); this.redraw();
    for (const b of site.context?.buildings || []) L.polygon(b.outer.map(ll), { color: '#7a8496', weight: 1, fillOpacity: 0.25 }).addTo(this.ctxLayer);
    for (const g of site.context?.greens || []) L.polygon(g.map(ll), { color: '#5aa05a', weight: 0, fillOpacity: 0.3 }).addTo(this.ctxLayer);
    for (const w of site.context?.waters || []) L.polygon(w.map(ll), { color: '#4a90d9', weight: 0, fillOpacity: 0.35 }).addTo(this.ctxLayer);
    if (this.pts.length) { this.map.invalidateSize(); this.map.fitBounds(L.latLngBounds(this.pts).pad(1.2)); this.redraw(); }
  }
}
export function plotFromLatLon(pts) {
  const lat = pts.reduce((t, p) => t + p[0], 0) / pts.length, lon = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  const origin = { lat, lon };
  return { origin, plot: pts.map((p) => toLocal(origin, p[0], p[1]).map((v) => Math.round(v * 100) / 100)) };
}
export { H };
