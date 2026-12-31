// A copy of a design keeps everything that belongs to it: streets, landscape, phases, building groups and the rest.
/** Ids of the old buildings become those of the new ones, wherever they stand (also in keys such as "id|3|A1"). */
export function withNewIds(value, ids) {
  const id = (s) => { if (ids.has(s)) return ids.get(s); const i = s.indexOf('|'); return i > 0 && ids.has(s.slice(0, i)) ? ids.get(s.slice(0, i)) + s.slice(i) : s; };
  if (typeof value === 'string') return id(value);
  if (Array.isArray(value)) return value.map((v) => withNewIds(v, ids));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [id(k), withNewIds(v, ids)]));
  return value;
}
/** Not copied: what names the design, its buildings (copied already), and what is worked out from it. */
const OWN = new Set(['id', 'name', 'created', 'masses', 'from', 'quick', 'kpi', 'thumb', 'thumbKey', 'viewLevels']);
export function carryOver(from, to) {
  if (!from || !to) return to;
  const ids = new Map(from.masses.map((m, i) => [m.id, to.masses[i]?.id]).filter(([, v]) => v));
  for (const [k, v] of Object.entries(from)) if (!OWN.has(k) && v !== undefined) to[k] = withNewIds(structuredClone(v), ids);
  return to;
}
/** "Design 1 copy", then "Design 1 copy 2", "Design 1 copy 3": a copy of a copy goes on counting. */
export function copyName(name, taken) {
  const used = new Set(taken), base = String(name).replace(/ copy( \d+)?$/, ''); let out = `${base} copy`;
  for (let i = 2; used.has(out); i++) out = `${base} copy ${i}`; return out;
}
export function freeName(taken, word = 'Design') { const used = new Set(taken); let i = used.size + 1; while (used.has(`${word} ${i}`)) i++; return `${word} ${i}`; }
