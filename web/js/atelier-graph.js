// Atelier: a node canvas for design work. Blocks hold text or images; an output of one block is wired to an input
// of another; running a block uses what flows in and passes its result on. This file is the model and the run
// engine only (no screen code, no AI calls): the blocks' work is done by "executors" handed in by the app.

export const NODE_TYPES = {
  text: { label: 'Text', hint: 'A brief, a prompt or a note', inputs: {}, output: 'text', runnable: false },
  image: { label: 'Image', hint: 'A sketch, photo or drawing you add', inputs: {}, output: 'image', runnable: false },
  view: { label: '3D view', hint: 'The current view of your design', inputs: {}, output: 'image', runnable: true },
  figures: { label: 'Design figures', hint: 'Areas, storeys and checks of your design, as text', inputs: {}, output: 'text', runnable: true },
  plans: { label: 'Floor plans', hint: 'Draws measured floor plan options inside your building outline, from a written prompt', inputs: { prompt: 'text' }, output: 'image', runnable: true },
  massing: { label: 'Brief to massing', hint: 'Reads a written brief and proposes the massing', inputs: { brief: 'text' }, output: 'text', runnable: true },
  generate: { label: 'Generate image', hint: 'Makes images from text and an optional reference image', inputs: { prompt: 'text', reference: 'image' }, output: 'image', runnable: true },
};
export const STYLES = [['photoreal_daylight', 'Photoreal daylight'], ['golden_hour', 'Golden hour'], ['clay_model', 'Clay model'], ['nordic_dusk', 'Blue hour'], ['watercolor_sketch', 'Watercolour sketch']];
const DEFAULTS = { text: { text: '' }, image: { src: '' }, view: {}, figures: {}, massing: {}, plans: { building: '' }, generate: { style: 'photoreal_daylight', count: 1 } };

let seq = 0;
const nid = () => `n${Date.now().toString(36)}${(++seq).toString(36)}`;

export function createBoard(name = 'Board') { return { version: 1, name, nodes: [], edges: [] }; }

export function addNode(board, type, x = 0, y = 0, data = {}) {
  if (!NODE_TYPES[type]) throw new Error(`Unknown block type: ${type}`);
  const node = { id: nid(), type, x, y, data: { ...DEFAULTS[type], ...data }, output: null, status: 'idle', error: '' };
  if (type === 'text') node.output = { text: node.data.text };
  if (type === 'image' && node.data.src) node.output = { images: [node.data.src], pick: 0 };
  board.nodes.push(node);
  return node;
}
export const getNode = (board, id) => board.nodes.find((n) => n.id === id) || null;

/** Blocks reachable downstream from a block (not including it). */
export function downstream(board, id) {
  const out = new Set(), todo = [id];
  while (todo.length) { const c = todo.pop(); for (const e of board.edges) if (e.from === c && !out.has(e.to)) { out.add(e.to); todo.push(e.to); } }
  return out;
}

/** Why a wire is not allowed, or null if it is. */
export function connectProblem(board, from, to, port) {
  const a = getNode(board, from), b = getNode(board, to);
  if (!a || !b) return 'That block no longer exists.';
  if (from === to) return 'A block cannot feed itself.';
  const want = NODE_TYPES[b.type].inputs[port];
  if (!want) return `${NODE_TYPES[b.type].label} has no “${port}” input.`;
  const have = NODE_TYPES[a.type].output;
  if (have !== want) return `This input takes ${want === 'text' ? 'text' : 'an image'}, and ${NODE_TYPES[a.type].label} gives ${have === 'text' ? 'text' : 'an image'}.`;
  if (downstream(board, to).has(from)) return 'That would make a loop.';
  if (board.edges.some((e) => e.from === from && e.to === to && e.port === port)) return 'These are already connected.';
  return null;
}
export function connect(board, from, to, port) {
  const problem = connectProblem(board, from, to, port);
  if (problem) throw new Error(problem);
  // an image input takes one image: a new wire replaces the old one. Text inputs take several (joined in order).
  if (NODE_TYPES[getNode(board, to).type].inputs[port] === 'image') board.edges = board.edges.filter((e) => !(e.to === to && e.port === port));
  board.edges.push({ from, to, port });
  markStale(board, to);
}
export function disconnect(board, from, to, port) {
  const n = board.edges.length;
  board.edges = board.edges.filter((e) => !(e.from === from && e.to === to && e.port === port));
  if (board.edges.length !== n) markStale(board, to);
}
export function removeNode(board, id) {
  const hit = [...downstream(board, id)];
  board.nodes = board.nodes.filter((n) => n.id !== id);
  board.edges = board.edges.filter((e) => e.from !== id && e.to !== id);
  for (const d of hit) { const n = getNode(board, d); if (n && n.status === 'done') n.status = 'stale'; }
}
/** A block's result no longer matches what flows into it: it and everything after it need running again. */
export function markStale(board, id) {
  for (const k of [id, ...downstream(board, id)]) { const n = getNode(board, k); if (n && NODE_TYPES[n.type].runnable && n.status === 'done') n.status = 'stale'; }
}
/** Text typed into a text block, or an image put into an image block. */
export function setContent(board, id, value) {
  const n = getNode(board, id);
  if (!n) return;
  if (n.type === 'text') { n.data.text = String(value ?? ''); n.output = { text: n.data.text }; }
  else if (n.type === 'image') { n.data.src = value || ''; n.output = value ? { images: [value], pick: 0 } : null; }
  else return;
  for (const d of downstream(board, id)) markStale(board, d);
}
export function setSetting(board, id, key, value) {
  const n = getNode(board, id);
  if (!n) return;
  n.data[key] = value;
  markStale(board, id);
}
/** Choose which of a block's images is passed on. */
export function pickImage(board, id, i) {
  const n = getNode(board, id);
  if (!n?.output?.images?.[i]) return;
  n.output.pick = i;
  for (const d of downstream(board, id)) markStale(board, d);
}

/** What flows into a block right now: { port: text | image | null }. Text wires are joined top to bottom, left to right. */
export function inputsOf(board, id) {
  const n = getNode(board, id), out = {};
  for (const [port, kind] of Object.entries(NODE_TYPES[n.type].inputs)) {
    const src = board.edges.filter((e) => e.to === id && e.port === port).map((e) => getNode(board, e.from)).filter(Boolean).sort((a, b) => a.y - b.y || a.x - b.x);
    if (kind === 'text') { const parts = src.map((s) => (s.output?.text || '').trim()).filter(Boolean); out[port] = parts.length ? parts.join('\n\n') : null; }
    else { const s = src[0]; out[port] = s?.output?.images?.[s.output.pick ?? 0] || null; }
  }
  return out;
}

/** Blocks in an order where every block comes after the blocks that feed it. */
export function runOrder(board, ids) {
  const want = ids ? new Set(ids) : new Set(board.nodes.map((n) => n.id)), done = new Set(), order = [];
  const visit = (id) => { if (done.has(id)) return; done.add(id); for (const e of board.edges) if (e.to === id) visit(e.from); order.push(id); };
  for (const n of board.nodes) if (want.has(n.id)) visit(n.id);
  return order.filter((id) => want.has(id) || ids == null);
}

/**
 * Run one block. executors: { view(), figures(), massing(brief), generate({prompt, reference, style}) }, each may be async.
 * A block that lacks a needed input is not run: it is marked "needs" with the reason. An executor error is kept on
 * the block (status "error"); nothing is invented in its place.
 */
export async function runNode(board, id, executors, onChange = () => {}) {
  const n = getNode(board, id);
  if (!n || !NODE_TYPES[n.type].runnable) return n;
  const inp = inputsOf(board, id);
  const fail = (status, msg) => { n.status = status; n.error = msg; onChange(n); return n; };
  if (n.type === 'massing' && !inp.brief) return fail('needs', 'Connect a Text block with the brief.');
  if (n.type === 'generate' && !inp.prompt && !inp.reference) return fail('needs', 'Connect a Text block (what to show) or an image to work from.');
  n.status = 'running'; n.error = ''; onChange(n);
  try {
    if (n.type === 'view') { const img = await executors.view(); if (!img) throw new Error('No view could be captured.'); n.output = { images: [img], pick: 0 }; }
    else if (n.type === 'figures') n.output = { text: String(await executors.figures()) };
    else if (n.type === 'plans') { const r = await executors.plans(inp.prompt || '', n.data.building); if (!r?.images?.length) throw new Error('No floor plan could be drawn.'); n.output = { images: r.images, pick: 0 }; n.data.result = r.detail || null; }
    else if (n.type === 'massing') { const r = await executors.massing(inp.brief); n.output = { text: r.text }; n.data.result = r.detail || null; }
    else if (n.type === 'generate') {
      const count = Math.max(1, Math.min(4, Math.round(n.data.count) || 1)), images = [];
      for (let i = 0; i < count; i++) { images.push(await executors.generate({ prompt: inp.prompt || '', reference: inp.reference, style: n.data.style })); n.output = { images: [...images], pick: 0 }; onChange(n); }
    }
    n.status = 'done';
    for (const d of downstream(board, id)) { const x = getNode(board, d); if (x && x.status === 'done') x.status = 'stale'; }
  } catch (e) { n.status = 'error'; n.error = e?.message || String(e); }
  onChange(n);
  return n;
}

/** Run a block and everything that feeds it that has not been run (or is out of date), in order. Stops at the first failure. */
export async function runWithUpstream(board, id, executors, onChange) {
  const up = new Set([id]);
  const walk = (k) => { for (const e of board.edges) if (e.to === k && !up.has(e.from)) { up.add(e.from); walk(e.from); } };
  walk(id);
  for (const k of runOrder(board, [...up])) {
    const n = getNode(board, k);
    if (!NODE_TYPES[n.type].runnable) continue;
    if (k !== id && n.status === 'done') continue;
    await runNode(board, k, executors, onChange);
    if (n.status !== 'done') return n;
  }
  return getNode(board, id);
}
/** Run every runnable block in order. Blocks after a failed one are left as they are. Returns the blocks that did not finish. */
export async function runAll(board, executors, onChange) {
  const failed = [];
  for (const k of runOrder(board)) {
    const n = getNode(board, k);
    if (!NODE_TYPES[n.type].runnable) continue;
    const feeders = board.edges.filter((e) => e.to === k).map((e) => getNode(board, e.from));
    if (feeders.some((f) => f && NODE_TYPES[f.type].runnable && f.status !== 'done')) { failed.push(n); continue; }
    await runNode(board, k, executors, onChange);
    if (n.status !== 'done') failed.push(n);
  }
  return failed;
}

/** Ready-made workflows. Each returns a new board. */
export const WORKFLOWS = [
  ['plan_options', 'Floor plans from a prompt', 'Describe the homes you want; measured floor plan options are drawn inside your building outline.'],
  ['brief_package', 'Brief to concept package', 'A written brief becomes a massing proposal, two renders of your design and its figures.'],
  ['view_styles', 'One view, three moods', 'The current 3D view rendered in daylight, golden hour and as a clay model.'],
  ['sketch_render', 'Sketch to render', 'Add a sketch or drawing and describe the result you want.'],
];
export function workflow(key) {
  const b = createBoard(WORKFLOWS.find((w) => w[0] === key)?.[1] || 'Board');
  if (key === 'plan_options') {
    const t = addNode(b, 'text', 40, 120, { text: 'Mostly 2-bed with some 1-bed, about 10 apartments per floor' }), p = addNode(b, 'plans', 420, 80);
    connect(b, t.id, p.id, 'prompt');
  } else if (key === 'brief_package') {
    const brief = addNode(b, 'text', 40, 60, { text: '20 floor residential tower with a 2 storey retail podium, 30,000 m2 GFA' });
    const mass = addNode(b, 'massing', 400, 60), view = addNode(b, 'view', 40, 380), look = addNode(b, 'text', 40, 700, { text: 'Contemporary residential towers, light stone and glass, shaded balconies, landscaped podium, Gulf climate' });
    const g1 = addNode(b, 'generate', 400, 380, { style: 'photoreal_daylight' }), g2 = addNode(b, 'generate', 760, 380, { style: 'golden_hour' }), fig = addNode(b, 'figures', 760, 60);
    connect(b, brief.id, mass.id, 'brief');
    for (const g of [g1, g2]) { connect(b, view.id, g.id, 'reference'); connect(b, look.id, g.id, 'prompt'); }
    void fig;
  } else if (key === 'view_styles') {
    const view = addNode(b, 'view', 40, 200), look = addNode(b, 'text', 40, 560, { text: 'Architectural visualisation of this massing, realistic materials, people and trees for scale' });
    ['photoreal_daylight', 'golden_hour', 'clay_model'].forEach((style, i) => { const g = addNode(b, 'generate', 420 + i * 340, 200, { style }); connect(b, view.id, g.id, 'reference'); connect(b, look.id, g.id, 'prompt'); });
  } else if (key === 'sketch_render') {
    const img = addNode(b, 'image', 40, 80), look = addNode(b, 'text', 40, 440, { text: 'Turn this sketch into a realistic exterior view, keep the outline and proportions' }), g = addNode(b, 'generate', 420, 160, { count: 2 });
    connect(b, img.id, g.id, 'reference'); connect(b, look.id, g.id, 'prompt');
  } else throw new Error(`Unknown workflow: ${key}`);
  return b;
}

/** Board as plain data for saving. Unfinished states are not saved as finished. */
export function serialize(board) {
  return JSON.parse(JSON.stringify({ ...board, nodes: board.nodes.map((n) => ({ ...n, status: n.status === 'running' ? 'idle' : n.status })) }));
}
/** Read a saved board; anything unknown or broken is dropped rather than guessed. */
export function deserialize(data) {
  const b = createBoard(typeof data?.name === 'string' ? data.name : 'Board');
  for (const n of Array.isArray(data?.nodes) ? data.nodes : []) {
    if (!NODE_TYPES[n?.type] || typeof n.id !== 'string' || b.nodes.some((x) => x.id === n.id)) continue;
    b.nodes.push({ id: n.id, type: n.type, x: +n.x || 0, y: +n.y || 0, data: { ...DEFAULTS[n.type], ...(n.data || {}) }, output: n.output && typeof n.output === 'object' ? n.output : null,
      status: ['done', 'stale', 'error', 'needs'].includes(n.status) ? n.status : 'idle', error: typeof n.error === 'string' ? n.error : '' });
  }
  for (const e of Array.isArray(data?.edges) ? data.edges : []) { try { if (!connectProblem(b, e.from, e.to, e.port)) b.edges.push({ from: e.from, to: e.to, port: e.port }); } catch { /* dropped */ } }
  return b;
}
