import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// The application's real save() and retry scheduler: a failed save keeps the edits, says "Not saved",
// retries by itself with a growing delay, and starts again from the first delay after a later success.
const source = fs.readFileSync(new URL('../web/js/app.js', import.meta.url), 'utf8');
const from = source.indexOf('async function save(force)');
const to = source.indexOf('const thumbSoon');
const saveSource = source.slice(from, to);
assert.ok(from > 0 && to > from, 'save() and its retry scheduler are in app.js');
assert.ok(saveSource.includes('function scheduleSaveRetry'), 'the extracted code contains the retry scheduler');

const labels = [], toasts = [], timers = [], cleared = [];
let scheduled = 0, calls = 0, mode = 'offline';
const context = vm.createContext({
  S: { dirty: true, saving: false, revision: 1, version: 1, id: 'test', project: {}, conflictActive: false },
  ME: { id: 'test', name: 'Test' },
  api: async () => {
    calls++;
    if (mode === 'offline') { const e = new Error('offline'); e.status = 503; throw e; }
    if (mode === 'conflict') { const e = new Error('conflict'); e.status = 409; e.body = { current: { project: {}, version: 1 } }; throw e; }
    return { version: 2 };
  },
  setSave: (s) => { labels.push(s); },
  saveSoon: () => { scheduled++; },
  toast: (m) => { toasts.push(m); },
  setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
  clearTimeout: (id) => { cleared.push(id); },
});
const tick = () => new Promise((r) => setImmediate(r));
vm.runInContext(saveSource, context);

// 1. First failure: edits stay, state is "Not saved" and one retry is queued for 4 s.
await vm.runInContext('save()', context);
assert.equal(context.S.dirty, true, 'edits are kept after a failed save');
assert.equal(context.S.saving, false);
assert.deepEqual(labels, ['Saving…', 'Not saved']);
assert.deepEqual(toasts, ['offline']);
assert.equal(scheduled, 0, 'the normal debounce is not reused for retries');
assert.equal(timers.length, 1);
assert.equal(timers[0].ms, 4000, 'first retry waits 4 s');

// 2. Server still down: automatic retries back off 8 s, 16 s, then 30 s (cap).
for (const [n, wait] of [[2, 8000], [3, 16000], [4, 30000], [5, 30000]]) {
  timers.shift().fn();
  await tick();
  assert.equal(calls, n);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, wait, `retry ${n} waits ${wait} ms`);
}

// 3. Server back: the pending retry saves the edits and leaves nothing queued.
mode = 'ok';
timers.shift().fn();
await tick();
assert.equal(context.S.dirty, false);
assert.equal(context.S.version, 2);
assert.equal(labels[labels.length - 1], 'Saved');
assert.equal(timers.length, 0, 'no retry is left pending after a success');
assert.equal(scheduled, 0);

// 4. A failure later starts again at 4 s instead of staying at 30 s.
mode = 'offline';
vm.runInContext('S.dirty = true; save()', context);
await tick();
assert.equal(timers.length, 1);
assert.equal(timers[0].ms, 4000, 'delay resets after a successful save');

// 5. A retry that fires while another save is already running does not start a second save.
mode = 'ok';
context.S.saving = true; context.S.dirty = true;
const before = calls;
timers.shift().fn();
await tick();
assert.equal(calls, before, 'no overlapping save');
context.S.saving = false; context.S.dirty = false;

// 6. A save conflict pauses automatic retries instead of hammering the server.
mode = 'conflict';
context.S.dirty = true;
await vm.runInContext('save()', context);
assert.equal(labels[labels.length - 1], 'Conflict');
assert.equal(context.S.conflictActive, true);
assert.equal(timers.length, 0, 'no automatic retry while a conflict is unresolved');
context.S.conflictActive = false;

// 7. resetSaveRetry clears a queued timer and the attempt counter (used when the user clicks "Not saved").
mode = 'offline';
context.S.dirty = true;
await vm.runInContext('save()', context);
const timerId = vm.runInContext('saveRetry.timer', context);
assert.ok(timerId, 'a retry timer is queued');
vm.runInContext('resetSaveRetry()', context);
assert.deepEqual(cleared, [timerId]);
assert.equal(vm.runInContext('saveRetry.timer', context), null);
assert.equal(vm.runInContext('saveRetry.attempts', context), 0);

console.log('autosave-retry: failed saves keep edits, back off, recover and stop on conflict.');
