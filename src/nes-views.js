// Views for the two NES builds that fit smaller flash carts.
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";

// Clustering the tiles is slow, so draw several views at once.
export function renderViews(orbit, count) {
  const views = [];
  let next = 0;
  const work = () =>
    new Promise((done, fail) => {
      const worker = new Worker(new URL("./nesmmc3-view.js", import.meta.url), {
        workerData: { orbit },
      });
      const assign = () => {
        if (next < count) worker.postMessage(next++);
        else worker.terminate().then(done, fail);
      };
      worker.on("error", fail);
      worker.on("message", ({ n, bank, chr }) => {
        views[n] = { bank, chr };
        assign();
      });
      assign();
    });
  const workers = Math.max(1, Math.min(6, availableParallelism() - 1));
  return Promise.all(Array.from({ length: workers }, work)).then(() => views);
}
