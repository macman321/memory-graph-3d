// Runs the layout off the main thread. Built to a string and inlined into the bundle (see scripts/build.mjs).
import { createLayout } from "./layout.js";

let layout = null;
let timer = 0;

function post() {
  const positions = layout.positions.slice();
  const groups = layout.groups.slice();
  self.postMessage({ positions, groups, done: layout.done }, [positions.buffer, groups.buffer]);
}

function run() {
  const until = performance.now() + 32;
  while (!layout.done) {
    layout.tick();
    if (performance.now() >= until) break;
  }
  post();
  if (!layout.done) timer = setTimeout(run, 0);
}

self.onmessage = (event) => {
  clearTimeout(timer);
  if (event.data?.type !== "start") return;
  layout = createLayout(event.data.spec);
  post();
  if (!layout.done) timer = setTimeout(run, 0);
};
