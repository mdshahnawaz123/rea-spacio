// T-067 Part A: Roof uses panel (#roof-uses-panel) + 3D roof zone overlays (gRoofUses).
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { massTop } from './model.js';
import {
  ROOF_USE_KINDS,
  ROOF_USE_LIMITS,
  usableRoofRegion,
  splitRoofIntoZones,
  summarizeRoofUses, roofObstacles, isFlatRoof, liveRoofZones } from './roof-uses.js';
import * as P from './poly.js';

function injectStyles() {
  if (document.getElementById('ru-styles')) return;
  const st = document.createElement('style');
  st.id = 'ru-styles';
  st.textContent = `
    #roof-uses-panel {
      position: fixed; top: 78px; right: 84px; width: min(390px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 118;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #roof-uses-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #roof-uses-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .ru-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .ru-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .ru-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
    .ru-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .ru-btn { padding: 5px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .ru-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .ru-input { padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 64px; background: #fff; color: #0f172a; }
    .ru-dot { width: 10px; height: 10px; border-radius: 2px; display: inline-block; flex-shrink: 0; }
  `;
  document.head.appendChild(st);
}

export function mountRoofUsesPanel({ S, scene, pushUndo, markDirty, commit, toast }) {
  injectStyles();

  let panel = document.getElementById('roof-uses-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'roof-uses-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let selectedMassId = null;
  let draftShares = { garden: 30, terrace: 25, pool: 0, play: 0, solar: 35, plant: 10 };
  let draftRates = {}; // empty by default — costs only when user types a rate
  let overlayGroup = null;

  function setBtnPressed(on) {
    const b = document.getElementById('btool-roof-uses');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function rebuildRoof3D() {
    if (!scene?.scene) return;
    if (overlayGroup) {
      overlayGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      scene.scene.remove(overlayGroup);
      overlayGroup = null;
    }
    const zones = liveRoofZones(S.project?.roofZones, S.D?.masses || []);
    if (!zones.length || !S.D?.masses?.length) { scene.need = true; return; }

    const g = new THREE.Group();
    g.name = 'gRoofUses';
    const byId = new Map(S.D.masses.map((x) => [x.m.id, x.m]));
    for (const z of zones) {
      const m = byId.get(z.massId);
      if (!m || !z.shapes?.length) continue;
      const topY = massTop(m) + 0.08;
      const mat = new THREE.MeshStandardMaterial({
        color: ROOF_USE_KINDS[z.kind]?.color ?? 0x64748b,
        roughness: 0.75,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      });
      for (const s of z.shapes) {
        if (!s.outer || s.outer.length < 3) continue;
        const sh = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1])));
        for (const h of s.holes || []) if (h.length >= 3) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
        const geo = new THREE.ShapeGeometry(sh);
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, topY, 0);
        g.add(new THREE.Mesh(geo, mat));
      }
    }
    overlayGroup = g;
    scene.scene.add(g);
    scene.need = true;
  }

  function renderPanel() {
    if (!panel) return;
    const all = S.D?.masses || [], masses = all.filter(isFlatRoof).map((x) => x.m);
    const blockedBy = (m) => { const x = all.find((o) => o.m === m); return x ? roofObstacles(x, all) : []; };
    const free = (m) => P.regionArea(usableRoofRegion(m, blockedBy(m)));
    if (!selectedMassId || !masses.some((m) => m.id === selectedMassId)) {
      // the building with the largest free roof first: a podium under a tower has none
      selectedMassId = masses.map((m) => [m.id, free(m)]).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    }
    const curMass = masses.find((m) => m.id === selectedMassId) || null;
    const zones = liveRoofZones(S.project?.roofZones, all);
    const summary = summarizeRoofUses(masses, zones, Object.fromEntries(masses.map((m) => [m.id, blockedBy(m)])));
    const roofArea = curMass ? P.regionArea(usableRoofRegion(curMass, blockedBy(curMass))) : 0;

    panel.innerHTML = `
      <div class="ru-head">
        <span style="flex:1">${H(tr('ru.title', 'Roof uses'))}</span>
        <button class="ru-btn" id="ru-close" aria-label="${H(tr('ru.close', 'Close'))}">×</button>
      </div>
      <div class="ru-body">
        ${masses.length ? `
          <div class="ru-card">
            <label style="font-weight:600">${H(tr('ru.building', 'Building'))}
              <select class="ru-input" id="ru-mass-sel" style="width:100%;margin-top:4px">
                ${masses.map((m) => `<option value="${H(m.id)}" ${m.id === selectedMassId ? 'selected' : ''}>${H(m.name || tr('ru.building_n', 'Building {n}', { n: masses.indexOf(m) + 1 }))} (${N(P.regionArea(m.shapes), 0)} m²)</option>`).join('')}
              </select>
            </label>
            <div style="font-size:11px;color:#475569">${H(tr('ru.usable_area', 'Usable flat roof: {a} m² (inside edge, off cores)', { a: N(roofArea, 1) }))}</div>
            ${Object.values(ROOF_USE_KINDS).map((k) => `
              <div class="ru-row" style="justify-content:space-between">
                <span class="ru-row"><span class="ru-dot" style="background:${k.css}"></span>${H(tr(`ru.kind_${k.kind}`, k.label))}</span>
                <div class="ru-row">
                  <input class="ru-input" type="number" min="0" max="100" step="5" data-ru-share="${k.kind}" value="${draftShares[k.kind] ?? 0}" style="width:52px" title="Share %">
                  <span style="font-size:11px;color:#64748b">%</span>
                  <input class="ru-input" type="number" min="0" step="10" data-ru-rate="${k.kind}" placeholder="${H(tr('ru.rate_ph', 'rate/m²'))}" value="${H(String(draftRates[k.kind] ?? ''))}" style="width:68px">
                </div>
              </div>
            `).join('')}
            <div class="ru-row">
              <button class="ru-btn primary" id="ru-apply" style="flex:1">${H(tr('ru.apply_split', 'Split roof into areas'))}</button>
              <button class="ru-btn" id="ru-clear">${H(tr('ru.clear', 'Clear'))}</button>
            </div>
          </div>

          ${summary.hasZones ? `
            <div class="ru-card" id="ru-list-card">
              <b>${H(tr('ru.area_list', 'Roof area list'))}</b>
              ${summary.zones.map((z) => `
                <div class="ru-row" style="justify-content:space-between">
                  <span class="ru-row"><span class="ru-dot" style="background:${z.css}"></span>${H(z.name)}</span>
                  <span><b>${N(z.area, 1)} m²</b>${z.cost != null ? ` · ${N(z.cost, 0)}` : ''}</span>
                </div>
              `).join('')}
              <div style="border-top:1px solid #e2e8f0;padding-top:4px;font-weight:600">
                ${H(tr('ru.total_line', 'Total: {a} m²', { a: N(summary.totalArea, 1) }))}
                ${summary.solarArea != null ? ` · ${H(tr('ru.solar_line', 'Solar area: {s} m²', { s: N(summary.solarArea, 1) }))}` : ''}
                ${summary.totalCost != null ? ` · ${H(tr('ru.cost_line', 'Cost: {c}', { c: N(summary.totalCost, 0) }))}` : ''}
              </div>
            </div>
          ` : ''}
        ` : `<div class="ru-card">${H(tr('ru.no_buildings', 'Add a building first to plan flat-roof uses.'))}</div>`}
      </div>
    `;

    panel.querySelector('#ru-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
      setBtnPressed(false);
    };
    const sel = panel.querySelector('#ru-mass-sel');
    if (sel) sel.onchange = () => { selectedMassId = sel.value; renderPanel(); };
    panel.querySelectorAll('[data-ru-share]').forEach((inp) => {
      inp.oninput = () => { draftShares[inp.dataset.ruShare] = Number(inp.value) || 0; };
    });
    panel.querySelectorAll('[data-ru-rate]').forEach((inp) => {
      inp.oninput = () => { draftRates[inp.dataset.ruRate] = inp.value; };
    });

    const applyBtn = panel.querySelector('#ru-apply');
    if (applyBtn) applyBtn.onclick = () => {
      if (!curMass) return;
      if (!(roofArea > 0)) { toast?.(tr('ru.no_free_roof', 'This roof has no free flat area: another building stands on it, or it is not flat. Choose another building.')); return; }
      const specs = Object.keys(ROOF_USE_KINDS)
        .filter((k) => Number(draftShares[k]) > 0)
        .map((k) => ({ kind: k, share: Number(draftShares[k]), rate: draftRates[k] }));
      const nextForMass = splitRoofIntoZones(curMass, specs, blockedBy(curMass));
      const others = (S.project.roofZones || []).filter((z) => z.massId !== curMass.id);
      if (others.length + nextForMass.length > ROOF_USE_LIMITS.maxZones) {
        toast?.('Roof zone limit reached.');
        return;
      }
      pushUndo();
      S.project.roofZones = [...others, ...nextForMass];
      markDirty();
      commit?.();
      rebuildRoof3D();
      toast?.(tr('ru.saved', 'Roof areas updated. Undo with Ctrl+Z.'));
      renderPanel();
    };

    const clearBtn = panel.querySelector('#ru-clear');
    if (clearBtn) clearBtn.onclick = () => {
      if (!(S.project?.roofZones?.length)) return;
      pushUndo();
      delete S.project.roofZones;
      markDirty();
      commit?.();
      rebuildRoof3D();
      renderPanel();
    };
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) { rebuildRoof3D(); renderPanel(); }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      rebuildRoof3D();
      renderPanel();
    },
    refresh() {
      rebuildRoof3D();
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    isOpen: () => open,
  };
}
