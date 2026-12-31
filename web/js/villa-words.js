// "Describe" for houses: simple sentences such as "Villa, ground plus 1, 4 bedrooms, majlis 30 m2, pool, 3 cars", in English or
// Arabic, read by fixed rules on this computer. The house itself comes from the villa planner; nothing is made up: what was
// not said is listed as assumed, what did not fit is said.
import * as P from './poly.js';
import { buildable, plotArea } from './sitecalc.js';
import { settleBases } from './metrics.js';
import { startFacades } from './facade-marks.js';
import { villaOptions } from './quick-options.js';
import { BEDS, housePlan, houseFloor } from './villa-plan.js';
import { HOUSE_MISSING, HOUSE_WHY, fill } from './plan-words.js';
import { askSize, putMoves } from './villa-room-tools.js';
import { roomArea } from './villa-rooms.js';
import { VILLA_MODES } from './villa-planner.js';

const HOUSE = /\bvillas?\b|\btown\s?houses?\b|\bhouses?\b|فيلا|فلل|فيلات|منزل|بيت|تاون\s?هاوس/;
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, 'واحد': 1, 'اثنين': 2, 'ثلاث': 3, 'ثلاثة': 3, 'أربع': 4, 'اربع': 4, 'أربعة': 4, 'خمس': 5, 'خمسة': 5, 'ست': 6, 'ستة': 6 };
const n = '(\\d+(?:\\.\\d+)?)', M2 = '(?:m2|sqm|م2|متر مربع|متر)';

/** What a sentence about a house says, or null when it is not about one. Same form as parseRequirements, with `villa`. */
export function parseVilla(text) {
  let t = ` ${String(text || '').toLowerCase().replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/m²|م²/g, 'm2').replace(/sq\.?\s?m\b|square met(?:er|re)s?/g, 'm2')} `;
  t = t.replace(/[a-z\u0621-\u064a]+/g, (w) => WORDS[w] ?? w);
  if (!HOUSE.test(t) || /\btowers?\b|\bapartments?\b|\boffices?\b|\bhotel\b|warehouse/.test(t)) return null;
  const v = { mode: 'detached', beds: null, floors: null, majlis: null, maid: null, driver: null, pool: null, garage: 0, cars: null, count: null }, understood = [], assumptions = [];
  let left = t; const take = (re, fn) => { const m = re.exec(left); if (!m || fn(m) === false) return false; left = left.slice(0, m.index) + '|'.padEnd(m[0].length, '|') + left.slice(m.index + m[0].length); return true; };
  const yes = (key, label, no, on) => { if (take(no, () => {})) { v[key] = false; understood.push([label, 'no']); } else if (take(on, () => {})) { v[key] = true; understood.push([label, 'yes']); } };
  if (/town\s?houses?|تاون\s?هاوس/.test(t)) v.mode = 'townhouse'; else if (/\b(?:twin|semi[- ]?detached)\b|توأم|شبه منفصلة/.test(t)) v.mode = 'twin';
  take(/(\d+)\s*(?:villas|houses|town\s?houses|فلل|فيلات)/, (m) => { v.count = +m[1]; });
  take(/town\s?houses?|تاون\s?هاوس/, () => {}); take(/\b(?:twin|semi[- ]?detached)\b(?:\s+villas?)?|توأم|شبه منفصلة/, () => {});
  understood.push(['Building form', VILLA_MODES[v.mode].label]); if (v.count) understood.push(['Houses', String(v.count)]);
  // floors: "ground plus 1", "G+1", "ground and first floor", "2 floors"
  take(/(?:\bg|ground(?: floor)?|أرضي|ارضي)\s*(?:\+|plus|and|&|و|زائد)\s*(\d|first|أول|اول|الأول)(?:\s*(?:floors?|storeys?|طابق|دور))?/, (m) => { v.floors = (/\d/.test(m[1]) ? +m[1] : 1) + 1; understood.push(['Storeys', `${v.floors} (G+${v.floors - 1})`]); })
    || take(/(\d+)[- ]?(?:floors?|storeys?|stories|story|levels?|طوابق|أدوار|ادوار|طابق|دور)/, (m) => { v.floors = +m[1]; understood.push(['Storeys', m[1]]); });
  take(/\+?\s*(?:and\s+)?(?:a\s+)?roof(?:\s*(?:terrace|room|floor))?|سطح/, () => { understood.push(['Roof', 'flat, with a stair room and terrace']); });
  take(new RegExp(`(\\d+)[- ]*(?:bed(?:room)?s?\\b|غرف(?:ة)?(?: نوم)?)`), (m) => { v.beds = +m[1]; understood.push(['Bedrooms', m[1]]); });
  // majlis with its size: "majlis 30 m2", "30 m2 majlis", "make the majlis bigger, 30 m2"
  const size = (m) => { const a = +m[1]; if (!(a >= 5 && a <= 200)) return false; v.majlis = a; understood.push(['Majlis', `${a} m²`]); };
  take(new RegExp(`${n}\\s*${M2}\\s*(?:for the\\s*|of\\s*|big\\s*)?(?:majlis|مجلس|المجلس)`), size) || take(new RegExp(`(?:majlis|مجلس|المجلس)[^.;\\d|]{0,30}${n}\\s*${M2}`), size)
    || take(/(?:make\s+)?(?:the\s+|a\s+)?(?:bigger|larger|big|large)\s+(?:majlis)|(?:the\s+)?majlis\s+(?:bigger|larger)|مجلس (?:كبير|أكبر|اكبر)/, () => { understood.push(['Majlis', 'yes']); assumptions.push('No size was given for the majlis: it takes its usual size. Write for example “majlis 30 m2”.'); }) || take(/majlis|مجلس|المجلس/, () => { understood.push(['Majlis', 'yes']); });
  yes('pool', 'Pool', /\b(?:no|without(?: a)?)\s+(?:swimming\s+)?pool|(?:بدون|بلا)\s+مسبح/, /(?:swimming\s+)?\bpool\b|مسبح|حمام سباحة/);
  yes('maid', "Maid's room", /\b(?:no|without(?: a)?)\s+maid(?:'?s)?(?:\s+room)?|(?:بدون|بلا)\s+غرفة (?:عاملة|خادمة)/, /\bmaid(?:'?s)?(?:\s+room)?|غرفة (?:عاملة|خادمة|العاملة)/);
  yes('driver', "Driver's room", /\b(?:no|without(?: a)?)\s+driver(?:'?s)?(?:\s+room)?|(?:بدون|بلا)\s+غرفة سائق/, /\bdriver(?:'?s)?(?:\s+room)?|غرفة (?:سائق|السائق)/);
  take(/(\d)[- ]?car garage|garage\s+(?:for|of)\s+(\d)(?:\s*cars?)?|مرآب\s*(?:ل)?\s*(\d)?/, (m) => { v.garage = Math.min(2, +(m[1] || m[2] || m[3] || 1)); understood.push(['Garage in the house', v.garage > 1 ? '2 cars' : '1 car']); }) || take(/\bgarage\b/, () => { v.garage = 1; understood.push(['Garage in the house', '1 car']); });
  take(/(\d+)\s*(?:cars?|parking(?:\s+(?:bays?|spaces?))?|bays|سيارات|سيارة|مواقف)/, (m) => { v.cars = +m[1]; understood.push(['Cars', m[1]]); });
  if (take(new RegExp(`${n}\\s*m?\\s*(?:x|×|\\*|by|في)\\s*${n}\\s*m?\\b`), () => {})) assumptions.push('The plot size comes from the plot you drew, not from the text.');
  take(HOUSE, () => {}); take(/\bsharjah\b|\babu\s?dhabi\b|\bdubai\b|\bajman\b|\bfujairah\b|الشارقة|دبي|عجمان/, () => {});
  if (v.beds == null) { v.beds = 4; assumptions.push('4 bedrooms: no number was given.'); } else if (!BEDS.includes(v.beds)) { const near = Math.max(BEDS[0], Math.min(BEDS.at(-1), v.beds)); assumptions.push(`These house plans have 3 to 6 bedrooms: ${near} are planned.`); v.beds = near; }
  if (v.floors == null) { v.floors = 2; assumptions.push('Ground floor and one floor above: no number was given.'); } else if (v.floors < 2 || v.floors > 4) { v.floors = Math.max(2, Math.min(4, v.floors)); assumptions.push(`These house plans have 2 to 4 floors: ${v.floors} are planned.`); }
  if (v.pool == null) { v.pool = false; assumptions.push('No pool: it was not asked for.'); } if (v.maid == null) { v.maid = true; assumptions.push("A maid's room where it fits: it was not mentioned."); }
  const FILLER = /\b(?:i|we|want|need|would|like|please|create|make|design|build|give|me|us|a|an|the|with|and|of|on|in|for|to|at|is|it|that|this|my|our|have|has|should|be|about|room|rooms|family|private|front|garden|plot|land|m2|m|x|plus|floor|floors|only)\b|(?:^|\s)(?:مع|في|على|من|و|أريد|اريد|غرفة|أرض|ارض|حديقة|خاصة)(?=\s|$)/g;
  const notUnderstood = left.split(/[|,.;\n،]+/).map((s) => s.replace(FILLER, ' ').replace(/[^a-z0-9\u0621-\u064a ]/g, ' ').replace(/\s+/g, ' ').trim()).filter((s) => s.length > 2);
  return { villa: v, brief: {}, understood, assumptions, notUnderstood, empty: false };
}

/** The houses for those words on the plot of the project, as massingFromRequirements returns a massing, with villaSite. */
export function villaFromWords(req, project) {
  const v = req.villa, notes = [], brief = { ...project.brief, max_floors: v.floors }, p = { ...project, brief, units: { ...project.units, villa_beds: v.beds } }, area = plotArea(p.site), name = VILLA_MODES[v.mode].label;
  const no = (text) => ({ ok: false, kind: v.mode, name, masses: [], notes: [text], brief });
  const { region: B } = buildable(p.site, brief); if (!P.regionArea(B)) return no('Nothing could be built: no buildable area is left on the plot after the setbacks.');
  if (project.brief.max_floors < v.floors) notes.push(`The brief allows ${project.brief.max_floors} floors; ${v.floors} were asked for. The checks will say so.`);
  const best = villaOptions(p, B, { modes: [v.mode], maid: v.maid, driver: !!v.driver, garage: v.garage, pool: v.pool })[0]; if (!best) return no('No such house fits between the setbacks of this plot.');
  let { masses, villaSite } = best, ground = masses.filter((m) => !m.homeOf);
  if (v.count && ground.length > v.count) { const keep = new Set(ground.slice(0, v.count).map((m) => m.id)); masses = masses.filter((m) => keep.has(m.homeOf || m.id)); villaSite = { ...villaSite, villaSubPlots: villaSite.villaSubPlots.slice(0, v.count) }; ground = masses.filter((m) => !m.homeOf); }
  if (v.count && ground.length < v.count) notes.push(`${v.count} houses were asked for; ${ground.length} fit.`);
  else if (!v.count && ground.length > 1) notes.push(`${ground.length} houses fit on this plot. Write a number, for example “1 villa”, for fewer.`);
  settleBases(masses); startFacades(masses);
  const m0 = ground[0], H = housePlan(m0);
  if (!H.ok) notes.push(fill(HOUSE_WHY[H.why] || HOUSE_WHY.rooms, H.v)); else {
    for (const k of H.missing) if (k !== 'one_kitchen' && k !== 'shared_bath' && !(k === 'maid' && v.maid && !req.understood.some(([l]) => l === "Maid's room"))) notes.push(fill(HOUSE_MISSING[k], { n: H.all, m: H.asked }));
    if (v.majlis) {
      const ask = askSize(m0, 0, 'majlis', 'a', v.majlis), moves = ask.note ? ask.note.most?.moves || [] : ask.moves; if (moves.length) putMoves(ground, 0, moves);
      const got = Math.round(roomArea(houseFloor(m0, 0).raw.rooms.find((r) => r.id === 'majlis')) * 10) / 10; if (Math.abs(got - v.majlis) > 0.15) notes.push(`A majlis of ${v.majlis} m² does not fit this house: it has ${got} m².`);
    }
    if (v.cars && H.cars < v.cars) notes.push(`${v.cars} cars were asked for; ${H.cars} stand on the plot of each house.`);
  }
  const gfa = masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0), foot = P.regionArea(P.union(...ground.map((m) => m.shapes)));
  return { ok: true, kind: v.mode, name, masses, villaSite, notes, brief, gfa, storeys: v.floors, coverage: area ? (100 * foot) / area : 0, far: area ? gfa / area : 0 };
}
