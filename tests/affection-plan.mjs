// T-050: Affection Plan / Zoning PDF & Text Extractor unit tests.
import assert from 'node:assert/strict';
import { extractPdfPlainText, parseAffectionPlanText, applyAffectionPlanToBrief } from '../web/js/affection-plan.js';

// 1. Dubai Municipality style Affection Plan text (English + G+P+N + sq.ft conversion)
const sampleText = `
Dubai Municipality - Affection Plan
Plot No: 345-6789
Land Use: Mixed Use Residential / Retail
Plot Area: 10,000 m²
Permitted Height: 2B+G+3P+18
Max Building Height: 78 m
Max FAR: 5.5
Allowed GFA: 550,000 sq.ft
Max Site Coverage: 55%
Front Setback: 6 m
Side Setback: 4 m
Rear Setback: 5 m
`;

const res = parseAffectionPlanText(sampleText);
const byKey = Object.fromEntries(res.extracted.map((x) => [x.key, x]));
assert.equal(res.metadata.plotNumber, '345-6789');
assert.equal(res.metadata.heightCode, '2B+G+3P+18');
assert.equal(byKey.max_floors.value, 22); // 1(G) + 3(P) + 18 = 22
assert.equal(byKey.podium_floors.value, 3);
assert.equal(byKey.max_height.value, 78);
assert.equal(byKey.max_far.value, 5.5);
assert.equal(byKey.max_coverage.value, 55);
assert.ok(Math.abs(byKey.target_gfa.value - 550000 * 0.09290304) < 1, 'sq.ft GFA must convert accurately to m²');
assert.equal(byKey.setback_front.value, 6);
assert.equal(byKey.setback_side.value, 4);
assert.equal(byKey.setback_rear.value, 5);
assert.equal(res.missing.length, 0);

// 2. Partial document: missing fields are explicitly reported, never invented
const partial = parseAffectionPlanText('Plot No: JVC-102\nHeight: G+4\nMax FAR: 2.4');
assert.equal(partial.extracted.length, 2);
assert.ok(partial.missing.includes('Max height'));
assert.ok(partial.missing.includes('Front (road) setback'));

// 3. Minimal selectable-text PDF extraction (BT ... ET text stream)
const minimalPdf = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj <<>> stream\nBT\n(Plot No: DXB-99) Tj\n(Height: G+12) Tj\n(Max FAR: 4.2) Tj\n(Front Setback: 5 m) Tj\nET\nendstream endobj\n%%EOF'
);
const pdfTxt = extractPdfPlainText(minimalPdf);
const pdfParsed = parseAffectionPlanText(pdfTxt);
const pdfByKey = Object.fromEntries(pdfParsed.extracted.map((x) => [x.key, x]));
assert.equal(pdfParsed.metadata.plotNumber, 'DXB-99');
assert.equal(pdfByKey.max_floors.value, 13);
assert.equal(pdfByKey.max_far.value, 4.2);
assert.equal(pdfByKey.setback_front.value, 5);

// 4. Selective apply to brief (only checked keys overwrite brief)
const baseBrief = { max_far: 3, max_floors: 10, max_height: 50, setback_front: 6 };
const applied = applyAffectionPlanToBrief(baseBrief, res.extracted, ['max_far', 'max_floors']);
assert.equal(applied.appliedCount, 2);
assert.equal(applied.brief.max_far, 5.5);
assert.equal(applied.brief.max_floors, 22);
assert.equal(applied.brief.max_height, 50, 'unchecked field must remain untouched');

// Lengths in feet become metres, with or without a full stop after them; plain numbers stay metres
const ft = Object.fromEntries(parseAffectionPlanText('Front setback: 10 ft. Side setback: 3 m. Rear setback: 2.5\nMax building height: 100 feet').extracted.map((x) => [x.key, x.value]));
assert.deepEqual([ft.setback_front, ft.setback_side, ft.setback_rear, ft.max_height], [3.05, 3, 2.5, 30.48]);
const { itemsToLines } = await import('../web/js/pdf-text.js');
const at = (str, x, y, width = 40) => ({ str, width, transform: [10, 0, 0, 10, x, y] });
assert.deepEqual(itemsToLines([at('18,000 m2', 300, 700.4), at('Max GFA:', 50, 700), at('FAR 3', 50, 680), at(' ', 0, 1)]), ['Max GFA: 18,000 m2', 'FAR 3']);

console.log('affection-plan tests: PASS');
