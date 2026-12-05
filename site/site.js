// The public demo: sample data made in the browser. No server, no key, no real memories.
import { mockGraph, mockSpaces } from "./mock.js";

const view = new URLSearchParams(location.search).get("view") ?? "agents";
for (const link of document.querySelectorAll("nav a[data-view]")) {
  if (link.dataset.view === view) link.setAttribute("aria-current", "page");
}
await customElements.whenDefined("memory-graph-3d");
const graph = document.getElementById("graph");
graph.data =
  view === "one" ? mockGraph({ documents: 2492, memories: 1508 })
  : view === "big" ? mockSpaces({ main: 15227, atlas: 2587, birch: 2306, cedar: 2203, delta: 2126, ember: 2022, flint: 431 })
  : mockSpaces({ main: 3600, atlas: 1300, birch: 1100, cedar: 1000, delta: 900, ember: 800, flint: 400 });
window.graph = graph;
