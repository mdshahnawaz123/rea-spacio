// Failed checks in plain words, and which of them stop a design. One source for the Money screen, the comparison and the report.
/** Limits a design must meet; the target GFA is a wish, not a limit. */
export const planningFails = (D) => (D?.checks || []).filter((c) => c.status === 'fail' && ['Planning', 'Site', 'Parking'].includes(c.group) && c.rule !== 'Target GFA');

const ESCAPE_RULES = ['Configured stair provision', 'Access corridors connected to cores', 'Ground access reaches cores', 'Homes adjacent to access'];
const isEscape = (c) => c.group === 'Fire & escape' || (c.group === 'Core coordination' && ESCAPE_RULES.includes(c.rule));
/** Checks about getting out alive: stairs, corridors, dead ends, travel. */
export const safetyFails = (D) => (D?.checks || []).filter((c) => c.status === 'fail' && isEscape(c));
/** What must be put right before a design may be recommended: planning, site and parking limits, then escape. */
export const blockingFails = (D) => [...planningFails(D), ...safetyFails(D)];
export const BEDROOM_RULE = 'Homes have the bedrooms they are sold with';
export const CHOSEN_RULE = 'Chosen room layouts';
export const LEFTOVER_RULE = 'Floor space where no home fits';
export const soldWrong = (D) => (D?.checks || []).some((c) => c.status === 'fail' && c.rule === BEDROOM_RULE);

const inEnglish = (key, english, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v)), english);
const numbers = (s) => (String(s ?? '').match(/\d[\d,]*(?:\.\d+)?/g) || []);

/** One failed check as a short sentence. say(key, english, vars) translates; name(rule) translates a rule without a sentence. */
export function failText(c, say = inEnglish, name = (rule) => rule) {
  const v = numbers(c.value), l = numbers(c.limit), n = v[0], m = l[0], at = (k, i) => k[i];
  const words = {
    'Floor area ratio': () => n && m && say('fail.far', 'Too much floor area for the plot: FAR {n}, {m} at most', { n, m }),
    'Total built-up area': () => n && m && say('fail.bua', 'Too much built-up area: {n} m², {m} m² at most', { n, m }),
    'Site coverage': () => n && m && say('fail.coverage', 'Covers too much of the plot: {n}%, {m}% at most', { n, m }),
    'Building height': () => n && m && say('fail.height', 'Too high: {n} m, {m} m at most', { n, m }),
    Storeys: () => n && m && say('fail.storeys', 'Too many floors: {n}, {m} at most', { n, m }),
    'Target GFA': () => n && say('fail.target', 'Floor area is {n}% of the target', { n }),
    Setbacks: () => n && say('fail.setbacks', 'Crosses the setback line by {n} m²', { n }),
    'Overlapping volumes': () => n && say('fail.overlap', 'Buildings overlap by {n} m²', { n }),
    'Distance between buildings': () => n && m && say('fail.distance', 'Buildings are {n} m apart, at least {m} m is needed', { n, m }),
    'Parking provided': () => {
      const f = c.facts;
      if (!f || f.levels === null) return say('fail.parking_none', 'No room for the parking it needs');
      if (f.provided < f.required) return say('fail.parking_short', 'Not enough parking: {n} of {m} bays', { n: f.provided, m: f.required });
      return say('fail.parking_deep', 'Parking needs {n} basement levels, {m} at most', { n: f.levels, m: f.max });
    },
    'Corridor width': () => n && m && say('fail.corridor', 'Corridor is {n} m wide, at least {m} m is needed', { n, m }),
    'Travel distance to a stair': () => n && m && say('fail.travel', 'Too far to a stair: {n} m, {m} m at most', { n, m }),
    'Every home has its door on the corridor': () => n && say('fail.no_corridor', 'Homes on a floor without a door to the corridor: {n}', { n }),
    'Dead-end corridor': () => n && m && say('fail.dead_end', 'Dead-end corridor too long: {n} m, {m} m at most', { n, m }),
    'Distance between stairs': () => n && at(v, 1) && say('fail.stairs', 'Stairs too close together: {n} m apart, {m} m needed', { n, m: at(v, 1) }),
    'Every building has a stair core': () => n && say('fail.no_stair', 'Buildings without a stair: {n}', { n }),
    [BEDROOM_RULE]: () => n && at(v, 1) && say('fail.bedrooms', 'Homes with fewer bedrooms than they are sold with: {n} of {m}', { n, m: at(v, 1) }),
    [LEFTOVER_RULE]: () => n && say('fail.leftover', 'Floor space where no home fits: {n} m²', { n }),
    'Residential mix share bounds': () => n && say('fail.mix_share', 'Home types outside the share asked for: {n}', { n }),
    'Residential unit size bounds': () => n && say('fail.mix_size', 'Homes outside the size asked for: {n}', { n }),
    'Column grid within the span limit': () => n && m && say('fail.span', 'Columns too far apart: {n} m, {m} m at most', { n, m }),
    'Columns clear of the homes': () => n && say('fail.columns', 'Columns standing inside homes: {n}', { n }),
    'Cores on the column grid': () => n && at(v, 1) && say('fail.core_grid', 'Stair and lift cores off the column grid: {n} of {m}', { n, m: at(v, 1) }),
    'Tower columns land on the building below': () => say('fail.transfer', 'Columns of an upper building do not stand on columns below'),
    'Cores run through to the ground': () => say('fail.core_ground', 'Stairs and lifts of an upper building do not run down to the ground'),
    'Accessible bays have a clear route to an entrance': () => say('fail.access_route', 'Accessible parking has no clear route to an entrance'),
    'A lift to every floor with homes': () => say('fail.lift', 'Homes on upper floors without a lift'),
  };
  return (Object.hasOwn(words, c.rule) && words[c.rule]()) || say('fail.other', '{rule}: {value}. Needed: {limit}', { rule: name(c.rule), value: c.value, limit: c.limit });
}

/** The sentence with the buildings it is about, unless it names them already. */
const placed = (text, where) => (where && !text.includes(where) ? `${text} (${where})` : text);

/** Every failed check of a design, those that stop it first: [{ rule, group, blocking, text }]. */
export function failedInWords(D, say = inEnglish, name = undefined) {
  const several = (D?.masses || []).length > 1;
  const stop = blockingFails(D), rest = (D?.checks || []).filter((c) => c.status === 'fail' && !stop.includes(c));
  const line = (blocking) => (c) => ({ rule: c.rule, group: c.group, blocking, where: several ? c.where || '' : '', text: placed(failText(c, say, name), several ? c.where : '') });
  return [...stop.map(line(true)), ...rest.map(line(false))];
}
