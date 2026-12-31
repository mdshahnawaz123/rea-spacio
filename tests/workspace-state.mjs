// Shareable design state: the active design in the URL, and the per-project view memory.
import assert from 'node:assert/strict';
import { readDesignParam, resolveDesign, withDesignInUrl, readView, writeView } from '../web/js/workspace-state.js';

const alts = [{ id: 'sample_a', name: 'A' }, { id: 'sample_b', name: 'B' }, { id: 'sample-c_1', name: 'C' }];
const rules = { panels: ['design', 'brief'], tabs: ['building', 'site'] };

// 1. Design id from the query string
assert.equal(readDesignParam('?p=abc&a=sample_b'), 'sample_b');
assert.equal(readDesignParam('?a=%20sample_b%20'), 'sample_b');
assert.equal(readDesignParam('?p=abc'), null);
assert.equal(readDesignParam(''), null);
assert.equal(readDesignParam(null), null);
assert.equal(readDesignParam('?a='), null);
assert.equal(readDesignParam('?a=<script>'), null, 'malformed ids are ignored');
assert.equal(readDesignParam(`?a=${'x'.repeat(65)}`), null, 'over-long ids are ignored');

// 2. Resolution: deep link, then saved active design, then the first design
assert.equal(resolveDesign(alts, 'sample_a', 'sample_b'), 'sample_b', 'a valid deep link wins');
assert.equal(resolveDesign(alts, 'sample_a', 'missing'), 'sample_a', 'an unknown deep link falls back to the active design');
assert.equal(resolveDesign(alts, 'gone', 'gone'), 'sample_a', 'an unknown active design falls back to the first');
assert.equal(resolveDesign(alts, 'sample-c_1', null), 'sample-c_1');
assert.equal(resolveDesign([], 'sample_a', 'sample_a'), null, 'no designs means no id');
assert.equal(resolveDesign(null, null, null), null);
assert.equal(resolveDesign([null, { name: 'no id' }, { id: 'ok' }], null, null), 'ok', 'entries without an id are skipped');
assert.equal(resolveDesign(alts, 'sample_a', 'bad id'), 'sample_a', 'malformed requested ids are ignored');

// 3. Address bar round-trip: project and design are set, everything else is kept
const base = 'http://127.0.0.1:8777/app.html?p=abcdef123456&start=1&a=sample_a#pane';
const next = withDesignInUrl(base, 'abcdef123456', 'sample_b');
assert.equal(next, 'http://127.0.0.1:8777/app.html?p=abcdef123456&start=1&a=sample_b#pane');
assert.equal(readDesignParam(new URL(next).search), 'sample_b');
assert.equal(withDesignInUrl('http://x/app.html?p=abcdef123456', 'abcdef123456', 'sample_b'), 'http://x/app.html?p=abcdef123456&a=sample_b');
assert.equal(withDesignInUrl('http://x/app.html?p=abcdef123456&a=sample_b', 'abcdef123456', null), 'http://x/app.html?p=abcdef123456', 'no active design removes a=');
assert.equal(withDesignInUrl('http://x/app.html?p=abcdef123456&a=sample_b', 'abcdef123456', 'bad id'), 'http://x/app.html?p=abcdef123456');
assert.equal(withDesignInUrl('http://x/app.html?p=old&a=sample_a', 'abcdef123456', 'sample_a'), 'http://x/app.html?p=abcdef123456&a=sample_a');
assert.equal(withDesignInUrl('not a url', 'abcdef123456', 'sample_a'), 'not a url', 'bad input is returned unchanged');
assert.equal(withDesignInUrl('http://x/app.html?p=abcdef123456', 'abcdef123456', 'l f 0'), 'http://x/app.html?p=abcdef123456');

// 4. View memory: per project, allowlisted, tolerant of junk
const mem = new Map();
const storage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
};
assert.deepEqual(readView(storage, 'proj1', rules), { plan: false, panel: null, statTab: null }, 'nothing remembered yet');
writeView(storage, 'proj1', { plan: true, panel: 'analyse', statTab: 'site', extra: 'ignored' }, rules);
assert.deepEqual(readView(storage, 'proj1', rules), { plan: true, panel: null, statTab: 'site' }, 'unknown panel is dropped');
writeView(storage, 'proj1', { plan: true, panel: 'brief', statTab: 'site', project: 'never stored' }, rules);
assert.deepEqual(readView(storage, 'proj1', rules), { plan: true, panel: 'brief', statTab: 'site' });
const stored = JSON.parse(mem.get([...mem.keys()][0]));
assert.deepEqual(Object.keys(stored).sort(), ['panel', 'plan', 'statTab', 'v'], 'only view fields are written');
assert.equal(JSON.stringify(stored).includes('never stored'), false);
assert.deepEqual(readView(storage, 'proj2', rules), { plan: false, panel: null, statTab: null }, 'projects do not share view state');
assert.deepEqual(readView(storage, 'proj1', { panels: [], tabs: [] }), { plan: true, panel: null, statTab: null }, 'allowlist is enforced on read');
writeView(storage, 'proj1', { plan: 'yes', panel: 42, statTab: null }, rules);
assert.deepEqual(readView(storage, 'proj1', rules), { plan: false, panel: null, statTab: null }, 'only true and strings count');

mem.set('rea.workspace.v1.proj1', '{bad json');
assert.deepEqual(readView(storage, 'proj1', rules), { plan: false, panel: null, statTab: null }, 'corrupt json is ignored');
mem.set('rea.workspace.v1.proj1', JSON.stringify({ v: 99, plan: true, panel: 'brief', statTab: 'site' }));
assert.deepEqual(readView(storage, 'proj1', rules), { plan: false, panel: null, statTab: null }, 'stale versions are ignored');

// 5. Storage failures never break the workspace
const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
assert.deepEqual(readView(broken, 'proj1', rules), { plan: false, panel: null, statTab: null });
writeView(broken, 'proj1', { plan: true, panel: 'brief' }, rules);
writeView(null, 'proj1', { plan: true }, rules);
assert.deepEqual(readView(storage, '../etc', rules), { plan: false, panel: null, statTab: null }, 'odd project ids are not used as keys');
writeView(storage, '../etc', { plan: true }, rules);
assert.equal(mem.has('rea.workspace.v1.../etc'), false);

console.log('workspace-state: URL design links and per-project view memory pass.');
