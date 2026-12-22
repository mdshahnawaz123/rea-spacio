// Background thread for design-jobs.js. A classic worker, so that the geometry library (a plain script) loads first.
importScripts('/vendor/clipper.js');
const jobs = import('./design-jobs.js');
self.onmessage = async ({ data: { id, job } }) => {
  try {
    const { doJob } = await jobs;
    self.postMessage({ id, result: doJob(job, (n, of) => self.postMessage({ id, progress: [n, of] })) });
  } catch (e) { self.postMessage({ id, error: e?.message || String(e) }); }
};
