// Arabic locale: every en key exists in ar with the same placeholders, the English written beside each tr()/say()
// call is the en.json text, and English output does not change when the dictionaries are loaded or missing.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../web/${p}`, import.meta.url), 'utf8');
const en = JSON.parse(read('locales/en.json')), ar = JSON.parse(read('locales/ar.json'));
const { registerDictionaries, setLocale, tr, tx } = await import('../web/js/i18n.js');
const { verdictText } = await import('../web/js/appraisal.js');

const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort(), 'en and ar have the same keys');
for (const k of Object.keys(en)) {
  assert.ok(ar[k]?.trim(), `ar[${k}] is filled in`);
  assert.equal(holes(ar[k]), holes(en[k]), `placeholders of ${k}`);
}

let calls = 0;
for (const f of fs.readdirSync(new URL('../web/js/', import.meta.url)).filter((n) => n.endsWith('.js'))) {
  for (const m of read(`js/${f}`).matchAll(/\b(?:tr|say)\(\s*'([\w.]+)',\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")/g)) {
    assert.equal(en[m[1]], (m[2] ?? m[3]).replace(/\\(['"\\])/g, '$1'), `${f}: ${m[1]}`);
    calls += 1;
  }
}
assert.ok(calls > 150, `${calls} calls checked`);

const r = { status: 'ready', verdict: 'max_price', a: { target_margin_pct: 20 }, residualLand: 13600000 };
const english = 'For 20% profit, pay no more than AED 13.6 million for the land with Option A.';
assert.equal(verdictText(r, 'Option A'), english);
registerDictionaries(en, ar);
assert.equal(verdictText(r, 'Option A', tr), english, 'English is the same through the translator');
assert.equal(tx('checks.rule', 'Block A headroom envelope'), 'Block A headroom envelope');

await setLocale('ar', { persist: false });
assert.match(verdictText(r, 'Option A', tr), /13\.6 مليون درهم/);
assert.equal(verdictText(r, 'Option A'), english, 'the report sentence stays English in Arabic mode');
assert.match(verdictText({ status: 'needs_rates', missing: ['sale rates', 'construction cost'] }, 'x', tr), /أسعار البيع وتكلفة الإنشاء/);
assert.equal(tx('checks.rule', 'Floor area ratio'), 'معامل البناء');
assert.equal(tx('checks.rule', 'Block A headroom envelope'), 'Block A: نطاق الارتفاع الصافي');
assert.equal(tx('checks.rule', 'Surface entry connection'), 'المواقف السطحية: اتصال المدخل');
assert.equal(tx('checks.rule', 'Something new'), 'Something new', 'unknown labels stay as written');

console.log(`arabic-locale: ${Object.keys(en).length} keys, ${calls} calls checked`);
