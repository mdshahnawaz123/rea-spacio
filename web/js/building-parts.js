// A building that was cut into floor ranges (by a setback, or by "Split building") is still one building to the person who drew it.
import * as P from './poly.js';
import { buildingGroup } from './building-groups.js';
import { massTop } from './model.js';

const on = (up, low) => Math.abs((up.base || 0) - massTop(low)) < 0.06 && P.regionArea(P.intersect(up.shapes, low.shapes)) > 0.5 * Math.min(P.regionArea(up.shapes), P.regionArea(low.shapes));
/** The parts of the building that m belongs to, from the ground up: members of its group that stand on each other. */
export function partsOf(alternative, m) {
  const g = alternative && buildingGroup(alternative, m.id); if (!g) return [m];
  const rest = alternative.masses.filter((q) => g.members.includes(q.id) && q !== m), out = [m];
  for (let i = 0; i < out.length; i++) for (const q of rest.slice()) if (on(q, out[i]) || on(out[i], q)) { out.push(q); rest.splice(rest.indexOf(q), 1); }
  return out.sort((a, b) => (a.base || 0) - (b.base || 0));
}

const RANGE = / · (?:Floors? (\d+)(?: to (\d+))?|L(\d+)[–-](\d+))$/;
/** Names of the parts of a cut building: "Tower · Floors 8 to 10", counted from the ground floor as 1. A part that is cut again goes on counting. */
export function floorNames(name, counts) {
  const old = String(name || 'Building').match(RANGE), base = String(name || 'Building').replace(RANGE, ''); let at = old ? (old[1] ? Number(old[1]) : Number(old[3]) + 1) : 1;
  return counts.map((n) => { const from = at; at += n; return `${base} · ${n > 1 ? `Floors ${from} to ${from + n - 1}` : `Floor ${from}`}`; });
}
export const baseName = (name) => String(name || 'Building').replace(RANGE, '');
