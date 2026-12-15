// T-029: Locale key parity (en.json, ar.json, ar.review.json), Intl formatting,
// 7-step guide metadata, and English machine keys preserved in exports when locale is Arabic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const en = JSON.parse(fs.readFileSync(new URL('../web/locales/en.json', import.meta.url), 'utf8'));
const ar = JSON.parse(fs.readFileSync(new URL('../web/locales/ar.json', import.meta.url), 'utf8'));
const review = JSON.parse(fs.readFileSync(new URL('../web/locales/ar.review.json', import.meta.url), 'utf8'));

const {
  registerDictionaries, setLocale, getLocale, isRTL, t, formatNumber, formatDate, formatCurrency,
} = await import('../web/js/i18n.js');
const { GUIDE_STEPS } = await import('../web/js/onboarding-guide.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { toDXF3D, toIFC } = await import('../web/js/exports.js');
const { projectDataSheet, dataSheetCSV } = await import('../web/js/submission.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Strict locale key parity across en.json, ar.json, and ar.review.json
const enKeys = Object.keys(en).sort();
const arKeys = Object.keys(ar).sort();
const revKeys = Object.keys(review.strings || {}).sort();
ok(enKeys.length >= 70, `en.json has ${enKeys.length} keys`);
assert.deepEqual(enKeys, arKeys, 'en.json and ar.json have identical keys'); checks += 1;
assert.deepEqual(enKeys, revKeys, 'ar.review.json has identical keys to en.json'); checks += 1;
ok(review._meta?.total_strings === enKeys.length, 'ar.review.json _meta.total_strings matches key count');

for (const k of enKeys) {
  ok(typeof en[k] === 'string' && en[k].trim().length > 0, `en[${k}] non-empty`);
  ok(typeof ar[k] === 'string' && ar[k].trim().length > 0, `ar[${k}] non-empty`);
  ok(review.strings[k].en === en[k] && review.strings[k].ar === ar[k], `review[${k}] matches en/ar`);
  ok(review.strings[k].reviewed === false, `review[${k}] starts with reviewed=false`);
}

// 2. Translation, interpolation, RTL detection, and Intl number/date/currency formatting
registerDictionaries(en, ar);
await setLocale('en', { persist: false });
ok(getLocale() === 'en' && !isRTL(), 'English locale is LTR');
ok(t('guide.stepOf', { step: 2, total: 7 }) === 'Step 2 of 7', 'English interpolation works');

await setLocale('ar', { persist: false });
ok(getLocale() === 'ar' && isRTL(), 'Arabic locale is RTL');
ok(t('guide.stepOf', { step: 2, total: 7 }) === 'الخطوة 2 من 7', 'Arabic interpolation works');
ok(t('top.sampleBadge') === 'مشروع تجريبي، أرقام تجريبية', 'Arabic sample notice translates cleanly');
ok(formatNumber(12345.6, { maximumFractionDigits: 1 }).includes('12'), 'Intl number format works in Arabic');
ok(formatDate('2026-12-10').length > 4, 'Intl date format works in Arabic');
ok(formatCurrency(500000).length > 4, 'Intl currency format works in Arabic');

// 3. First-run guide has 7 steps and every step key exists in both locales
ok(GUIDE_STEPS.length === 7, 'first-run guide has 7 steps (6-8 range)');
for (const st of GUIDE_STEPS) {
  ok(en[st.titleKey] && ar[st.titleKey], `guide step ${st.id} title present in en & ar`);
  ok(en[st.bodyKey] && ar[st.bodyKey], `guide step ${st.id} body present in en & ar`);
}

// 4. Exports keep English machine keys even while Arabic locale is active!
const proj = newProject('T029 Export Parity');
proj.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
const b = createBuilding([[15, 15], [55, 15], [55, 35], [15, 35]], { name: 'Block A', use: 'residential', floors: 3, ftf: 3.2 });
const D = computeDesign(proj, { id: 'o1', name: 'Opt 1', masses: [b] });
const dxf = toDXF3D(proj, D);
const ifc = toIFC(proj, D, 'Opt 1');
const csv = dataSheetCSV(projectDataSheet(proj, D, 'Opt 1'));
ok(dxf.includes('SECTION') && dxf.includes('ENTITIES'), 'DXF keeps English machine keys in Arabic mode');
ok(ifc.includes('ISO-10303-21') && ifc.includes('IFCBUILDING'), 'IFC keeps English schema entities in Arabic mode');
ok(csv.includes('GFA') || csv.includes('Gross floor area'), 'CSV data sheet keeps English machine keys in Arabic mode');

console.log(`t029-i18n-onboarding: ${checks} checks passed`);
