// Two people changed the same project: their changes are joined. `base` is the project both started from, `mine` what is on this
// screen, `theirs` what was saved by the other person. Lists of things with an id (designs, buildings, streets, trees, comments)
// are joined thing by thing, everything else field by field. Where both changed the same field, mine stays and is reported.
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function same(a, b) {
  if (a === b) return true; if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return a !== a && b !== b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  const A = Object.keys(a).filter((k) => a[k] !== undefined), B = Object.keys(b).filter((k) => b[k] !== undefined); return A.length === B.length && A.every((k) => b[k] !== undefined && same(a[k], b[k]));
}
const byId = (l) => Array.isArray(l) && l.every((v) => isObj(v) && typeof v.id === 'string' && v.id) && new Set(l.map((v) => v.id)).size === l.length;
// fields that only make sense together: when both people changed one of these buildings' groups, one version stays whole
const WHOLE = new Set(['shapes', 'outline', 'pathDefinition', 'corePlan', 'doorPlan', 'modulePlan', 'plot', 'terrain', 'context', 'facade', 'roof', 'points', 'bands', 'ring']);
const OUTLINE = ['shapes', 'outline', 'pathDefinition', 'footprintPreset', 'modulePlan'];

/** { value, clashes: [{ path, name }] }; value shares nothing that is changed later with the three inputs. */
export function mergeProjects(base, mine, theirs) {
  const clashes = [], copy = (v) => (v === undefined ? undefined : structuredClone(v));
  const clash = (path, names) => clashes.push({ path: path.join('.'), name: names.at(-1) || '' });
  function object(b, m, t, path, names) {
    b = isObj(b) ? b : {}; const out = {}, held = new Set(), here = typeof m.name === 'string' && m.name ? [...names, m.name] : names;
    // the outline of a building is several fields that describe one shape: taken from one person as a whole
    if (OUTLINE.some((k) => k in m || k in t || k in b) && ('floors' in m || 'floors' in t)) {
      const moved = (x) => OUTLINE.some((k) => !same(b[k], x[k])), my = moved(m), their = moved(t), from = my ? m : t;
      if (my && their && OUTLINE.some((k) => !same(m[k], t[k]))) clash([...path, 'shapes'], here);
      for (const k of OUTLINE) { held.add(k); if (from[k] !== undefined) out[k] = copy(from[k]); }
    }
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) if (!held.has(k)) { const v = one(b[k], m[k], t[k], [...path, k], here, k); if (v !== undefined) out[k] = v; }
    return out;
  }
  function list(b, m, t, path, names) {
    const B = new Map((byId(b) ? b : []).map((v) => [v.id, v])), M = new Map(m.map((v) => [v.id, v])), T = new Map(t.map((v) => [v.id, v])), out = [];
    const put = (id) => {
      const x = B.get(id), my = M.get(id), their = T.get(id), who = (v) => [...names, v?.name || ''].filter(Boolean);
      if (my && their) out.push(object(x, my, their, [...path, id], names));
      else if (my && (!x || !same(x, my))) { if (x) clash([...path, id], who(my)); out.push(copy(my)); }           // they removed it, I was working on it: it stays
      else if (their && (!x || !same(x, their))) { if (x) clash([...path, id], who(their)); out.push(copy(their)); }
    };
    // my order, with what the other person added put after its neighbour
    const order = m.map((v) => v.id); t.forEach((v, i) => { if (!order.includes(v.id)) { const before = t.slice(0, i).reverse().find((q) => order.includes(q.id)); order.splice(before ? order.indexOf(before.id) + 1 : 0, 0, v.id); } });
    order.forEach(put); return out;
  }
  function one(b, m, t, path, names, key) {
    if (same(m, t) || same(b, t)) return copy(m); if (same(b, m)) return copy(t);
    if (WHOLE.has(key)) { clash(path, names); return copy(m ?? t); }
    if (isObj(m) && isObj(t)) return object(b, m, t, path, names);
    if (byId(m) && byId(t) && (b === undefined || byId(b)) && (m.length || t.length)) return list(b, m, t, path, names);
    clash(path, names); return copy(m);
  }
  return { value: object(base, mine, theirs, [], []), clashes: clashes.filter((c) => !['thumb', 'activeAlt', 'updated'].includes(c.path)) };
}

/** Designs and buildings that would point at something that is gone after a merge are put right. */
export function tidyMerged(p) {
  const alts = p.alternatives || []; if (p.activeAlt && !alts.some((a) => a.id === p.activeAlt)) p.activeAlt = alts[0]?.id || null;
  for (const a of alts) { const ids = new Set((a.masses || []).map((m) => m.id)); for (const m of a.masses || []) for (const k of ['homeOf', 'parentId', 'on']) if (typeof m[k] === 'string' && !ids.has(m[k])) delete m[k]; if (Array.isArray(a.buildingGroups)) a.buildingGroups = a.buildingGroups.map((g) => ({ ...g, members: (g.members || []).filter((id) => ids.has(id)) })).filter((g) => g.members.length >= 2); if (Array.isArray(a.buildingArrays)) a.buildingArrays = a.buildingArrays.filter((g) => ids.has(g.sourceId)); }
  return p;
}
