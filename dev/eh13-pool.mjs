// Runs test-pilot flights in parallel worker threads (tests and balance reports).
// Each job: {seed, flags, options}; results come back in job order, without input logs.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

const ENGINE = new URL('../src/activities/event-horizon/sim.mjs', import.meta.url);

export async function runPool(jobs, { threads = Math.max(1, availableParallelism() - 1), engine = ENGINE.href, onResult } = {}) {
  const results = new Array(jobs.length);
  let next = 0, done = 0;
  await new Promise((resolve, reject) => {
    if (!jobs.length) return resolve();
    const count = Math.min(threads, jobs.length);
    for (let w = 0; w < count; w++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { engine } });
      const feed = () => { if (next < jobs.length) { const i = next++; worker.postMessage({ i, job: jobs[i] }); } else worker.terminate(); };
      worker.on('message', ({ i, result, error }) => {
        if (error) { reject(new Error(error)); return; }
        results[i] = result; done++;
        if (onResult) onResult(result, i, done);
        if (done === jobs.length) resolve();
        feed();
      });
      worker.on('error', reject);
      worker.once('online', feed);
    }
  });
  return results;
}

if (!isMainThread) {
  const { workerData } = await import('node:worker_threads');
  const engine = await import(workerData.engine);
  const { fly } = await import('./eh13-pilot.mjs');
  parentPort.on('message', ({ i, job }) => {
    try {
      const t0 = performance.now();
      const { inputs, ...result } = fly(engine, job.seed, job.flags, job.options);
      result.ms = performance.now() - t0;
      result.tag = job.tag;
      parentPort.postMessage({ i, result });
    } catch (e) { parentPort.postMessage({ i, error: String(e && e.stack || e) }); }
  });
}
