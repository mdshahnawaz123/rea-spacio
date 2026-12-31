// A viewer's page: what counts as a change of the project, putting it back without breaking open windows, and the list of tools that stay.
import assert from 'node:assert/strict';
import { content, isMember, isViewer, mountViewOnly, putBack, VIEW_TOOLS } from '../web/js/view-only.js';
import { GROUPS, MAIN } from '../web/js/tools-menu.js';
import { endedKind } from '../web/js/access-state.js';

const project = () => ({ name: 'Tower', activeAlt: 'a', brief: { far: 3 }, site: { plot: [[0, 0], [9, 0], [9, 9]] }, alternatives: [{ id: 'a', name: 'A', masses: [{ id: 'm', floors: 5 }] }, { id: 'b', name: 'B', masses: [] }] });
const said = [], S = { role: 'viewer', project: project() }, v = mountViewOnly({ S, toast: (t) => said.push(t) }); v.keep();
const whole = S.project, mass = S.project.alternatives[0].masses[0], brief = S.project.brief;
assert.equal(v.guard(), false); assert.equal(said.length, 0);
S.project.activeAlt = 'b'; S.project.thumb = 'x'; S.project.display = { area_unit: 'sqft' }; S.project.alternatives[0].thumb = 'y'; assert.equal(v.guard(), false, 'opening another design, pictures and units are looking');
mass.floors = 40; brief.far = 9; S.project.site.plot.pop(); S.project.alternatives.push({ id: 'z', masses: [] }); S.project.extra = 1;
assert.equal(v.guard(), true); assert.deepEqual([mass.floors, brief.far, S.project.site.plot.length, S.project.alternatives.length, 'extra' in S.project], [5, 3, 3, 2, false]);
assert.ok(S.project === whole && S.project.alternatives[0].masses[0] === mass, 'open windows keep the very objects they hold'); assert.equal(S.project.activeAlt, 'b'); assert.equal(S.project.alternatives[0].thumb, 'y');
S.project.name = 'Mine'; v.guard(); assert.equal(said.length, 1, 'said once, not at every key'); assert.equal(S.project.name, 'Tower');
S.project.alternatives.splice(1, 1); v.guard(); assert.equal(S.project.alternatives.length, 2);
assert.deepEqual(putBack({ a: [1, 2, 3], b: 1 }, { a: { c: 1 }, d: null }), { a: { c: 1 }, d: null });
assert.notEqual(content(project()), content({ ...project(), name: 'x' }));

const e = { role: 'editor', project: project() }, w = mountViewOnly({ S: e, toast: () => assert.fail() }); w.keep(); e.project.name = 'x'; assert.equal(w.guard(), false, 'an editor is never put back');
assert.deepEqual([undefined, 'owner', 'editor', 'viewer'].map((role) => [isMember({ role }), isViewer({ role }), endedKind({ hosted: true, role: role || 'owner' })]), [[false, false, 'own'], [false, false, 'own'], [true, false, 'member'], [true, true, 'member']]);

const rows = new Set([...MAIN.map((m) => m.id), ...GROUPS.flatMap((g) => g[2]).map((r) => r.main || r.id || r.sel)]);
for (const k of VIEW_TOOLS) assert.ok(rows.has(k), `${k} is no tool of the list`);
console.log('view only: changes put back in place, looking stays free, every tool of the list exists');
