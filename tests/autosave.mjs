import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// Execute the application's actual save function with a deliberately delayed API.
const source = fs.readFileSync(new URL('../web/js/app.js', import.meta.url), 'utf8');
const saveSource = source.slice(source.indexOf('async function save(force)'), source.indexOf('const thumbSoon'));
for (const editDuringSave of [false, true]) {
  let resolveRequest, scheduled = 0, label;
  const context = vm.createContext({
    S: { dirty: true, saving: false, revision: 1, version: 1, id: 'test', project: {} },
    ME: { id: 'test', name: 'Test' },
    api: () => new Promise((resolve) => { resolveRequest = resolve; }),
    setSave: (s) => { label = s; },
    saveSoon: () => { scheduled++; },
  });
  vm.runInContext(saveSource, context);
  const pending = vm.runInContext('save()', context);
  if (editDuringSave) context.S.revision++;
  resolveRequest({ version: 2 });
  await pending;
  assert.equal(context.S.dirty, editDuringSave);
  assert.equal(context.S.saving, false);
  assert.equal(label, editDuringSave ? 'Unsaved…' : 'Saved');
  assert.equal(scheduled, editDuringSave ? 1 : 0);
}
console.log('Autosave preserves edits made while an earlier save is in flight.');
