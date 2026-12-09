// Atelier node canvas: the model and the run engine (web/js/atelier-graph.js). Executors are stand-ins here.
import assert from 'node:assert/strict';
const G = await import('../web/js/atelier-graph.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const throws = (fn, re) => { assert.throws(fn, re); checks++; };

const calls = [];
const exec = {
  view: async () => 'data:image/png;base64,VIEW',
  figures: async () => 'GFA 30,000 m²',
  massing: async (brief) => ({ text: `MASSING(${brief})`, detail: { ok: true } }),
  generate: async (a) => { calls.push(a); return `IMG${calls.length}`; },
  plans: async (prompt, building) => (building === 'none' ? { images: [] } : { images: ['PLAN-A', 'PLAN-B'], detail: { prompt, building, options: [{ title: 'A' }, { title: 'B' }] } }),
};

// 1. wiring rules
{
  const b = G.createBoard();
  const t = G.addNode(b, 'text', 0, 0, { text: 'a tower' }), img = G.addNode(b, 'image', 0, 100), g = G.addNode(b, 'generate', 300, 0), m = G.addNode(b, 'massing', 300, 200);
  throws(() => G.addNode(b, 'video'), /Unknown block type/);
  eq(G.connectProblem(b, t.id, g.id, 'prompt'), null, 'text into a prompt');
  ok(G.connectProblem(b, t.id, g.id, 'reference').includes('takes an image'), 'text cannot go into an image input, and the reason is said');
  ok(G.connectProblem(b, img.id, m.id, 'brief').includes('takes text'), 'an image cannot be a brief');
  ok(G.connectProblem(b, t.id, t.id, 'prompt').includes('itself'), 'no self wire');
  ok(G.connectProblem(b, t.id, g.id, 'nope').includes('no “nope” input'), 'unknown input');
  G.connect(b, t.id, g.id, 'prompt');
  throws(() => G.connect(b, t.id, g.id, 'prompt'), /already connected/);
  // generate gives an image; a second generate can take it as its reference; the reverse wire would loop
  const g2 = G.addNode(b, 'generate', 600, 0);
  G.connect(b, g.id, g2.id, 'reference');
  ok(G.connectProblem(b, g2.id, g.id, 'reference').includes('loop'), 'loops are refused');
  // an image input holds one wire: a new one replaces it; text inputs hold several
  G.connect(b, img.id, g2.id, 'reference');
  eq(b.edges.filter((e) => e.to === g2.id && e.port === 'reference').map((e) => e.from), [img.id], 'the new image wire replaced the old');
  const t2 = G.addNode(b, 'text', 0, -50, { text: 'at dusk' });
  G.connect(b, t2.id, g.id, 'prompt');
  eq(G.inputsOf(b, g.id).prompt, 'at dusk\n\na tower', 'texts are joined top to bottom');
  eq([...G.downstream(b, t.id)], [g.id], 'downstream');
}

// 2. running: inputs flow, results pass on, a missing input is reported and nothing is called
{
  calls.length = 0;
  const b = G.createBoard();
  const brief = G.addNode(b, 'text', 0, 0, { text: '20 floors' }), mass = G.addNode(b, 'massing', 300, 0), view = G.addNode(b, 'view', 0, 300), g = G.addNode(b, 'generate', 300, 300, { count: 3, style: 'golden_hour' });
  await G.runNode(b, mass.id, exec);
  eq([mass.status, mass.error], ['needs', 'Connect a Text block with the brief.'], 'no brief: not run, reason given');
  await G.runNode(b, g.id, exec);
  eq([g.status, calls.length, g.output], ['needs', 0, null], 'no prompt and no image: the AI is not called and no image is invented');
  G.connect(b, brief.id, mass.id, 'brief'); G.connect(b, view.id, g.id, 'reference');
  await G.runNode(b, mass.id, exec);
  eq([mass.status, mass.output.text], ['done', 'MASSING(20 floors)'], 'massing ran on the brief');
  // run with upstream: the view is captured first, then three variations
  const seen = [];
  await G.runWithUpstream(b, g.id, exec, (n) => seen.push(`${n.type}:${n.status}`));
  eq([view.status, g.status, g.output.images.length], ['done', 'done', 3], 'view then generate, 3 variations');
  eq(calls.map((c) => [c.reference, c.style, c.prompt]), Array(3).fill(['data:image/png;base64,VIEW', 'golden_hour', '']), 'each call got the view as reference and the chosen style');
  ok(seen.indexOf('view:done') < seen.indexOf('generate:running'), 'order: feeders first');
  // picking a variation changes what flows on
  const g2 = G.addNode(b, 'generate', 600, 300);
  G.connect(b, g.id, g2.id, 'reference');
  eq(G.inputsOf(b, g2.id).reference, 'IMG1', 'first image flows on by default');
  G.pickImage(b, g.id, 2);
  eq(G.inputsOf(b, g2.id).reference, 'IMG3', 'the picked image flows on');
  // count is clamped to 1–4
  g.data.count = 99; calls.length = 0; await G.runNode(b, g.id, exec); eq(calls.length, 4, 'at most 4 variations');
}

// 3. out of date: editing upstream marks finished blocks stale; they are never shown as current
{
  const b = G.createBoard();
  const t = G.addNode(b, 'text', 0, 0, { text: 'stone' }), g = G.addNode(b, 'generate', 300, 0), g2 = G.addNode(b, 'generate', 600, 0);
  G.connect(b, t.id, g.id, 'prompt'); G.connect(b, g.id, g2.id, 'reference');
  await G.runAll(b, exec);
  eq([g.status, g2.status], ['done', 'done'], 'both ran');
  G.setContent(b, t.id, 'glass');
  eq([g.status, g2.status, G.inputsOf(b, g.id).prompt], ['stale', 'stale', 'glass'], 'editing the text makes both out of date');
  await G.runNode(b, g.id, exec);
  eq([g.status, g2.status], ['done', 'stale'], 're-running one leaves the next out of date until it is run');
  G.setSetting(b, g2.id, 'style', 'clay_model'); await G.runNode(b, g2.id, exec);
  G.setSetting(b, g2.id, 'style', 'golden_hour');
  eq(g2.status, 'stale', 'changing a setting makes the block out of date');
  G.removeNode(b, g.id);
  eq([b.nodes.length, b.edges.length], [2, 0], 'removing a block removes its wires');
}

// 4. failures: the error stays on the block; blocks after it are not run; nothing is faked
{
  const b = G.createBoard();
  const t = G.addNode(b, 'text', 0, 0, { text: 'x' }), g = G.addNode(b, 'generate', 300, 0), g2 = G.addNode(b, 'generate', 600, 0), f = G.addNode(b, 'figures', 0, 300);
  G.connect(b, t.id, g.id, 'prompt'); G.connect(b, g.id, g2.id, 'reference');
  let n = 0;
  const bad = { ...exec, generate: async () => { n++; throw new Error('The local image engine is not running.'); } };
  const failed = await G.runAll(b, bad);
  eq([g.status, g.error, g.output], ['error', 'The local image engine is not running.', null], 'error kept, no output');
  eq([g2.status, n], ['idle', 1], 'the block after it was not run');
  eq(f.status, 'done', 'an unrelated block still ran');
  eq(failed.map((x) => x.id).sort(), [g.id, g2.id].sort(), 'both reported as not finished');
  const r = await G.runWithUpstream(b, g2.id, bad);
  eq(r.id, g.id, 'run-with-upstream stops at the failing feeder');
}

// 4b. floor plan block: works with or without a prompt, passes the picked plan on, never returns an empty result as done
{
  const b = G.createBoard();
  const p = G.addNode(b, 'plans', 300, 0), t = G.addNode(b, 'text', 0, 0, { text: 'mostly 2-bed' }), g = G.addNode(b, 'generate', 700, 0);
  await G.runNode(b, p.id, exec);
  eq([p.status, p.output.images, p.data.result.prompt], ['done', ['PLAN-A', 'PLAN-B'], ''], 'runs without a prompt');
  G.connect(b, t.id, p.id, 'prompt'); G.connect(b, p.id, g.id, 'reference');
  eq(p.status, 'stale', 'wiring a prompt in makes the plans out of date');
  await G.runNode(b, p.id, exec);
  eq(p.data.result.prompt, 'mostly 2-bed', 'the prompt reaches the plan block');
  G.pickImage(b, p.id, 1);
  eq(G.inputsOf(b, g.id).reference, 'PLAN-B', 'the picked plan flows on as an image');
  G.setSetting(b, p.id, 'building', 'none');
  await G.runNode(b, p.id, exec);
  eq([p.status, p.error], ['error', 'No floor plan could be drawn.'], 'no plan back: failed, not done');
}

// 5. workflows and saving
{
  for (const [key, title] of G.WORKFLOWS) {
    const b = G.workflow(key);
    ok(b.nodes.length >= 2 && b.edges.length >= 1 && b.name === title, `${key}: a board with blocks and wires`);
    ok(b.edges.every((e) => G.NODE_TYPES[G.getNode(b, e.from).type].output === G.NODE_TYPES[G.getNode(b, e.to).type].inputs[e.port]), `${key}: every wire is type-correct`);
    eq(G.runOrder(b).length, b.nodes.length, `${key}: run order covers every block`);
  }
  throws(() => G.workflow('nope'), /Unknown workflow/);
  const b = G.workflow('view_styles');
  await G.runAll(b, exec);
  b.nodes[0].status = 'running';
  const saved = G.serialize(b), back = G.deserialize(JSON.parse(JSON.stringify(saved)));
  eq(back.nodes.length, b.nodes.length, 'all blocks back'); eq(back.edges, b.edges, 'all wires back');
  eq(back.nodes[0].status, 'idle', 'a block saved mid-run is not shown as finished');
  eq(back.nodes.filter((x) => x.type === 'generate').map((x) => x.output.images.length), [1, 1, 1], 'results kept');
  // broken saved data is dropped, not guessed
  const dirty = G.deserialize({ name: 5, nodes: [{ id: 'a', type: 'text', data: { text: 'hi' } }, { id: 'a', type: 'text' }, { id: 'b', type: 'hologram' }, null, { id: 'c', type: 'generate' }],
    edges: [{ from: 'a', to: 'c', port: 'prompt' }, { from: 'a', to: 'c', port: 'reference' }, { from: 'zz', to: 'c', port: 'prompt' }, { from: 'c', to: 'c', port: 'reference' }] });
  eq([dirty.name, dirty.nodes.map((x) => x.id), dirty.edges.length], ['Board', ['a', 'c'], 1], 'only valid blocks and wires survive');
  eq(G.deserialize(null).nodes, [], 'nothing in, empty board out');
}
console.log(`atelier-graph: ${checks} checks passed`);
