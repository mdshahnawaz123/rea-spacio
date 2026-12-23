// Showcase mode: a full-screen presentation of the design options for client and design reviews.
// For each option the building rises floor by floor, the camera circles it, the sun moves from morning to evening
// with real shadows, and the headline figures count up beside it. Every figure is the same one the design panels
// show (computeDesign); nothing is changed in the project: on exit the scene is put back exactly as it was.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));
export const SHOWCASE_TIMING = { rise: 3.6, hold: 1.2, sun: 9, tail: 1.5, orbit: 0.11 };   // seconds; orbit in rad/s

/** Headline figures of one option, from its computed design. Pure: used by the card and by the tests. */
export function showcaseFigures(D) {
  const checks = (D.checks || []).filter((c) => c.status === 'ok' || c.status === 'fail');
  const passed = checks.filter((c) => c.status === 'ok').length;
  const rows = [
    ['GFA', D.gfa, 'm²', 0], ['FAR', D.far, '', 2], ['Storeys', D.storeys, '', 0], ['Height', D.height, 'm', 1],
    ['Site coverage', D.coverage, '%', 0], ['Open plot area', D.openSpace, '%', 0],
  ];
  if (D.units > 0) rows.splice(2, 0, ['Homes', D.units, '', 0]);
  return { rows: rows.filter((r) => Number.isFinite(r[1])), checks: { passed, total: checks.length } };
}

const CSS = `
body.showcase-on > *:not(.spacio-viewport-root):not(#showcase){visibility:hidden!important}
body.showcase-on .spacio-viewport-root > *:not(#vp){visibility:hidden!important}
body.showcase-on .vp-label{display:none}
#showcase{position:fixed;inset:0;z-index:6000;pointer-events:none;color:#fff;font-family:"Segoe UI",system-ui,-apple-system,sans-serif}
#showcase .sc-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,12,20,.78) 0,rgba(8,12,20,.42) 26%,rgba(8,12,20,0) 52%),linear-gradient(0deg,rgba(8,12,20,.55) 0,rgba(8,12,20,0) 22%)}
#showcase .sc-card{position:absolute;left:clamp(20px,5vw,72px);top:50%;transform:translateY(-50%);width:min(380px,calc(100vw - 40px));transition:opacity .6s ease,transform .6s ease}
#showcase .sc-card.out{opacity:0;transform:translateY(-46%)}
#showcase .sc-kicker{font-size:11px;letter-spacing:.32em;text-transform:uppercase;color:#cbd5e1}
#showcase .sc-title{font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:clamp(30px,4vw,52px);line-height:1.05;margin:10px 0 6px;text-wrap:balance}
#showcase .sc-sub{font-size:13px;color:#cbd5e1;letter-spacing:.04em}
#showcase .sc-rule{height:1px;background:linear-gradient(90deg,#e8b86b,rgba(232,184,107,0));margin:20px 0 6px}
#showcase .sc-row{display:flex;justify-content:space-between;align-items:baseline;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.14)}
#showcase .sc-row span{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#cbd5e1}
#showcase .sc-row b{font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:26px;font-variant-numeric:tabular-nums}
#showcase .sc-row b i{font-style:normal;font-size:13px;color:#cbd5e1;margin-left:4px}
#showcase .sc-checks{margin-top:14px;font-size:12px;letter-spacing:.06em;color:#cbd5e1}
#showcase .sc-checks em{font-style:normal;color:#e8b86b}
#showcase .sc-foot{position:absolute;left:clamp(20px,5vw,72px);right:clamp(20px,5vw,72px);bottom:26px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#cbd5e1}
#showcase .sc-sun{display:flex;align-items:center;gap:10px}
#showcase .sc-track{width:min(260px,32vw);height:2px;background:rgba(255,255,255,.25);position:relative}
#showcase .sc-dot{position:absolute;top:-4px;width:10px;height:10px;border-radius:50%;background:#e8b86b;transform:translateX(-50%);box-shadow:0 0 14px #e8b86b}
#showcase .sc-ctl{pointer-events:auto;display:flex;gap:8px}
#showcase .sc-ctl button{font:inherit;letter-spacing:.14em;text-transform:uppercase;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.3);border-radius:999px;padding:7px 14px;cursor:pointer}
#showcase .sc-ctl button:hover,#showcase .sc-ctl button:focus-visible{background:rgba(255,255,255,.24);outline:none}
#showcase .sc-note{position:absolute;right:clamp(20px,5vw,72px);top:24px;font-size:12px;letter-spacing:.06em;color:#fff;background:rgba(8,12,20,.62);padding:5px 10px;border-radius:6px}
@media (max-width:760px){#showcase .sc-shade{background:linear-gradient(0deg,rgba(8,12,20,.94) 0,rgba(8,12,20,.8) 48%,rgba(8,12,20,0) 66%)}#showcase .sc-card{left:20px;right:20px;width:auto;top:auto;bottom:118px;transform:none}#showcase .sc-card.out{transform:none}#showcase .sc-title{font-size:26px;margin:4px 0}#showcase .sc-rule{margin:8px 0 0}#showcase .sc-row{padding:5px 0}#showcase .sc-row b{font-size:19px}#showcase .sc-foot{left:12px;right:12px;bottom:14px;flex-direction:column;align-items:stretch;gap:10px;letter-spacing:.04em}#showcase .sc-ctl{justify-content:space-between}#showcase .sc-ctl button{min-height:42px;letter-spacing:.04em}#showcase .sc-track{flex:1;width:auto}#showcase .sc-note{left:20px;right:auto;top:16px;font-size:11px}#showcase .sc-row:nth-child(2),#showcase .sc-row:nth-child(4),#showcase .sc-row:nth-child(n+6){display:none}#showcase .sc-kicker{letter-spacing:.1em}}
@media (prefers-reduced-motion: reduce){#showcase .sc-card{transition:none}}
`;

/**
 * api: { scene, options() -> [{id, name, masses}], currentId(), design(option) -> D, project() -> {name},
 *        sunAt(hour) -> THREE.Vector3 | null, sunHours() -> [rise, set], dateLabel() -> string, restore() }
 */
export function setupShowcase(api) {
  let el = null, st = null, raf = 0;
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function mount() {
    if (!document.getElementById('showcase-css')) { const s = document.createElement('style'); s.id = 'showcase-css'; s.textContent = CSS; document.head.appendChild(s); }
    el = document.createElement('div');
    el.id = 'showcase';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Design showcase');
    el.innerHTML = `<div class="sc-shade"></div><div class="sc-note">Concept design · not for approval</div>
      <div class="sc-card out"><div class="sc-kicker" id="sc-kicker"></div><h1 class="sc-title" id="sc-title"></h1><div class="sc-sub" id="sc-sub"></div>
        <div class="sc-rule"></div><div id="sc-rows"></div><div class="sc-checks" id="sc-checks"></div></div>
      <div class="sc-foot"><div class="sc-sun"><span id="sc-time"></span><div class="sc-track"><div class="sc-dot" id="sc-dot"></div></div><span id="sc-date"></span></div>
        <div class="sc-ctl"><button type="button" id="sc-prev" aria-label="Previous option">←</button><button type="button" id="sc-pause">Pause</button><button type="button" id="sc-next" aria-label="Next option">→</button><button type="button" id="sc-exit">Exit</button></div></div>`;
    document.body.appendChild(el);
    el.querySelector('#sc-prev').onclick = () => go(-1);
    el.querySelector('#sc-next').onclick = () => go(1);
    el.querySelector('#sc-pause').onclick = togglePause;
    el.querySelector('#sc-exit').onclick = stop;
  }
  const planes = (h) => api.scene.scene.traverse((o) => { const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []; for (const m of ms) if (m.clippingPlanes) for (const p of m.clippingPlanes) p.constant = h; });
  const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;

  function show(i) {
    const opts = st.options;
    st.i = (i + opts.length) % opts.length;
    const o = opts[st.i], D = api.design(o), F = showcaseFigures(D);
    st.figures = F; st.top = Math.max(4, D.height || 0) + 3; st.t0 = performance.now(); st.pausedAt = null;
    const sc = api.scene;
    sc.clipH = reduced() ? null : 0.02;
    sc.setMasses(o.masses, null, { preview: true });
    sc.fit();
    sc.orbit.ph = 1.08; sc.orbit.r *= 0.92; st.th0 = sc.orbit.th; sc.place();
    const card = el.querySelector('.sc-card');
    card.classList.add('out');
    el.querySelector('#sc-kicker').textContent = opts.length > 1 ? `Option ${st.i + 1} of ${opts.length}` : 'Design';
    el.querySelector('#sc-title').textContent = o.name || 'Design';
    el.querySelector('#sc-sub').textContent = api.project().name || '';
    el.querySelector('#sc-rows').innerHTML = F.rows.map(([l, , u], k) => `<div class="sc-row"><span>${esc(l)}</span><b><em data-sc="${k}" style="font-style:normal">0</em>${u ? `<i>${esc(u)}</i>` : ''}</b></div>`).join('');
    el.querySelector('#sc-checks').innerHTML = F.checks.total ? `Design checks: <em>${F.checks.passed} of ${F.checks.total}</em> passed` : '';
    el.querySelector('#sc-date').textContent = api.dateLabel();
    setTimeout(() => st && card.classList.remove('out'), 60);
  }
  function frame(now) {
    if (!st) return;
    raf = requestAnimationFrame(frame);
    if (st.pausedAt != null) return;
    const T = SHOWCASE_TIMING, t = (now - st.t0) / 1000, sc = api.scene;
    // camera
    sc.orbit.th = st.th0 + (reduced() ? 0 : t * T.orbit); sc.place();
    // the building rises
    const k = reduced() ? 1 : ease(t / T.rise);
    if (sc.clipH != null) planes(0.02 + k * st.top);
    // figures count up with it
    st.figures.rows.forEach(([, v, , d], i) => { const n = el.querySelector(`[data-sc="${i}"]`); if (n) n.textContent = (v * k).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); });
    // the sun moves from morning to evening
    const [h0, h1] = st.hours, s = Math.min(1, Math.max(0, (t - T.rise - T.hold) / T.sun)), hour = t < T.rise + T.hold ? st.startHour : h0 + (h1 - h0) * s;
    if (!reduced() || !st.sunSet) { const v = api.sunAt(hour); if (v) sc.setSun(v); st.sunSet = true; }
    el.querySelector('#sc-time').textContent = hhmm(hour);
    el.querySelector('#sc-dot').style.left = `${100 * (hour - h0) / Math.max(0.1, h1 - h0)}%`;
    sc.need = true;
    if (t > T.rise + T.hold + T.sun + T.tail && st.options.length > 1 && st.auto) show(st.i + 1);
    else if (t > T.rise + T.hold + T.sun + T.tail && st.options.length === 1) st.t0 = now - (T.rise + T.hold) * 1000;   // one option: keep circling, replay the day
  }
  function go(d) { if (st) show(st.i + d); }
  function togglePause() {
    if (!st) return;
    if (st.pausedAt == null) st.pausedAt = performance.now(); else { st.t0 += performance.now() - st.pausedAt; st.pausedAt = null; }
    el.querySelector('#sc-pause').textContent = st.pausedAt == null ? 'Pause' : 'Play';
  }
  function key(e) {
    if (!st) return;
    if (e.key === 'Escape') stop();
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === ' ') togglePause();
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  function start() {
    if (st) return true;
    const options = api.options().filter((o) => o.masses?.length);
    if (!options.length) return false;
    if (!el) mount();
    const sc = api.scene, [rise, set] = api.sunHours();
    const h0 = Math.min(rise + 1, 11), h1 = Math.max(set - 1, 13);
    st = { options, i: 0, auto: true, hours: [h0, h1], startHour: h0, saved: { orbit: { ...sc.orbit, t: sc.orbit.t.clone() }, clipH: sc.clipH, showLabels: sc.showLabels } };
    document.body.classList.add('showcase-on');
    el.style.display = 'block';
    window.addEventListener('keydown', key, true);
    document.documentElement.requestFullscreen?.().catch(() => {});
    show(Math.max(0, options.findIndex((o) => o.id === api.currentId())));
    raf = requestAnimationFrame(frame);
    setTimeout(() => api.scene.resize(), 300);
    return true;
  }
  function stop() {
    if (!st) return;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', key, true);
    const sc = api.scene, s = st.saved;
    st = null;
    document.body.classList.remove('showcase-on');
    el.style.display = 'none';
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    sc.clipH = s.clipH;
    Object.assign(sc.orbit, { r: s.orbit.r, th: s.orbit.th, ph: s.orbit.ph }); sc.orbit.t.copy(s.orbit.t);
    api.restore();
    sc.place();
    setTimeout(() => sc.resize(), 300);
  }
  return { start, stop, active: () => !!st, state: () => (st ? { index: st.i, count: st.options.length, paused: st.pausedAt != null } : null), next: () => go(1) };
}
