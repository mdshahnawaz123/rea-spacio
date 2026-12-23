// The slow pieces of work (Generate, Quick start, and the figures of every option for Money and Compare) run in a
// background worker, so the page stays responsive. The same function runs in the page if a worker cannot be used,
// so the results are the same either way.
import { generateAll, selectThreeConcepts } from './generate.js';
import { computeDesign, settleBases } from './metrics.js';
import { makeOptions, whatStops } from './quick-options.js';
import { optimizeMassing } from './massing-optimizer.js';

export async function doJob(job, progress = () => {}) {
  if (job.type === 'quick') return makeOptions(job.project, job.build, progress);
  if (job.type === 'optimize') return optimizeMassing(job.project, job.ctx, job.weights);
  if (job.type === 'quick-why') return whatStops(job.project, job.build, job.options);
  if (job.type === 'figures') return job.alts.map((alt, i) => { progress(i + 1, job.alts.length); return computeDesign(job.project, alt, {}); });
  const { kinds, ctx, project, analysis } = job;
  const opts = kinds === 'three' ? selectThreeConcepts(generateAll(ctx), { ...ctx, project }) : generateAll(ctx, kinds);
  const designs = opts.map((o, i) => {
    progress(i + 1, opts.length);
    settleBases(o.masses);
    o.D = computeDesign(project, { masses: o.masses });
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
function inWorker(job, progress) {
  return new Promise((resolve, reject) => {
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
    waiting.set(id, { resolve, reject, progress });
    try { worker.postMessage({ id, job }); } catch (e) { waiting.delete(id); reject(e); }
  });
}

export async function runJob(job, progress) {
  try { return await inWorker(job, progress); }
  catch (e) { console.warn('Working in the page instead:', e.message); return doJob(structuredClone(job), progress); }
}
