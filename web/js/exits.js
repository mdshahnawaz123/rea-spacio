// How many stairs a floor needs for the homes and people on it. IBC 2021: Tables 1006.3.3, 1006.3.4(1) and (2), occupant loads of
// Table 1004.5 (read in official adoptions of the code). Dubai: UAE Fire and Life Safety Code, Table 3.14 and Table 3.24 (read in an
// unofficial copy of the 2017 text). Concept screening: it counts stairs, not their width.

/** m2 of floor for one person (IBC Table 1004.5: homes 200 sq ft, offices 150, shops 60, hotels 200). */
const PER_PERSON = { residential: 18.6, hotel: 18.6, office: 13.9, retail: 5.6 };
export const people = (use, area) => (PER_PERSON[use] && area > 0 ? Math.ceil(area / PER_PERSON[use] - 1e-9) : 0);

/** The one-stair exception for homes: { homes: most homes on a floor, floors | height | area }. */
const ONE_STAIR = { ibc: { homes: 4, floors: 3, clause: 'IBC Table 1006.3.4(1): one stair up to 3 storeys with at most 4 homes a floor and 125 ft (38.1 m) to walk', walk: 38.1 }, dbc: { homes: 4, height: 15, area: 500, clause: 'UAE fire code: one stair only up to 15 m, 500 m² and 4 homes a floor (the cautious reading; 6 with a scissor stair in the 2011 text)' } };
ONE_STAIR.dubai = ONE_STAIR.dbc;

/** { need, people, why } for one floor. `level` counts from the ground (0). */
export function stairsNeeded(preset, { use, homes = 0, area, level = 0, floors = 1, height = 0 }) {
  const one = ONE_STAIR[preset]; if (!one) return null;
  const n = people(use, area); if (!n) return null;
  const many = n > 1000 ? 4 : n > 500 ? 3 : 2;
  if (many > 2) return { need: many, people: n, why: preset === 'ibc' ? 'IBC Table 1006.3.3: 3 exits above 500 people on a floor, 4 above 1,000' : 'UAE fire code Table 3.14: 3 exits above 500 people on a floor, 4 above 1,000' };
  if (use === 'residential') {
    const few = homes <= one.homes && (!one.floors || floors <= one.floors) && (!one.height || height <= one.height) && (!one.area || area <= one.area);
    return { need: few ? 1 : 2, people: n, why: one.clause };
  }
  if (use === 'office' && preset === 'ibc') return { need: (level === 0 && n <= 49) || (level === 1 && n <= 29) ? 1 : 2, people: n, why: 'IBC Table 1006.3.4(2): one exit for at most 49 people on the ground floor and 29 on the next' };
  return { need: 2, people: n, why: preset === 'ibc' ? 'IBC Table 1006.3.3: two exits on every floor' : 'UAE fire code Table 3.14: two exits' };
}

/** With one stair the way to it is shorter: 125 ft in IBC Table 1006.3.4(1). null when the rule set has no such figure. */
export const oneStairWalk = (preset) => ONE_STAIR[preset]?.walk ?? null;

/** The longest walk inside a home, from its front door to the far corner: half the front and the full depth. */
export function insideWalk(mrr) { return Math.max(mrr.w, mrr.d) >= 0 ? Math.min(mrr.w, mrr.d) / 2 + Math.max(mrr.w, mrr.d) : 0; }
