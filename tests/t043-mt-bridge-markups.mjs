// Feature 4: Surface Masterplan Twin review markups inside REA Spacio bridge panel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { formatBridgeMarkupsHTML } = await import('../web/js/mt-bridge.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Empty state
const emptyHtml = formatBridgeMarkupsHTML([]);
ok(emptyHtml.includes('No review markups found'), 'empty list shows clean empty message');

// 2. Renders 3D & 2D sheet markups with XSS escaping, option badge, shape count, and snapshot thumbnail
const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const html = formatBridgeMarkupsHTML([
  {
    id: 11,
    project_name: 'Tower <One>',
    title: 'Setback <script>alert(1)</script> cloud',
    status: 'open',
    creation_author: 'reviewer1',
    creation_date: '2026-12-11T09:00:00',
    concept_option_name: 'v2 Option B',
    snapshot_png_base64: samplePng,
    markup_shape_count: 3,
    is_sheet_markup: false,
  },
  {
    id: 12,
    project_name: 'Tower One',
    title: 'A101 Stair Core Sheet',
    status: 'open',
    creation_author: 'admin',
    creation_date: '2026-12-11T10:00:00',
    concept_option_name: '',
    snapshot_png_base64: null,
    markup_shape_count: 2,
    is_sheet_markup: true,
  },
]);

ok(!html.includes('<script>'), 'title is HTML-escaped against XSS');
ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'escaped text preserved');
ok(html.includes('v2 Option B'), 'linked design option badge rendered');
ok(html.includes('3D (3)'), '3D markup shape count badge rendered');
ok(html.includes('2D Sheet'), '2D sheet markup badge rendered');
ok(html.includes(samplePng), 'snapshot thumbnail rendered for valid data:image/ URL');
ok(html.includes('data-mt-markup="0"') && html.includes('data-mt-markup="1"'), 'cards carry clickable indices');

// 3. Rejects non-data:image snapshot strings (e.g. javascript:)
const badSnap = formatBridgeMarkupsHTML([{ id: 13, title: 'Bad', snapshot_png_base64: 'javascript:alert(1)' }]);
ok(!badSnap.includes('javascript:'), 'non-image snapshot URL is stripped');

console.log(`t043-mt-bridge-markups: ${checks} checks passed`);
