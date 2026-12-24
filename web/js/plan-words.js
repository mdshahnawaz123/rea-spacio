// Plain sentences for what a house or office plan could not do. English here; the page translates them by key (plan-panel.js).
const n1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
export const HOUSE_WHY = {
  outline: 'No room plan: the outline is not a rectangle.',
  one_floor: 'No room plan: these plans need a ground floor and at least one floor above.',
  narrow: 'No room plan: the house is {w} m wide and these plans need {least} m.',
  shallow: 'No room plan: the house is {w} m deep and these plans need {least} m.',
  wide: 'No room plan: the house is {w} m wide; over {most} m it needs wings or a court.',
  deep: 'No room plan: the house is {w} m deep; over {most} m it needs a court for daylight.',
  stepped: 'No room plan: with the upper floors {step} m back on every side the house has to be {w} m wide.',
  rooms: 'No room plan fits: {text}.',
};
export const HOUSE_MISSING = {
  beds: 'Only {n} of {m} bedrooms fit. A wider house or one more floor holds the rest.',
  maid: "No maid's room: the house is too narrow for one with a window.",
  garage: 'No garage inside: it needs a house at least 14.5 m wide. The cars stand under a shade in front.',
  garage2: 'Only one car fits in the garage.',
  driver: "No driver's room: it needs a side of its own, in a house at least 14.5 m wide and without a garage there.",
  one_kitchen: 'One kitchen only: there is no width for a show kitchen.',
  shared_bath: 'Two bedrooms share a bath.',
};
export const OFFICE_WHY = {
  outline: 'No office plan: the floor is not close to a rectangle. The general plan is shown and its net area still counts the toilets.',
  no_core: 'No office plan: the floor is too small or too narrow for a core with stairs, lifts and toilets.',
  no_central: 'A central core leaves too little floor around it here. Choose another place for the core.',
  no_side: 'A side core does not fit this floor. Choose another place for the core.',
  no_ends: 'Two end cores need a straight building at least 30 m long. Choose another place for the core.',
  given_core: 'No office plan: this floor keeps the cores it is given, from the building above or a plan made by hand. The general plan is shown and its net area still counts the toilets.',
};
export const fill = (text, v = {}) => String(text || '').replace(/\{(\w+)\}/g, (_, k) => (typeof v[k] === 'number' ? (Number.isInteger(v[k]) ? v[k] : n1(v[k])) : v[k] ?? ''));
export const houseWhy = (plan) => fill(HOUSE_WHY[plan.why] || HOUSE_WHY.rooms, plan.v);
export const houseMissing = (plan) => plan.missing.map((k) => fill(HOUSE_MISSING[k], { n: plan.all, m: plan.asked }));
export const officeWhy = (why) => OFFICE_WHY[why] || OFFICE_WHY.outline;
