// In-app Local AI Assistant drawer for REA Spacio.
// Connects strictly to a loopback OpenAI-compatible server (default: local llama-server Qwen3-14B on 127.0.0.1:8080)
// so zero project data leaves the user's PC, at $0 API cost, with live token streaming, Approve/Cancel on destructive
// edits, selected-building awareness, and full Undo.

const DEFAULT_BASE_URL = 'http://127.0.0.1:8080';
const DEFAULT_MODEL = 'qwen3-14b';
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const VALID_USES = new Set(['residential', 'office', 'retail', 'hotel', 'mixed', 'parking']);
const BRIEF_FIELDS = [
  'target_gfa', 'max_far', 'max_coverage', 'max_height', 'max_floors',
  'setback_front', 'setback_side', 'setback_rear', 'typical_ftf', 'podium_ftf', 'podium_floors',
];

function validateLoopbackUrl(raw) {
  const s = String(raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  try {
    const u = new URL(s);
    if ((u.protocol === 'http:' || u.protocol === 'https:') && ALLOWED_HOSTS.has(u.hostname)) {
      return `${u.protocol}//${u.host}`;
    }
  } catch { /* fall through */ }
  return null;
}

function polyStats(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return { area_m2: 0, cx: 0, cy: 0, width_m: 0, depth_m: 0 };
  let area2 = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
    area2 += x1 * y2 - x2 * y1;
    if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
    if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
  }
  return {
    area_m2: Math.round(Math.abs(area2) * 50) / 100,
    cx: Math.round(((minX + maxX) / 2) * 100) / 100,
    cy: Math.round(((minY + maxY) / 2) * 100) / 100,
    width_m: Math.round((maxX - minX) * 100) / 100,
    depth_m: Math.round((maxY - minY) * 100) / 100,
  };
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_project_info',
      description: 'Read the currently open ArchiTwin Concept project: plot size, brief targets, currently selected building ID, active alternative, all buildings, and live calculated GFA/FAR/homes/parking figures.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_failing_checks',
      description: 'List all failing or unverified planning/code checks for the current design (FAR, height, setbacks, parking, daylight, travel distance, etc.).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_building',
      description: 'Add a new rectangular building to the active 3D design. Immediately updates the 3D scene and live figures, with Undo support.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Building name (e.g. Tower A)' },
          use: { type: 'string', enum: ['residential', 'office', 'retail', 'hotel', 'mixed', 'parking'] },
          floors: { type: 'integer', description: 'Number of storeys (1-120)' },
          width: { type: 'number', description: 'Width in metres (4-300)' },
          depth: { type: 'number', description: 'Depth in metres (4-300)' },
          ftf: { type: 'number', description: 'Floor-to-floor height in metres (default 3.2 residential, 4.5 retail)' },
          base: { type: 'number', description: 'Base elevation in metres (default 0)' },
          x: { type: 'number', description: 'Optional center X coordinate in plot metres (defaults to plot center)' },
          y: { type: 'number', description: 'Optional center Y coordinate in plot metres (defaults to plot center)' },
        },
        required: ['floors', 'width', 'depth'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_building',
      description: 'Modify an existing building in the active 3D design (floors, use, name, floor-to-floor height, or base elevation). Omit mass_id to target the currently selected building.',
      parameters: {
        type: 'object',
        properties: {
          mass_id: { type: 'string', description: 'Building mass_id from get_project_info (optional if a building is currently selected)' },
          name: { type: 'string' },
          use: { type: 'string', enum: ['residential', 'office', 'retail', 'hotel', 'mixed', 'parking'] },
          floors: { type: 'integer', description: '1-120' },
          ftf: { type: 'number', description: '2.2-12.0 m' },
          base: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_building',
      description: 'Delete a building from the active 3D design by its mass_id (requires user Approve confirmation; supports Undo).',
      parameters: {
        type: 'object',
        properties: { mass_id: { type: 'string' } },
        required: ['mass_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'focus_building',
      description: 'Select a building in the 3D scene and frame the camera on the site.',
      parameters: {
        type: 'object',
        properties: { mass_id: { type: 'string', description: 'Building mass_id to select and focus' } },
        required: ['mass_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_three_concepts',
      description: 'Run ArchiTwin Concept deterministic massing generator to create 3 concept options (point tower, courtyard, parallel slabs) for the current plot and brief.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_brief',
      description: 'Update design brief limits/targets (target_gfa, max_far, max_coverage, max_height, max_floors, setbacks, typical_ftf, podium_ftf, podium_floors).',
      parameters: {
        type: 'object',
        properties: {
          target_gfa: { type: 'number' },
          max_far: { type: 'number' },
          max_coverage: { type: 'number' },
          max_height: { type: 'number' },
          max_floors: { type: 'integer' },
          setback_front: { type: 'number' },
          setback_side: { type: 'number' },
          setback_rear: { type: 'number' },
          typical_ftf: { type: 'number' },
          podium_ftf: { type: 'number' },
          podium_floors: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_street_map',
      description: 'Turn the street map under the 3D model ON or OFF.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'undo_last_change',
      description: 'Undo the last edit made in ArchiTwin Concept.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sync_to_masterplan_twin',
      description: 'Build a verified concept-package/0 from the active ArchiTwin Concept design and push it directly into ArchiTwin Hub (local or hosted cloud) with 1 click.',
      parameters: {
        type: 'object',
        properties: {
          project_id: { type: 'integer', description: 'Optional ArchiTwin Hub project ID (defaults to first available project)' },
        },
      },
    },
  },
];

async function streamChatCompletion(baseUrl, payload, onDelta, signal) {
  const res = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, stream: true }),
    signal,
  });
  if (!res.ok) throw new Error(`Local AI HTTP ${res.status}`);
  if (!res.body) {
    const data = await res.json();
    const msg = data?.choices?.[0]?.message || {};
    return { content: msg.content || '', reasoning: msg.reasoning_content || '', tool_calls: msg.tool_calls || [] };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let content = '';
  let reasoning = '';
  const tcMap = new Map();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      let chunk;
      try { chunk = JSON.parse(raw); } catch { continue; }
      const delta = chunk?.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
        reasoning += delta.reasoning_content;
        onDelta?.({ content, reasoning });
      }
      if (typeof delta.content === 'string' && delta.content) {
        content += delta.content;
        onDelta?.({ content, reasoning });
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          if (!tcMap.has(idx)) {
            tcMap.set(idx, { id: tc.id || `call_${idx}`, type: 'function', function: { name: '', arguments: '' } });
          }
          const entry = tcMap.get(idx);
          if (tc.id) entry.id = tc.id;
          if (tc.function?.name) entry.function.name += tc.function.name;
          if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
        }
      }
    }
  }
  const tool_calls = [...tcMap.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  return { content, reasoning, tool_calls };
}

export function setupAiAssistant({
  state, alt, masses, pushUndo, undo, commit, scene, showGroundMap,
  selectBuilding, generateThreeConcepts, syncToMasterplanTwin, toast,
}) {
  const drawer = document.getElementById('drawer-ai-chat');
  if (!drawer) return;

  const logEl = drawer.querySelector('#ai-chat-log');
  const inputEl = drawer.querySelector('#ai-chat-input');
  const sendBtn = drawer.querySelector('#ai-chat-send');
  const statusEl = drawer.querySelector('#ai-chat-status');
  const undoBtn = drawer.querySelector('#ai-chat-undo');
  const clearBtn = drawer.querySelector('#ai-chat-clear');
  const urlInput = drawer.querySelector('#ai-chat-url');
  const modelInput = drawer.querySelector('#ai-chat-model');

  let baseUrl = DEFAULT_BASE_URL;
  let modelId = DEFAULT_MODEL;
  try {
    baseUrl = validateLoopbackUrl(localStorage.getItem('rea.localAiUrl')) || DEFAULT_BASE_URL;
    modelId = localStorage.getItem('rea.localAiModel') || DEFAULT_MODEL;
  } catch { /* ignore storage errors */ }
  if (urlInput) urlInput.value = baseUrl;
  if (modelInput) modelInput.value = modelId;

  const history = [];
  let busy = false;
  let activeAbort = null;

  async function checkHealth() {
    if (!statusEl) return false;
    const valid = validateLoopbackUrl(urlInput?.value || baseUrl);
    if (!valid) {
      statusEl.textContent = 'Loopback URL only (127.0.0.1)';
      statusEl.style.color = '#dc2626';
      return false;
    }
    baseUrl = valid;
    modelId = (modelInput?.value || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    try {
      localStorage.setItem('rea.localAiUrl', baseUrl);
      localStorage.setItem('rea.localAiModel', modelId);
    } catch { /* ignore */ }
    try {
      const r = await fetch(`${baseUrl}/health`, { method: 'GET' });
      if (r.ok) {
        statusEl.textContent = `Local AI online (${modelId})`;
        statusEl.style.color = '#16a34a';
        return true;
      }
    } catch { /* offline */ }
    statusEl.textContent = 'Local AI offline — start llama-server on :8080';
    statusEl.style.color = '#d97706';
    return false;
  }

  function createBubble(role, text = '', meta = '') {
    const div = document.createElement('div');
    const isUser = role === 'user';
    const isTool = role === 'tool';
    div.style.cssText = isTool
      ? 'font-size:11px;color:#475569;background:#f1f5f9;border-left:3px solid #2563eb;padding:5px 8px;border-radius:6px;white-space:pre-wrap;word-break:break-word;'
      : isUser
        ? 'align-self:flex-end;max-width:88%;background:#2563eb;color:#fff;padding:8px 10px;border-radius:10px 10px 2px 10px;font-size:12.5px;white-space:pre-wrap;word-break:break-word;'
        : 'align-self:flex-start;max-width:94%;background:#f8fafc;color:#0f172a;border:1px solid #e2e8f0;padding:8px 10px;border-radius:10px 10px 10px 2px;font-size:12.5px;white-space:pre-wrap;word-break:break-word;';
    div.textContent = meta ? `${meta}\n${text}` : text;
    if (logEl) {
      logEl.appendChild(div);
      logEl.scrollTop = logEl.scrollHeight;
    }
    return div;
  }

  function requestApproval(summaryText) {
    return new Promise((resolve) => {
      if (!logEl) { resolve(false); return; }
      const card = document.createElement('div');
      card.style.cssText = 'background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;padding:8px 10px;font-size:12px;color:#78350f;display:flex;flex-direction:column;gap:6px;';
      const msg = document.createElement('div');
      msg.textContent = summaryText;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:6px;';
      const okBtn = document.createElement('button');
      okBtn.type = 'button'; okBtn.className = 'btn sm pri'; okBtn.textContent = 'Approve';
      const noBtn = document.createElement('button');
      noBtn.type = 'button'; noBtn.className = 'btn sm'; noBtn.textContent = 'Cancel';
      const finish = (approved) => {
        okBtn.disabled = true; noBtn.disabled = true;
        msg.textContent = `${summaryText} — ${approved ? 'Approved' : 'Cancelled'}`;
        resolve(approved);
      };
      okBtn.onclick = () => finish(true);
      noBtn.onclick = () => finish(false);
      row.append(okBtn, noBtn);
      card.append(msg, row);
      logEl.appendChild(card);
      logEl.scrollTop = logEl.scrollHeight;
    });
  }

  async function executeTool(name, args = {}) {
    const S = state();
    const proj = S.project;
    if (!proj) return { error: 'No project is currently open.' };

    if (name === 'get_project_info') {
      const a = alt();
      const plot = polyStats(proj.site?.plot);
      const bldgs = (masses() || []).map((m) => {
        const st = polyStats(m.shapes?.[0]?.outer);
        return {
          mass_id: m.id,
          name: m.name || m.id,
          selected: m.id === S.sel,
          use: m.use,
          floors: m.floors,
          ftf: m.ftf,
          base: m.base || 0,
          footprint_m2: st.area_m2,
          size_m: [st.width_m, st.depth_m],
          center: [st.cx, st.cy],
        };
      });
      const D = S.D || {};
      return {
        name: proj.name,
        address: proj.site?.address || '',
        has_map_origin: Boolean(proj.site?.origin),
        street_map_visible: Boolean(scene?.groundMap),
        selected_mass_id: S.sel || null,
        plot,
        brief: proj.brief || {},
        active_alternative: a ? { id: a.id, name: a.name } : null,
        building_count: bldgs.length,
        buildings: bldgs,
        live_metrics: {
          gfa_m2: D.gfa != null ? Math.round(D.gfa) : null,
          far: D.far != null ? Number(D.far.toFixed(2)) : null,
          coverage_pct: D.coverage != null ? Math.round(D.coverage) : null,
          homes: D.units ?? null,
          parking_required: D.parking?.required ?? null,
          parking_provided: D.parking?.provided ?? null,
          basements_needed: Number.isFinite(D.parking?.basements) ? D.parking.basements : null,
        },
      };
    }

    if (name === 'get_failing_checks') {
      const checks = S.D?.checks || [];
      const failing = checks
        .filter((c) => c.status === 'fail')
        .map((c) => ({ group: c.group, rule: c.rule, value: c.value, limit: c.limit, where: c.where || null, note: c.note || null }));
      const pending = checks.filter((c) => ['na', 'stale', 'unverified'].includes(c.status)).length;
      return {
        rule_preset: proj.rules?.label || proj.rules?.preset || 'custom',
        total_checks: checks.length,
        failing_count: failing.length,
        pending_count: pending,
        failing,
      };
    }

    if (name === 'add_building') {
      const floors = Math.round(Number(args.floors));
      const width = Number(args.width);
      const depth = Number(args.depth);
      if (!Number.isFinite(floors) || floors < 1 || floors > 120) return { error: 'floors must be 1-120' };
      if (!Number.isFinite(width) || width < 4 || width > 300) return { error: 'width must be 4-300 m' };
      if (!Number.isFinite(depth) || depth < 4 || depth > 300) return { error: 'depth must be 4-300 m' };
      const use = VALID_USES.has(String(args.use || 'residential').toLowerCase()) ? String(args.use || 'residential').toLowerCase() : 'residential';
      const ftf = args.ftf != null ? Number(args.ftf) : (use === 'retail' ? 4.5 : 3.2);
      if (!Number.isFinite(ftf) || ftf < 2.2 || ftf > 12) return { error: 'ftf must be 2.2-12 m' };
      const base = Number(args.base || 0) || 0;

      let a = alt();
      if (!a) {
        a = { id: `alt_${Date.now().toString(36)}`, name: 'Design 1', masses: [] };
        proj.alternatives = [a];
        proj.activeAlt = a.id;
        S.altId = a.id;
      }
      a.masses = a.masses || [];
      const plot = polyStats(proj.site?.plot);
      const cx = args.x != null && Number.isFinite(Number(args.x)) ? Number(args.x) : plot.cx;
      const cy = args.y != null && Number.isFinite(Number(args.y)) ? Number(args.y) : plot.cy;
      const hw = width / 2, hd = depth / 2;
      const massId = `ai_${Math.random().toString(16).slice(2, 10)}`;
      const bName = String(args.name || `AI ${use[0].toUpperCase() + use.slice(1)} ${floors}F`).slice(0, 80);

      pushUndo();
      a.masses.push({
        id: massId,
        name: bName,
        use,
        floors,
        ftf,
        base,
        autoBase: false,
        shapes: [{
          outer: [
            [Math.round((cx - hw) * 100) / 100, Math.round((cy - hd) * 100) / 100],
            [Math.round((cx + hw) * 100) / 100, Math.round((cy - hd) * 100) / 100],
            [Math.round((cx + hw) * 100) / 100, Math.round((cy + hd) * 100) / 100],
            [Math.round((cx - hw) * 100) / 100, Math.round((cy + hd) * 100) / 100],
          ],
          holes: [],
        }],
      });
      S.sel = massId;
      commit();
      scene?.fit?.();
      toast?.(`AI added ${bName} (${floors}F, ${width}×${depth}m)`);
      return { ok: true, mass_id: massId, name: bName, use, floors, ftf, size_m: [width, depth], center: [cx, cy] };
    }

    if (name === 'update_building') {
      const targetId = args.mass_id || S.sel;
      const m = (masses() || []).find((x) => x.id === targetId);
      if (!m) return { error: targetId ? `Building '${targetId}' not found.` : 'No building selected and no mass_id provided.' };
      pushUndo();
      if (args.name != null) m.name = String(args.name).slice(0, 80);
      if (args.use != null && VALID_USES.has(String(args.use).toLowerCase())) m.use = String(args.use).toLowerCase();
      if (args.floors != null) {
        const fl = Math.round(Number(args.floors));
        if (fl >= 1 && fl <= 120) m.floors = fl;
      }
      if (args.ftf != null) {
        const fv = Number(args.ftf);
        if (fv >= 2.2 && fv <= 12) m.ftf = fv;
      }
      if (args.base != null && Number.isFinite(Number(args.base))) m.base = Number(args.base);
      commit();
      toast?.(`AI updated ${m.name || m.id}`);
      return { ok: true, mass_id: m.id, name: m.name, use: m.use, floors: m.floors, ftf: m.ftf, base: m.base };
    }

    if (name === 'delete_building') {
      const a = alt();
      const targetId = args.mass_id || S.sel;
      const idx = (a?.masses || []).findIndex((x) => x.id === targetId);
      if (idx < 0) return { error: `Building '${targetId}' not found.` };
      const bName = a.masses[idx].name || a.masses[idx].id;
      const approved = await requestApproval(`Delete building "${bName}" (${a.masses[idx].floors}F)?`);
      if (!approved) return { cancelled: true, reason: 'User cancelled deletion.' };
      pushUndo();
      const [removed] = a.masses.splice(idx, 1);
      if (S.sel === removed.id) S.sel = null;
      commit();
      toast?.(`AI removed ${removed.name || removed.id}`);
      return { ok: true, removed_id: removed.id, removed_name: removed.name || removed.id };
    }

    if (name === 'focus_building') {
      const m = (masses() || []).find((x) => x.id === args.mass_id);
      if (!m) return { error: `Building '${args.mass_id}' not found.` };
      selectBuilding?.(m.id);
      scene?.fit?.();
      return { ok: true, focused_id: m.id, name: m.name || m.id };
    }

    if (name === 'generate_three_concepts') {
      if (typeof generateThreeConcepts !== 'function') return { error: 'Concept generator unavailable.' };
      await generateThreeConcepts();
      return {
        ok: true,
        options_generated: (S.options || []).map((o) => ({
          name: o.name,
          kind: o.kind,
          gfa_m2: o.D?.gfa != null ? Math.round(o.D.gfa) : null,
          far: o.D?.far != null ? Number(o.D.far.toFixed(2)) : null,
          homes: o.D?.units ?? null,
        })),
      };
    }

    if (name === 'update_brief') {
      const updates = {};
      for (const k of BRIEF_FIELDS) {
        if (args[k] != null && Number.isFinite(Number(args[k]))) {
          updates[k] = (k === 'max_floors' || k === 'podium_floors') ? Math.round(Number(args[k])) : Number(args[k]);
        }
      }
      if (!Object.keys(updates).length) return { error: 'No valid brief fields provided.' };
      pushUndo();
      proj.brief = Object.assign(proj.brief || {}, updates);
      commit();
      toast?.('AI updated design brief');
      return { ok: true, updated: updates };
    }

    if (name === 'toggle_street_map') {
      showGroundMap?.(Boolean(args.enabled));
      return { ok: true, enabled: Boolean(args.enabled) };
    }

    if (name === 'undo_last_change') {
      undo();
      toast?.('Undid last change');
      return { ok: true };
    }

    if (name === 'sync_to_masterplan_twin') {
      if (typeof syncToMasterplanTwin !== 'function') return { error: 'ArchiTwin Hub sync unavailable.' };
      const approved = await requestApproval(`Sync current design to ArchiTwin Hub${args.project_id ? ` (Project #${args.project_id})` : ''}?`);
      if (!approved) return { cancelled: true, reason: 'User cancelled sync.' };
      try {
        const res = await syncToMasterplanTwin(args.project_id);
        if (res?.ok) toast?.(`Synced to ArchiTwin Hub Project #${res.project_id} (v${res.version_no || '?'})`);
        return res;
      } catch (err) {
        return { error: err?.message || 'Sync to ArchiTwin Hub failed.' };
      }
    }

    return { error: `Unknown tool: ${name}` };
  }

  async function sendPrompt(text) {
    const prompt = String(text || '').trim();
    if (!prompt || busy) return;
    const valid = validateLoopbackUrl(urlInput?.value || baseUrl);
    if (!valid) {
      createBubble('assistant', 'Only local loopback AI URLs (http://127.0.0.1:8080) are allowed for security.');
      return;
    }
    baseUrl = valid;
    modelId = (modelInput?.value || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    busy = true;
    activeAbort = new AbortController();
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = '…'; }
    createBubble('user', prompt);
    history.push({ role: 'user', content: prompt });

    const S = state();
    const selObj = (masses() || []).find((m) => m.id === S.sel);
    const selNote = selObj
      ? `Currently selected 3D building: id="${selObj.id}", name="${selObj.name || selObj.id}", use="${selObj.use}", floors=${selObj.floors}.`
      : 'No 3D building is currently selected.';

    const sysPrompt = [
      'You are the local ArchiTwin Concept 3D Architectural Assistant running on the user PC.',
      selNote,
      'Always use tools to read or modify the open 3D project instead of guessing figures.',
      'Keep replies concise and report exact tool results. Do not claim Dubai authority approval.',
    ].join(' ');

    try {
      for (let step = 0; step < 6; step++) {
        const bubble = createBubble('assistant', 'Thinking…');
        const streamed = await streamChatCompletion(
          baseUrl,
          {
            model: modelId,
            messages: [{ role: 'system', content: sysPrompt }, ...history.slice(-16)],
            tools: TOOLS,
            tool_choice: 'auto',
            max_tokens: 1536,
          },
          ({ content, reasoning }) => {
            if (content) {
              bubble.textContent = content;
            } else if (reasoning) {
              bubble.textContent = `Thinking… (${reasoning.length} chars)`;
            }
            if (logEl) logEl.scrollTop = logEl.scrollHeight;
          },
          activeAbort.signal,
        );

        const toolCalls = streamed.tool_calls || [];
        history.push({
          role: 'assistant',
          content: streamed.content || '',
          ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
        });

        if (!toolCalls.length) {
          bubble.textContent = streamed.content.trim() || '(Done)';
          break;
        }

        if (!streamed.content.trim()) bubble.remove();

        for (const tc of toolCalls) {
          const fnName = tc.function?.name || '';
          let fnArgs = {};
          try { fnArgs = JSON.parse(tc.function?.arguments || '{}'); } catch { fnArgs = {}; }
          const result = await executeTool(fnName, fnArgs);
          createBubble('tool', JSON.stringify(result), `Tool: ${fnName}`);
          history.push({
            role: 'tool',
            tool_call_id: tc.id || `call_${step}`,
            name: fnName,
            content: JSON.stringify(result),
          });
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        createBubble('assistant', `Local AI request failed: ${e.message}. Make sure llama-server is running on ${baseUrl}.`);
      }
    } finally {
      busy = false;
      activeAbort = null;
      if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'Send'; }
    }
  }

  sendBtn?.addEventListener('click', () => {
    const v = inputEl?.value || '';
    if (inputEl) inputEl.value = '';
    sendPrompt(v);
  });
  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const v = inputEl.value;
      inputEl.value = '';
      sendPrompt(v);
    }
  });
  undoBtn?.addEventListener('click', () => { undo(); toast?.('Undid last change'); });
  clearBtn?.addEventListener('click', () => {
    activeAbort?.abort();
    history.length = 0;
    if (logEl) logEl.innerHTML = '';
  });
  urlInput?.addEventListener('change', () => checkHealth());
  modelInput?.addEventListener('change', () => checkHealth());
  drawer.querySelectorAll('[data-ai-quick]').forEach((b) => {
    b.addEventListener('click', () => sendPrompt(b.dataset.aiQuick));
  });

  document.querySelector('.spacio-dock-btn[data-drawer="ai-chat"]')?.addEventListener('click', () => {
    setTimeout(checkHealth, 50);
  });
}
