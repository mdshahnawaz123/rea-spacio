// Which buttons take a credit, and that all of them go the fair way: nothing is taken before the work is done.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EXPORTS } from '../web/js/export-screen.js';
import { PAID, costText } from '../web/js/credits.js';
import { priceOf } from '../web/js/util.js';
import { accountWords, actionName, planLines } from '../web/js/account-menu.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), js = fs.readdirSync(new URL('../web/js/', import.meta.url)).filter((f) => f.endsWith('.js'));
const list = JSON.parse(read('docs/paid-actions.json')).actions, known = (a) => list.includes(a) || a.startsWith('analysis ') && list.includes('analysis *');
const src = Object.fromEntries(js.map((f) => [f, read(`web/js/${f}`)])), all = Object.values(src).join('\n');

const said = new Set([...all.matchAll(/\bpaid\('([^']+)'/g)].map((m) => m[1]));
for (const [, , , rows] of EXPORTS) for (const [k, , , cost] of rows) if (cost) said.add(`export ${{ 'send-revit': 'revit', 'client-board-html': 'client_board_html' }[k] || k}`);
said.add('export report_link'); assert.match(read('server.py'), /"action": "export report_link"/);
for (const a of said) assert.ok(known(a), `${a} has no line in docs/paid-actions.json`);
for (const a of list) assert.ok(a === 'analysis *' || said.has(a), `${a} is in the list but no button uses it`);

// the credit is taken in one place only; Revit is the one exception (it has the design before the credit is counted) and asks only after its answer
const callers = js.filter((f) => /\buseCredit\(/.test(src[f].replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').replace('export async function useCredit(', '')));
assert.deepEqual(callers, ['send-to-revit.js']);
assert.deepEqual(js.filter((f) => src[f].includes("'/api/credits/use'")), ['util.js']);
for (const m of src['send-to-revit.js'].matchAll(/await useCredit\(/g)) assert.match(src['send-to-revit.js'].slice(0, m.index), /(requestRevitPair|sendHandoffToRevit)\([^;]*;[\s\S]{0,700}$/);

// every tag names an action of the list
const button = { dataset: { x: 'ifc', run: 'sun', rerun: 'sun' } };
for (const [sel, action] of PAID) assert.ok(known(typeof action === 'function' ? action(button) : action), sel);

// no price, limit or currency of ours stands in the browser
for (const f of ['account-menu.js', 'credits.js', 'util.js', 'share-panel.js', 'render-panel.js']) assert.doesNotMatch(src[f].replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''), /\b(USD|EUR|500 (free )?credits|\d+ USD)\b|\((5|15) credits\)/, f);

const info = { hosted: true, status: { credits: 7, subscription: { active: false } }, plans: { default_credits: 1, plans: [{ id: 'monthly', price: '17', currency: 'EUR', per: 'month' }, { id: 'yearly', price: '171', currency: 'EUR', per: 'year' }],
  actions: [{ app: 'twin', action: 'export ifc', credits: 9, en: 'x', ar: 'x' }, { app: 'spacio', action: 'export ifc', credits: 3, en: 'IFC model', ar: 'نموذج' }, { app: 'spacio', action: 'analysis *', credits: 2, en: 'Study', ar: 'دراسة' }] } };
assert.deepEqual([priceOf(info, 'export ifc'), priceOf(info, 'analysis wind'), priceOf(info, 'export obj'), priceOf(null, 'export obj')], [3, 2, 1, 1]);
assert.equal(costText({ left: 7, price: 3 }), '3 credits, 7 left'); assert.equal(costText({ left: 7, price: 1 }), '1 credit, 7 left'); assert.equal(costText({ left: 7, price: 0 }), ''); assert.equal(costText(null), '');
assert.deepEqual(planLines(info.plans), ['17 EUR a month', '171 EUR a year']); assert.deepEqual(planLines(null), []);
assert.equal(accountWords(info), '7 credits'); assert.equal(accountWords({ status: { credits: 1 } }), '1 credit'); assert.equal(accountWords({ status: null }), 'Account'); assert.equal(accountWords({ status: { subscription: { active: true } } }), 'Pro');
assert.equal(actionName(info, 'analysis wind'), 'Study'); assert.equal(actionName(info, 'export obj'), '');
console.log('paid actions: the list, the fair order, the tags and the prices agree');
