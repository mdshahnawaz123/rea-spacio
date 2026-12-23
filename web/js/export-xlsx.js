// The Excel workbook's finishing (column widths, number formats, frozen header rows) and its live feasibility:
// a Feasibility sheet with the Money screen's inputs and results as formulas, and the monthly cash flow behind it.
// The formulas follow feasibility.js and appraisal.js; at the starting inputs they give the same figures.
import { feasibility, resolveFallbackSaleRate, FEASIBILITY_DEFAULTS } from './feasibility.js';
import { appraise, appraisalAssumptions, appraisalMode, paceAssumptions, rentAssumptions } from './appraisal.js';
import { readDeal, unusedNotes } from './cash-schedule.js';
import { addSchedule, addParties, guess } from './export-schedule.js';

const LAST_MONTH = 300;           // design 60 + construction 120 + selling 120 months at the most
const STEPS = 8;                  // Newton steps for the highest land price; the profit line is piecewise straight

const AED = '"AED" #,##0', AREA = '#,##0.0 "m²"', PCT = '0.0"%"', MONTHS = '0 "months"', METRES = '0.00 "m"', COUNT = '#,##0';

// ------------------------------------------------------------------ formats by the heading of a figure
function formatFor(label, v) {
  if (/AED\/m/.test(label)) return AED;
  if (/\(AED\)|\bAED\b/.test(label)) return AED;
  if (/m³/.test(label)) return '#,##0 "m³"';
  if (/\(%\)|share \(|_pct/i.test(label)) return '0.0';
  if (/dB|kWh|W\/m|°C|tCO2|kgCO2/i.test(label)) return '#,##0.0';
  if (/\(m²[^)]*\)|_m2|^(GFA|NIA|GIA)/.test(label)) return AREA;
  if (/\(m\)|\(m[ ,]|level.*\(m/i.test(label)) return METRES;
  if (/^(FAR)$/.test(label)) return '0.00';
  return Number.isInteger(v) ? COUNT : '#,##0.00';
}

/** Number formats from the nearest heading row above (or, on a two-column sheet, from the label beside the figure). */
export function formatSheet(X, ws, { labelled = false } = {}) {
  if (!ws['!ref']) return;
  const range = X.utils.decode_range(ws['!ref']), widths = [];
  let heads = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = [];
    for (let c = range.s.c; c <= range.e.c; c++) row.push(ws[X.utils.encode_cell({ r, c })]);
    const filled = row.filter(Boolean);
    if (!labelled && filled.length > 1 && filled.every((x) => x.t === 's')) heads = row.map((x) => x?.v || '');
    row.forEach((cell, c) => {
      if (!cell) return;
      if (cell.t === 'n' && !cell.z) cell.z = formatFor(String(labelled ? row[0]?.v ?? '' : heads[c] ?? ''), cell.v);
      const shown = cell.t === 'n' && cell.z ? X.SSF.format(cell.z, cell.v) : String(cell.v ?? '');
      widths[c] = Math.max(widths[c] || 8, Math.min(70, shown.length + 2));
    });
  }
  ws['!cols'] = Array.from(widths, (w) => ({ wch: w || 8 }));
}

// ------------------------------------------------------------------ the feasibility sheet
export function addFeasibility(X, wb, project, D) {
  const f = feasibility(project, D);                    // exactly what the Money screen is worked out from
  const pf = { ...FEASIBILITY_DEFAULTS, ...project.feasibility };
  const { a } = appraisalAssumptions(project);
  Object.assign(a, paceAssumptions(project));
  const renting = appraisalMode(project) === 'rent', rent = rentAssumptions(project).v;
  const deal = readDeal(pf.appraisal, renting), own = deal.on, partner = deal.partner;   // own: a payment plan, launches, timing or partner of the user's
  const num = (v, d) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);

  const ws = {}, inputs = [], at = {};
  let row = 0;
  const put = (addr, v, z) => {
    if (v === null || v === undefined) return;
    ws[addr] = typeof v === 'object' ? { t: v.t || 'n', f: v.f } : { t: typeof v === 'number' ? 'n' : 's', v };
    if (z) ws[addr].z = z;
  };
  const line = (cells, z) => { row++; cells.forEach((v, i) => put('ABCDEFG'[i] + row, v, i ? z : undefined)); return row; };
  const input = (key, label, value, unit, z) => { line([label, value === null ? '' : value, unit], z); at[key] = `$B$${row}`; inputs.push(`B${row}`); if (z) ws[`B${row}`].z = z; };
  const calc = (key, label, formula, z, unit = '', text = false) => { line([label, { f: formula, t: text ? 's' : 'n' }, unit], z); at[key] = `$B$${row}`; };

  line(['Item', 'Value', 'Unit']);
  line(['Blue cells are yours to change. Every other figure follows them. ' + f.disclaimer]);
  line([]); line(['Prices and costs']);
  let priceRows = [];
  if (renting) {
    input('rent', 'Yearly rent', rent.rent_aed_m2, 'AED/m² net a year', AED);
    input('vacancy', 'Vacancy', rent.vacancy_pct, '% of rent', PCT);
    input('opex', 'Running costs', rent.opex_pct, '% of rent collected', PCT);
    input('yield', 'Exit yield', rent.exit_yield_pct, '% a year', PCT);
    input('nia', 'Net area rented', Number(D.areas?.inside ?? D.nia) || 0, 'm²', AREA);
  } else {
    const rows = f.revenueBreakdown || [], custom = rows.some((b) => b.source.startsWith('unit-type'));
    const added = rows.some((b) => b.tierPremiumUplift);
    line(['Sales: what is sold', 'Price (AED)', 'Priced per', 'Homes or units', 'Net area (m²)', 'Income (AED)', ...(added ? ['Added by floor and view (%)'] : [])]);
    const list = custom ? rows.map((b) => ({ label: b.label, rate: b.rate, basis: b.basis || 'per_m2', count: b.count, area: b.area, up: b.amount - b.tierPremiumUplift > 0 ? (100 * b.tierPremiumUplift) / (b.amount - b.tierPremiumUplift) : 0 }))
      : [{ label: 'All sellable area', rate: resolveFallbackSaleRate(project), basis: 'per_m2', count: null, area: f.revenueArea, up: (f.revenueToday ?? f.revenue) - f.tierPremiumUplift > 0 ? (100 * f.tierPremiumUplift) / ((f.revenueToday ?? f.revenue) - f.tierPremiumUplift) : 0 }];
    for (const s of list) {
      row++;
      put('A' + row, s.label); put('B' + row, s.rate ?? '', AED); put('C' + row, s.basis === 'per_unit' ? 'home or unit' : 'm² net'); put('D' + row, s.count ?? '', COUNT); put('E' + row, s.area, AREA);
      put('F' + row, { f: `IF(B${row}="","",B${row}*${s.basis === 'per_unit' ? 'D' : 'E'}${row}${added ? `*(1+G${row}/100)` : ''})` }, AED);
      if (added) { put('G' + row, s.up, '0.00'); inputs.push(`G${row}`); }
      inputs.push(`B${row}`); priceRows.push(row);
    }
  }
  input('build', 'Above-ground construction', num(pf.build_cost, 0), 'AED/m² gross', AED);
  input('basementRate', 'Basement construction', num(pf.basement_cost, 0), 'AED/m²', AED);
  input('surfaceRate', 'Surface parking paving', num(pf.surface_parking_cost, 0), 'AED/m²', AED);
  input('landAsked', 'Land price asked (0 = use the highest price that meets the target)', Math.max(0, num(pf.land_cost, 0)), 'AED', AED);
  input('soft', 'Soft costs', num(pf.soft_pct, 12), '% of construction', PCT);
  input('cont', 'Contingency', num(pf.contingency_pct, 10), '% of construction', PCT);
  input('landFee', 'Land transfer fee', a.land_fee_pct, '% of land price', PCT);
  input('selling', 'Sales and marketing', a.selling_pct, '% of sales income', PCT);
  input('target', 'Target profit', a.target_margin_pct, '% of sales income', PCT);
  line([]); line(['Timing and finance']);
  input('pre', 'Design and permits (0 to 60)', a.pre_months, 'months', MONTHS);
  input('months', 'Construction (1 to 120)', a.build_months, 'months', MONTHS);
  if (!deal.plan) input('during', 'Buyers pay during construction', a.during_pct, '% of price', PCT);
  if (!deal.launches) { input('sold', 'Homes sold by handover', a.sold_pct, '% of sales income', PCT); input('after', 'Months to sell the rest (0 to 120)', a.sell_months, 'months', MONTHS); }
  input('debt', 'Share of the funding need borrowed', a.debt_pct, '%', PCT);
  input('interest', 'Interest rate', a.interest_pct, '% a year', PCT);
  if (own) line(['Payment plan, sales launches, timing and partners: see the sheet "Plan and timing".']);
  for (const t of unusedNotes(deal)) line([t]);
  line([]); line(['Quantities from the design']);
  line(['Gross built area', D.gross, 'm²'], AREA); at.gross = `$B$${row}`;
  line(['Basement area, all levels', f.basementArea ?? '', 'm²'], AREA); at.basement = `$B$${row}`;
  line(['Surface parking area', f.surfaceParkingArea, 'm²'], AREA); at.surface = `$B$${row}`;
  line(['Landscape works', f.landscapeCost, 'AED'], AED); at.landscape = `$B$${row}`;

  line([]); line(['Results']);
  if (renting) {
    calc('grossRent', 'Gross yearly rent', `IF(${at.rent}="",0,${at.rent}*${at.nia})`, AED, 'AED');
    calc('netRent', 'Net yearly income', `${at.grossRent}*(1-${at.vacancy}/100)*(1-${at.opex}/100)`, AED, 'AED');
    calc('revenue', 'Value at completion', `IF(N(${at.yield})>0,${at.netRent}/(${at.yield}/100),0)`, AED, 'AED');
  } else {
    calc('revenue', 'Sales income', `IF(COUNTBLANK(F${priceRows[0]}:F${priceRows.at(-1)})>0,0,SUM(F${priceRows[0]}:F${priceRows.at(-1)}))`, AED, 'AED');
  }
  const elemental = f.costMethod?.startsWith('elemental') && f.construction > 0;
  if (elemental) line(['Construction from the element rates in the brief', f.construction, 'AED'], AED), at.fixed = `$B$${row}`;
  if (own) calc('base', 'Sales income before price changes of the launches', renting ? at.revenue : `IF(COUNTBLANK(F${priceRows[0]}:F${priceRows.at(-1)})>0,0,SUM(F${priceRows[0]}:F${priceRows.at(-1)}))`, AED, 'AED');
  calc('construction', 'Construction', elemental ? `${at.fixed}` : `IF(OR(N(${at.build})<=0,${at.basement}=""),0,${at.gross}*${at.build}+N(${at.basement})*${at.basementRate}+${at.surface}*${at.surfaceRate}+${at.landscape})`, AED, 'AED');
  calc('ready', 'Enough entered to work out', `IF(AND(${at.revenue}>0,${at.construction}>0),"yes","no: enter a price and a construction cost")`, undefined, '', true);
  calc('softCost', 'Soft costs', `${at.construction}*${at.soft}/100`, AED, 'AED');
  calc('contCost', 'Contingency', `${at.construction}*${at.cont}/100`, AED, 'AED');
  // cash flow shares: a kept building has no sales, only its value at completion
  const sellPct = renting ? '0' : at.selling, during = renting ? '0' : `${at.during}/100`, sold = renting ? '1' : `${at.sold}/100`;
  const tail = renting || !at.sold ? '0' : `IF(${at.sold}<100,${at.after},0)`;
  calc('last', 'Month of handover', `${at.pre}+MAX(1,${at.months})`, MONTHS);
  if (own) { row++; at.end = `$B$${row}`; put('A' + row, 'Last month of the cash flow'); put('B' + row, { f: at.last }, MONTHS); }
  else calc('end', 'Last month of the cash flow', `${at.last}+${tail}`, MONTHS);
  const endRow = row;
  calc('monthly', 'Monthly interest on the borrowed share', `${at.debt}/100*${at.interest}/100/12`, '0.0000%');
  const rowRef = {};
  const later = (key, label, z, unit) => { row++; rowRef[key] = row; at[key] = `$B$${row}`; put('A' + row, label); put('C' + row, unit); ws['B' + row] = { t: 'n', f: '0', z }; };
  later('highest', 'Highest land price for the target profit', AED, 'AED');
  later('landUsed', 'Land', AED, 'AED');
  calc('fee', 'Land transfer fee', `${at.landUsed}*${at.landFee}/100`, AED, 'AED');
  calc('sellCost', 'Sales and marketing', `${at.revenue}*${sellPct}/100`, AED, 'AED');
  later('interestCost', 'Interest', AED, 'AED');
  later('total', 'Total cost', AED, 'AED');
  later('profit', 'Profit', AED, 'AED');
  later('margin', 'Profit share of income', PCT, '%');
  later('irr', 'Return a year', PCT, '% a year');
  later('peak', 'Most cash needed', AED, 'AED');
  if (renting) later('yoc', 'Yield on cost', PCT, '%');
  line([]);
  calc('devCost', 'Development cost before finance and selling', `IF(${at.construction}>0,${at.construction}+${at.softCost}+${at.contCost}+${at.landAsked},0)`, AED, 'AED');
  if (D.feasibility?.costMethod?.startsWith('elemental')) {
    line(['Construction comes from the element rates in the brief, as on the Money screen; the rates per m² above are not used.']);
  }

  // ---------------- the cash flow
  const result = own ? appraise(project, D, f) : null, N = Math.max(LAST_MONTH, Math.ceil((result?.durationMonths || 0) / 60 + 1) * 60 * (own ? 1 : 0)), cf = {}, F = 'Feasibility!';
  const ref = (k) => F + at[k];
  const cell = (addr, formula, z) => { cf[addr] = { t: 'n', f: formula, z: z || '#,##0' }; };
  const text = (addr, v) => { cf[addr] = { t: 's', v }; };
  const col = (i) => X.utils.encode_col(i);
  ['Month', 'Construction and contingency (AED)', 'Soft costs (AED)', 'Income (AED)', 'Sales and marketing (AED)', 'Before land (AED)', 'Land and fee (AED)', 'Net (AED)', 'Interest (AED)', 'Balance (AED)'].forEach((h, i) => text(col(i) + '1', h));
  const first = 2, lastRow = first + N;
  const plan = own ? addSchedule(X, { deal, a, renting, ref, months: N }) : null;       // the user's own schedule, on two sheets
  if (plan) {
    ws['B' + endRow].f = plan.end; ws[at.revenue.replaceAll('$', '')].f = renting ? ws[at.revenue.replaceAll('$', '')].f : `${at.base}*${plan.factor}`;
    text('K1', 'Land owner: land put in, less income paid to it (AED)');
  }
  for (let m = 0; m <= N; m++) {
    const r = first + m, A = `A${r}`;
    cf[A] = { t: 'n', v: m };
    cell(`B${r}`, `IF(AND(${A}>${ref('pre')},${A}<=${ref('last')}),(${ref('construction')}+${ref('contCost')})*((1-COS(PI()*(${A}-${ref('pre')})/(${ref('last')}-${ref('pre')})))/2-(1-COS(PI()*(${A}-${ref('pre')}-1)/(${ref('last')}-${ref('pre')})))/2),0)`);
    cell(`C${r}`, `IF(AND(${A}>0,${A}<=${ref('last')}),${ref('softCost')}/${ref('last')},0)`);
    const R = ref('revenue'), S = renting ? '1' : `${ref('sold')}/100`, P = renting ? '0' : `${ref('during')}/100`, T = `(${ref('end')}-${ref('last')})`;
    cell(`D${r}`, `IF(AND(${A}>${ref('pre')},${A}<=${ref('last')}),${R}*${S}*${P}/(${ref('last')}-${ref('pre')}),0)+IF(${A}=${ref('last')},${R}*${S}*(1-${P})+IF(${T}=0,${R}*(1-${S}),0),0)+IF(AND(${A}>${ref('last')},${A}<=${ref('end')}),${R}*(1-${S})/MAX(1,${T}),0)`);
    cell(`E${r}`, `IF(${R}>0,${ref('sellCost')}*D${r}/${R},0)`);
    cell(`F${r}`, `D${r}-B${r}-C${r}-E${r}`);
    cell(`G${r}`, m ? '0' : `${ref('landUsed')}+${ref('fee')}`);
    cell(`H${r}`, `F${r}-G${r}`);
    cell(`I${r}`, m ? `IF(AND(${A}<=${ref('end')},J${r - 1}<0),-J${r - 1}*${ref('monthly')},0)` : '0');
    cell(`J${r}`, m ? `J${r - 1}+H${r}-I${r}` : `H${r}-I${r}`);
  }
  if (plan) for (let m = 0; m <= N; m++) {
    const r = first + m, share = (k) => plan.share(k, r);
    cell(`B${r}`, `(${ref('construction')}+${ref('contCost')})*${share('build')}`);
    cell(`C${r}`, `${ref('softCost')}*${share('soft')}`);
    cell(`D${r}`, `${ref('base')}*${share('available')}`);
    cell(`E${r}`, `${ref('sellCost')}*${share('marketing')}`);
    cell(`G${r}`, `${ref('landUsed')}*${share('land')}${m ? '' : `+${ref('fee')}`}`);
    cell(`K${r}`, `${m || !partner ? '0' : ref('landUsed')}${partner?.mode === 'income' ? `-D${r}*${plan.partnerShare}/100` : ''}`);
    cell(`J${r}`, `${m ? `J${r - 1}+` : ''}H${r}-I${r}+K${r}`);
  }
  // the highest land price: each pair of columns runs the balance at one trial price, and how fast it moves with price
  const fee = `(1+${ref('landFee')}/100)`, target = `${ref('revenue')}*${ref('target')}/100`;
  const trial = [];
  // income a land owner is paid leaves the project's cash but is still the project's profit
  const paid = partner?.mode === 'income' ? `+SUM(D${first}:D${lastRow})*${plan.partnerShare}/100` : '';
  for (let j = 0; j <= STEPS; j++) {
    const b = col(11 + j * 2), s = col(12 + j * 2), head = `${b}$${lastRow + 2}`, own = `${b}${lastRow + 2}`;
    trial.push({ b, s, head });
    text(`${b}1`, j ? `Trial ${j}: balance (AED)` : 'With free land: balance (AED)');
    text(`${s}1`, j ? `Trial ${j}: price effect` : 'Free land: price effect');
    const prev = trial[j - 1];
    cell(own, j ? plan ? `MAX(0,${prev.head}+(${prev.b}${lastRow}${paid}-${partner ? `${prev.head}-` : ''}${target})/(${prev.s}${lastRow}${partner ? '+1' : ''}))` : `MAX(0,${prev.head}+(${prev.b}${lastRow}-${target})/(${fee}*${prev.s}${lastRow}))` : '0');
    for (let m = 0; m <= N; m++) {
      const r = first + m;
      cell(`${b}${r}`, m ? `${b}${r - 1}+F${r}-IF(AND(A${r}<=${ref('end')},${b}${r - 1}<0),-${b}${r - 1}*${ref('monthly')},0)` : `F${r}-${head}*${fee}`);
      cell(`${s}${r}`, m ? `${s}${r - 1}*(1+IF(AND(A${r}<=${ref('end')},${b}${r - 1}<0),${ref('monthly')},0))` : '1', '0.0000');
      if (plan) {
        const price = `(${partner ? '0' : plan.share('land', r)}${m ? '' : `+${ref('landFee')}/100`})`, takes = partner?.mode === 'income' ? `-D${r}*${plan.partnerShare}/100` : '';
        cell(`${b}${r}`, `${m ? `${b}${r - 1}+` : ''}F${r}${takes}-${head}*${price}${m ? `-IF(AND(A${r}<=${ref('end')},${b}${r - 1}<0),-${b}${r - 1}*${ref('monthly')},0)` : ''}`);
        cell(`${s}${r}`, `${m ? `${s}${r - 1}*(1+IF(AND(A${r}<=${ref('end')},${b}${r - 1}<0),${ref('monthly')},0))+` : ''}${price}`, '0.0000');
      }
    }
  }
  text(`A${lastRow + 2}`, 'Trial land price (AED)');
  cf['!ref'] = `A1:${trial.at(-1).s}${lastRow + 2}`;
  cf['!cols'] = [{ wch: 24 }, ...Array(10 + STEPS * 2).fill({ wch: 20 })];

  const C = "'Cash flow'!", set = (key, formula) => { ws['B' + rowRef[key]].f = formula; };
  const ok = `${at.ready}="yes"`, end = trial.at(-1);
  set('highest', `IF(AND(${ok},${C}${trial[0].b}${lastRow}${partner?.mode === 'income' ? `+SUM(${C}D${first}:D${lastRow})*${plan.partnerShare}/100` : ''}-${at.revenue}*${at.target}/100>0),${C}${end.head},0)`);
  set('landUsed', `IF(${at.landAsked}>0,${at.landAsked},${at.highest})`);
  set('interestCost', `IF(${ok},SUM(${C}I${first}:I${lastRow}),0)`);
  set('total', `IF(${ok},${at.landUsed}+${at.fee}+${at.construction}+${at.contCost}+${at.softCost}+${at.sellCost}+${at.interestCost},0)`);
  set('profit', `IF(${ok},${at.revenue}-${at.total},0)`);
  set('margin', `IF(${ok},100*${at.profit}/${at.revenue},0)`);
  set('irr', `IF(${ok},IFERROR(100*((1+IRR(${C}H${first}:H${lastRow},${guess(result?.irrPct)}))^12-1),0),0)`);
  set('peak', `IF(${ok},-MIN(0,MIN(${C}J${first}:J${lastRow})),0)`);
  if (renting) set('yoc', `IF(AND(${ok},${at.total}>0),100*${at.netRent}/${at.total},0)`);

  ws['!ref'] = `A1:G${row}`;
  ws['!cols'] = [{ wch: 62 }, { wch: 18 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 24 }];
  X.utils.book_append_sheet(wb, ws, 'Feasibility');
  X.utils.book_append_sheet(wb, cf, 'Cash flow');
  const more = {};
  if (plan) { plan.append(wb); more['Plan and timing'] = plan.inputs; addParties(X, wb, { deal, plan, ref, months: N, result }); }
  // cells the Summary sheet points at, so both sheets always say the same
  return { inputs, more, results: Object.fromEntries(['revenue', 'total', 'profit', 'margin', 'highest'].map((k) => [k, `Feasibility!${at[k]}`])) };
}

// ------------------------------------------------------------------ frozen heading rows, bold headings, input colour
/**
 * The writer cannot freeze rows or style cells, so those two parts of the file are edited after writing.
 * `inputs` maps a sheet name to the cells to colour as inputs.
 */
export function finishWorkbook(X, wb, inputs = {}) {
  const bytes = X.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  const zip = X.CFB.read(new Uint8Array(bytes), { type: 'array' });
  const read = (path) => { const file = X.CFB.find(zip, path); return file && { file, text: new TextDecoder().decode(new Uint8Array(file.content)) }; };
  const write = ({ file }, text) => { file.content = new TextEncoder().encode(text); file.size = file.content.length; };

  const styles = read('/xl/styles.xml');
  let css = styles.text, bold = 0;
  const count = (tag) => Number(css.match(new RegExp(`<${tag} count="(\\d+)"`))[1]);
  const append = (tag, xml) => { const n = count(tag); css = css.replace(new RegExp(`<${tag} count="\\d+"`), `<${tag} count="${n + 1}"`).replace(`</${tag}>`, `${xml}</${tag}>`); return n; };
  const font = append('fonts', '<font><b/><sz val="12"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>');
  const fill = append('fills', '<fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/><bgColor indexed="64"/></patternFill></fill>');
  bold = append('cellXfs', `<xf numFmtId="0" fontId="${font}" fillId="0" borderId="0" xfId="0" applyFont="1"/>`);
  const coloured = new Map();
  const inputStyle = (old) => {
    if (!coloured.has(old)) {
      const list = css.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)[1].match(/<xf\b[^>]*?(\/>|>[\s\S]*?<\/xf>)/g);
      const fmt = list[old]?.match(/numFmtId="(\d+)"/)?.[1] || '0';
      coloured.set(old, append('cellXfs', `<xf numFmtId="${fmt}" fontId="0" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>`));
    }
    return coloured.get(old);
  };

  wb.SheetNames.forEach((name, i) => {
    const sheet = read(`/xl/worksheets/sheet${i + 1}.xml`);
    if (!sheet) return;
    const restyle = (xml, address, pick) => xml.replace(new RegExp(`<c r="${address}"( s="(\\d+)")?`), (_, __, s) => `<c r="${address}" s="${pick(Number(s || 0))}"`);
    let xml = sheet.text.replace(/<sheetView([^>]*?)\/>/, '<sheetView$1><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView>');
    xml = xml.replace(/<row r="1"[^>]*>[\s\S]*?<\/row>/, (r) => r.replace(/<c r="([A-Z]+1)"(?: s="\d+")?/g, `<c r="$1" s="${bold}"`));
    for (const address of inputs[name] || []) xml = restyle(xml, address, inputStyle);
    write(sheet, xml);
  });
  write(styles, css);
  // work every formula out on opening: the file carries formulas, not stored results
  const book = read('/xl/workbook.xml');
  if (!book.text.includes('<calcPr')) write(book, book.text.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>'));
  return X.CFB.write(zip, { fileType: 'zip', type: 'array', compression: true });
}
