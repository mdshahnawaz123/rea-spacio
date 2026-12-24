// The slow pieces of work (Generate, Quick start, and the figures of every option for Money and Compare) run in a
// background worker, so the page stays responsive. The same function runs in the page if a worker cannot be used,
// so the results are the same either way.
import { generateAll, selectThreeConcepts } from './generate.js';
import { computeDesign, settleBases } from './metrics.js';
import { startFacades } from './facade-marks.js';
import { makeOptions, readyFigures, whatStops } from './quick-options.js';
import { optimizeMassing } from './massing-optimizer.js';
import { findOptions } from './option-finder.js';

export async function doJob(job, progress = () => {}) {
  if (job.type === 'quick') return makeOptions(job.project, job.build, progress);
  if (job.type === 'optimize') return optimizeMassing(job.project, job.ctx, job.weights);
  if (job.type === 'find') return findOptions(job, progress);
  if (job.type === 'quick-why') return whatStops(job.project, job.build, job.options);
  if (job.type === 'figures') return job.alts.map((alt, i) => { progress(i + 1, job.alts.length); return computeDesign(job.project, alt, {}); });
  const { kinds, ctx, project, analysis } = job;
  // progress(i, of, name): the form being measured; with a fourth argument, a design whose figures are final
  const opts = kinds === 'three' ? selectThreeConcepts(generateAll(ctx), { ...ctx, project }, progress, (n, of, o) => progress(n, of, o.name, readyFigures(o))) : generateAll(ctx, kinds);
  const designs = opts.map((o, i) => {
    if (kinds !== 'three') progress(i, opts.length, o.name);
    settleBases(o.masses); startFacades(o.masses);
    if (kinds !== 'three' || !o.D) o.D = computeDesign(project, { masses: o.masses });
    return computeDesign(project, { ...o, masses: o.masses }, analysis);     // as the view shows it
  });
  return { opts, designs };
}

let worker = null, idle = null, last = 0;
const waiting = new Map();
function stop(error) {
  worker?.terminate(); worker = null; clearTimeout(idle);
  for (const w of waiting.values()) w.reject(error);
  waiting.clear();
}
/** The error of a job that was cancelled through its signal. */
export const cancelled = (e) => e?.name === 'AbortError';
const abortError = () => new DOMException('Cancelled', 'AbortError');
/** A calculation cannot be interrupted from outside, so the worker is ended; other jobs that waited in it start again in a new one. */
function cancel(id) {
  const w = waiting.get(id);
  if (!w) return;
  waiting.delete(id); w.reject(abortError());
  worker?.terminate(); worker = null; clearTimeout(idle);
  const rest = [...waiting.values()]; waiting.clear();
  for (const o of rest) inWorker(o.job, o.progress, o.signal).then(o.resolve, o.reject);
}
function inWorker(job, progress, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    if (!worker) {
      worker = new Worker('/js/design-worker.js');
      worker.onerror = (e) => { e.preventDefault(); stop(new Error(e.message || 'The background worker stopped.')); };
      worker.onmessage = ({ data }) => {
        const w = waiting.get(data.id);
        if (!w) return;
        if (data.progress) return w.progress?.(...data.progress);
        waiting.delete(data.id);
        if (data.error) w.reject(new Error(data.error)); else w.resolve(data.result);
        if (!waiting.size) idle = setTimeout(() => stop(), 120000);      // give the memory back
      };
    }
    clearTimeout(idle);
    const id = ++last;
    waiting.set(id, { resolve, reject, progress, job, signal });
    signal?.addEventListener('abort', () => cancel(id), { once: true });
    try { worker.postMessage({ id, job }); } catch (e) { waiting.delete(id); reject(e); }
  });
}

/** Runs a job in the background worker. `signal` (of an AbortController) stops it at once; the promise then fails with an error that `cancelled` knows. */
export async function runJob(job, progress, { signal } = {}) {
  try { return await inWorker(job, progress, signal); }
  catch (e) { if (cancelled(e)) throw e; console.warn('Working in the page instead:', e.message); return doJob(structuredClone(job), progress); }
}

/**
 * The option finder has a worker of its own, so it can be stopped at once without touching other work, and other work does
 * not wait for it. The worker is kept between searches (it remembers the plans it has drawn). Returns { done, stop }.
 */
let finder = null, finderIdle = null;
export function runFinder(job, tell) {
  let halted = false, settle;
  clearTimeout(finderIdle);
  const rest = () => { finderIdle = setTimeout(() => { finder?.terminate(); finder = null; }, 120000); };
  const inPage = () => findOptions(structuredClone(job), tell, () => halted);
  const done = new Promise((resolve, reject) => {
    settle = resolve;
    let heard = false;
    try { finder ||= new Worker('/js/design-worker.js'); } catch { resolve(inPage()); return; }
    finder.onmessage = ({ data }) => {
      if (halted || data.id !== job.id) return;
      heard = true;
      if (data.progress) tell(...data.progress);
      else { rest(); if (data.error) reject(new Error(data.error)); else resolve(data.result); }
    };
    finder.onerror = (e) => { e.preventDefault(); finder?.terminate(); finder = null; if (halted) return; if (heard) reject(new Error(e.message || 'The background worker stopped.')); else resolve(inPage()); };
    finder.postMessage({ id: job.id, job: { ...job, type: 'find' } });
  });
  return { done, stop() { if (halted) return; halted = true; finder?.terminate(); finder = null; settle(null); } };
}
