// Map view for site setup (Leaflet + OpenStreetMap tiles): find an address, draw the plot,
// and import the surrounding buildings, roads, green areas and water.
import { toLocal, toLatLon } from './geo.js';
import { H, icon } from './util.js';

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
    this.map.zoomControl?.setPosition('bottomright');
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
    this.map.on('click', (e) => { if (this.drawing) { this.pts.push([e.latlng.lat, e.latlng.lng]); this.redraw(); } else this.cb.pick?.(e.latlng.lat, e.latlng.lng); });
    this.map.on('dblclick', (e) => { if (this.drawing) { e.originalEvent.preventDefault(); this.finish(); } });
    this.map.on('mousemove', (e) => { if (this.drawing && this.pts.length) { this.cursor = [e.latlng.lat, e.latlng.lng]; this.redraw(); } });
    this.wrap.querySelector('.maptools').addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'draw') this.startDraw();
      if (b.dataset.a === 'finish') this.finish();
      if (b.dataset.a === 'clear') { this.pts = []; this.redraw(); }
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
  startDraw() {
    this.drawing = true; this.pts = []; this.redraw();
    this.map.doubleClickZoom.disable();
    this.wrap.querySelector('[data-a="finish"]').style.display = '';
    this.hint('Click the plot corners. Double-click or press "Finish plot" to close it.');
  }
  finish() {
    if (this.pts.length < 3) { this.hint('A plot needs at least 3 corners.'); return; }
    this.drawing = false; this.cursor = null;
    this.map.doubleClickZoom.enable();
    this.wrap.querySelector('[data-a="finish"]').style.display = 'none';
    this.hint('');
    this.redraw();
    this.cb.plot?.(this.pts.slice());
  }
  redraw() {
    const L = window.L;
    this.layer.clearLayers();
    const pts = this.cursor && this.drawing ? [...this.pts, this.cursor] : this.pts;
    if (pts.length >= 2) L.polyline(this.drawing ? pts : [...pts, pts[0]], { color: '#e5534b', weight: 3 }).addTo(this.layer);
    if (!this.drawing && this.pts.length >= 3) L.polygon(this.pts, { color: '#e5534b', weight: 2, fillOpacity: 0.12 }).addTo(this.layer);
    this.pts.forEach((p) => L.circleMarker(p, { radius: 4, color: '#e5534b', fillColor: '#fff', fillOpacity: 1, weight: 2 }).addTo(this.layer));
  }
  /** Show an existing plot (local metres) and the imported context. */
  showSite(site) {
    const L = window.L;
    this.ctxLayer.clearLayers();
    if (!site.origin) return;
    const ll = (p) => toLatLon(site.origin, p[0], p[1]);
    this.pts = site.plot.map(ll); this.drawing = false; this.redraw();
    for (const b of site.context?.buildings || []) L.polygon(b.outer.map(ll), { color: '#7a8496', weight: 1, fillOpacity: 0.25 }).addTo(this.ctxLayer);
    for (const g of site.context?.greens || []) L.polygon(g.map(ll), { color: '#5aa05a', weight: 0, fillOpacity: 0.3 }).addTo(this.ctxLayer);
    for (const w of site.context?.waters || []) L.polygon(w.map(ll), { color: '#4a90d9', weight: 0, fillOpacity: 0.35 }).addTo(this.ctxLayer);
    if (this.pts.length) this.map.fitBounds(L.latLngBounds(this.pts).pad(1.2));
  }
}
export function plotFromLatLon(pts) {
  const lat = pts.reduce((t, p) => t + p[0], 0) / pts.length, lon = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  const origin = { lat, lon };
  return { origin, plot: pts.map((p) => toLocal(origin, p[0], p[1]).map((v) => Math.round(v * 100) / 100)) };
}
export { H };
