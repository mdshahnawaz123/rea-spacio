// Excel: the user's own payment plan, launches, timing and partners as live sheets behind the Feasibility sheet.
// "Plan and timing" holds the inputs, "Monthly shares" works out what share of each line moves in each month, and
// "Parties" splits the result. The formulas follow cash-schedule.js; at the exported inputs they give the same figures.
import { PLAN_WHEN, CURVES, PARTNER_MODES, TIMED_LINES, partyRules } from './cash-schedule.js';

const IN = 'Plan and timing', OUT = 'Monthly shares', SPARE = 2;
const label = (list, key) => list.find((q) => q[0] === key)[1];
const FOLLOWS = 'As buyers pay';

/** Where Excel starts looking for a monthly rate: the one worked out here, so that it settles on the same one. */
export const guess = (yearly) => (Number.isFinite(yearly) && yearly > -99 && yearly < 1e6 ? Number(((1 + yearly / 100) ** (1 / 12) - 1).toFixed(6)) : 0.02);

/** A small sheet writer: strings and numbers are values, { f } is a formula. */
function sheet() {
  const ws = {};
  const put = (addr, v, z) => {
    if (v === null || v === undefined || v === '') return;
    ws[addr] = typeof v === 'object' ? { t: v.t || 'n', f: v.f } : { t: typeof v === 'number' ? 'n' : 's', v };
    if (z) ws[addr].z = z;
  };
  return { ws, put };
}

export function addSchedule(X, { deal, a, renting, ref, months }) {
  const { ws, put } = sheet(), inputs = [], pre = ref('pre'), last = ref('last');
  let row = 0;
  const line = (cells, blue = '') => { row++; cells.forEach((v, i) => put('ABCDEF'[i] + row, v)); for (const c of blue) if (ws[c + row]) inputs.push(c + row); return row; };
  const at = (c, r) => `'${IN}'!$${c}$${r}`, range = (c, [p, q]) => `'${IN}'!$${c}$${p}:$${c}$${q}`;
  const spare = (rows, blank) => [...rows, ...Array(SPARE).fill(blank)];
  const total = (name, t) => line([name, { f: `SUM(B${t[0]}:B${t[1]})` }, 'must be 100']);

  line(['Item', 'Share (%)', 'When or start', 'Number or months', 'Due in month or price change (%)', 'Worked out']);
  line(['Blue cells are yours to change. Months count from land purchase (month 0).']);

  // ---- payment plan
  line([]); line(['Buyers pay', 'Share of price (%)', 'When', 'Number', 'Due in month']);
  const plan = deal.plan ? spare(deal.plan, { share: 0, when: 'booking', at: 0 })
    : renting ? [{ share: 100, when: 'handover', at: 0 }] : [{ share: { f: ref('during') }, when: 'spread', at: 0 }, { share: { f: `100-${ref('during')}` }, when: 'handover', at: 0 }];
  const curveRow = {}, planRows = [row + 1, row + plan.length], buildRow = planRows[1] + 4;      // the total, a gap and a heading stand between
  const kind = (k) => label(PLAN_WHEN, k), build = at('B', buildRow);
  plan.forEach((q, i) => {
    const r = row + 1, n = `(${last}-${pre})`, D = `D${r}/100`;
    const built = `${pre}+MAX(1,ROUNDUP(IF(${build}="${label(CURVES, 'even')}",${n}*${D},${n}*ACOS(1-2*${D})/PI())-0.000000001,0))`;
    line([renting ? 'Value at completion' : `Payment ${i + 1}`, q.share, kind(q.when), q.at, { f: `IF(C${r}="${kind('handover')}",${last},IF(C${r}="${kind('after')}",${last}+D${r},IF(C${r}="${kind('built')}",${built},D${r})))` }], deal.plan ? 'BCD' : '');
  });
  total('Total', planRows);
  // ---- timing: a fixed place, because the plan above looks at the construction curve
  line([]); line(['Costs', 'Spent', 'Start month', 'Months']);
  for (const [key, name, usual] of TIMED_LINES) {
    const t = deal.timing[key] || {}, curve = t.curve || usual, r = line([name, curve === 'received' ? FOLLOWS : label(CURVES, curve),
      key === 'construction' ? { f: `${pre}+1` } : t.start ?? 1, key === 'construction' ? { f: `${last}-${pre}` } : t.months ?? { f: `MAX(1,${last}-C${row + 1}+1)` }], key === 'construction' ? 'B' : 'BCD');
    curveRow[key] = r;
  }
  if (curveRow.construction !== buildRow) throw new Error('The construction row of the timing table moved.');
  line([`Spent can be "${CURVES[0][1]}" or "${CURVES[1][1]}"${renting ? '' : `; for sales and marketing also "${FOLLOWS}"`}. When can be: ${PLAN_WHEN.map((q) => q[1]).join('; ')}.`]);
  // ---- launches
  line([]); line(['Sales launches', 'Share of homes (%)', 'Start month', 'Months to sell', 'Price change (%)', 'Share of income a month']);
  const sales = deal.launches ? spare(deal.launches, { share: 0, start: 0, months: 1, price: 0 })
    : renting ? [{ share: 100, start: { f: `${pre}+1` }, months: 1, price: 0 }]
      : [{ share: { f: ref('sold') }, start: { f: `${pre}+1` }, months: 1, price: 0 }, { share: { f: `100-${ref('sold')}` }, start: { f: `${last}+IF(${ref('after')}>0,1,0)` }, months: { f: `MAX(1,${ref('after')})` }, price: 0 }];
  const saleRows = [row + 1, row + sales.length];
  sales.forEach((s, i) => { const r = row + 1; line([renting ? 'Value at completion' : `Launch ${i + 1}`, s.share, s.start, s.months, s.price, { f: `B${r}/100*(1+E${r}/100)/MAX(1,D${r})` }], deal.launches ? 'BCDE' : ''); });
  total('Total', saleRows);
  const factorRow = line(['Income against today\'s prices', { f: `SUMPRODUCT(B${saleRows[0]}:B${saleRows[1]},1+E${saleRows[0]}:E${saleRows[1]}/100)/100` }]);
  // ---- land, money held back, partner
  line([]); line(['Land is paid', 'Share of price (%)', 'Month']);
  const parts = deal.land ? spare(deal.land, { share: 0, month: 0 }) : [{ share: 100, month: 0 }], landRows = [row + 1, row + parts.length];
  parts.forEach((q, i) => line([deal.partner ? 'Put in by the land owner' : `Instalment ${i + 1}`, q.share, q.month], deal.land ? 'BC' : ''));
  total('Total', landRows);
  line([]); const heldRow = line(['Buyers\' money held until handover', deal.held, '%'], renting ? '' : 'B');
  let shareRow = null;
  if (deal.partner) { line(['Land owner', label(PARTNER_MODES, deal.partner.mode)]); if (deal.partner.mode !== 'equity') shareRow = line(['Land owner\'s share', deal.partner.share, '%'], 'B'); }
  ws['!ref'] = `A1:F${row}`; ws['!cols'] = [34, 20, 32, 18, 30, 24].map((wch) => ({ wch }));

  // ---- shares by month
  const m = sheet(), end = months + 2, col = (i) => X.utils.encode_col(i), at2 = {};
  const heads = ['Month', 'Sold in the month', 'Sold so far', 'Running part of even payments', 'Even payments', ...plan.map((_, i) => (renting ? 'Value at completion' : `Payment ${i + 1}`))];
  for (const [k, name] of [['received', 'Buyers pay'], ['available', 'Income the project gets'], ['build', 'Construction'], ['soft', 'Soft costs'], ['marketing', 'Sales and marketing'], ['land', 'Land']]) { at2[k] = col(heads.length); heads.push(name); }
  heads.forEach((h, i) => m.put(col(i) + 1, h));
  const S = (r, c) => range(c, r), f = (addr, x) => m.put(addr, { f: x }, '0.0000%');
  const curve = (mm, start, n, how) => `IF(AND(${mm}>=${start},${mm}<${start}+${n}),IF(${how}="${label(CURVES, 'even')}",1/${n},(COS(PI()*(${mm}-${start})/${n})-COS(PI()*(${mm}-${start}+1)/${n}))/2),0)`;
  for (let i = 0; i <= months; i++) {
    const r = i + 2, A = `$A${r}`;
    m.ws[`A${r}`] = { t: 'n', v: i };
    f(`B${r}`, `SUMPRODUCT((${A}>=${S(saleRows, 'C')})*(${A}<${S(saleRows, 'C')}+${S(saleRows, 'D')})*${S(saleRows, 'F')})`);
    f(`C${r}`, i ? `C${r - 1}+B${r}` : `B${r}`);
    f(`D${r}`, `${i ? `D${r - 1}+` : ''}IF(${A}<${last},B${r}/(${last}-MAX(${A},${pre}+1)+1),0)`);
    f(`E${r}`, `IF(AND(${A}>${pre},${A}<=${last}),D${r},0)+IF(${A}>=${last},B${r},0)`);
    plan.forEach((_, j) => {
      const p = planRows[0] + j, w = at('C', p), n = at('D', p), due = at('E', p);
      f(`${col(5 + j)}${r}`, `${at('B', p)}/100*IF(${w}="${kind('spread')}",E${r},IF(${w}="${kind('booking')}",B${r},IF(${w}="${kind('after_booking')}",IF(${A}>=${n},INDEX($B$2:$B$${end},${A}-${n}+1),0),IF(${A}<${due},0,IF(${A}=${due},C${r},B${r})))))`);
    });
    f(`${at2.received}${r}`, `SUM(${col(5)}${r}:${col(4 + plan.length)}${r})`);
    const R = `${at2.received}$2:${at2.received}$${end}`, held = `${at('B', heldRow)}/100`;
    f(`${at2.available}${r}`, `${at2.received}${r}*IF(${A}<${last},1-${held},1)+IF(${A}=${last},${held}*SUMIF($A$2:$A$${end},"<"&${last},${R}),0)`);
    for (const k of ['build', 'soft', 'marketing']) {
      const q = curveRow[k === 'build' ? 'construction' : k], own = curve(A, at('C', q), at('D', q), at('B', q));
      f(`${at2[k]}${r}`, k === 'marketing' ? `IF(${at('B', q)}="${FOLLOWS}",IF(${at('B', factorRow)}>0,${at2.received}${r}/${at('B', factorRow)},0),${own})` : own);
    }
    f(`${at2.land}${r}`, `SUMIF(${S(landRows, 'C')},${A},${S(landRows, 'B')})/100`);
  }
  m.ws['!ref'] = `A1:${col(heads.length - 1)}${end}`; m.ws['!cols'] = heads.map((h) => ({ wch: Math.max(12, h.length + 2) }));
  const all = (k) => `'${OUT}'!$${at2[k]}$2:$${at2[k]}$${end}`;
  return {
    inputs, factor: at('B', factorRow), partnerShare: shareRow && at('B', shareRow),
    share: (k, r) => `'${OUT}'!$${at2[k]}${r}`,
    end: `MAX(${last},SUMPRODUCT(MAX((${['received', 'soft', 'marketing', 'land'].map(all).join('+')}>0)*'${OUT}'!$A$2:$A$${end})))`,
    append: (wb) => { X.utils.book_append_sheet(wb, ws, IN); X.utils.book_append_sheet(wb, m.ws, OUT); },
  };
}

/** Who puts in what and gets what, month by month, with profit and yearly return of each. */
export function addParties(X, wb, { deal, plan, ref, months, result }) {
  const { ws, put } = sheet(), end = months + 2, C = "'Cash flow'!", p = deal.partner, z = '#,##0';
  const AED = '"AED" #,##0', debt = `${ref('debt')}/100`, landIn = p ? ref('landUsed') : '0', part = '$K$9';
  ['Month', 'Loan (AED)', 'Developer money in (AED)', 'Paid out so far (AED)', 'Of that to the land owner (AED)', 'Developer (AED)', 'Land owner (AED)', 'Lender (AED)'].forEach((h, i) => put('ABCDEFGH'[i] + 1, h));
  for (let i = 0; i <= months; i++) {
    const r = i + 2, was = (c) => (i ? `${c}${r - 1}` : '0');
    ws[`A${r}`] = { t: 'n', v: i };
    put(`B${r}`, { f: `IF(A${r}>=${ref('end')},0,${debt}*MAX(0,-${C}J${r}))` }, z);
    put(`C${r}`, { f: `MAX(0,-${C}J${r})-B${r}` }, z);
    put(`D${r}`, { f: `MAX(0,MIN(${C}J${r}:J$${end}))` }, z);
    put(`E${r}`, { f: !p || p.mode === 'income' ? '0' : p.mode === 'profit' ? `D${r}*${part}` : `MIN(D${r},${landIn})+MAX(0,D${r}-${landIn})*${part}` }, z);
    put(`F${r}`, { f: `${was('C')}-C${r}+D${r}-${was('D')}-(E${r}-${was('E')})` }, z);
    put(`G${r}`, { f: `E${r}-${was('E')}-${C}K${r}` }, z);
    put(`H${r}`, { f: `${was('B')}-B${r}+${C}I${r}` }, z);
  }
  ['Party', 'Most money in', 'Profit', 'Return a year (%)'].forEach((h, i) => put('JKLM'[i] + 1, h));
  const rate = (key) => guess(result?.parties?.list.find((q) => q.key === key)?.irrPct);
  const irr = (c, key) => ({ f: `IFERROR(100*((1+IRR(${c}2:${c}${end},${rate(key)}))^12-1),"none")` });
  [['Developer', `MAX(C2:C${end})`, 'F', 'developer'], ['Land owner', landIn, 'G', 'owner'], ['Lender', `MAX(B2:B${end})`, 'H', 'lender']].forEach(([name, most, c, key], i) => {
    put(`J${i + 2}`, name); put(`K${i + 2}`, { f: most }, AED); put(`L${i + 2}`, { f: `SUM(${c}2:${c}${end})` }, AED); put(`M${i + 2}`, irr(c, key), '0.0');
  });
  put('J6', 'Developer and land owner together'); put('L6', { f: 'L2+L3' }, AED);
  put('J7', 'Project profit'); put('L7', { f: ref('profit') }, AED);
  put('J9', 'Land owner\'s part of the payouts'); put('K9', { f: !p || p.mode === 'income' ? '0' : p.mode === 'equity' ? `IF(${landIn}+K2>0,${landIn}/(${landIn}+K2),0)` : `${plan.partnerShare}/100` }, '0.00%');
  if (result?.status === 'ready') { put('J11', 'The rule, with the figures as exported'); partyRules(result).forEach((t, i) => put(`J${12 + i}`, t)); }
  ws['!ref'] = `A1:M${end}`; ws['!cols'] = [8, 18, 24, 22, 28, 18, 18, 18, 3, 36, 20, 20, 18].map((wch) => ({ wch }));
  X.utils.book_append_sheet(wb, ws, 'Parties');
}
