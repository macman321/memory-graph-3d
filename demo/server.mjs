// Local demo. With SUPERMEMORY_API_KEY set it shows your real graph; without it, sample data.
//   SUPERMEMORY_API_KEY=... SUPERMEMORY_NAMESPACES=user_alex,work npm run dev
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createMemoryGraphHandler, toNodeHandler } from "../src/server.js";
import { mockGraph, mockSpaces } from "../src/mock.js";
import { createActivityHandler } from "../src/activity.js";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
// Optional: keep SUPERMEMORY_API_KEY and SUPERMEMORY_NAMESPACES in a .env file here (it is git-ignored) instead of typing them.
try {
  process.loadEnvFile(join(root, ".env"));
} catch {
  // no .env file
}
const port = Number(process.env.PORT ?? 4173);
const live = Boolean(process.env.SUPERMEMORY_API_KEY);
const namespaces = (process.env.SUPERMEMORY_NAMESPACES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json" };

// This demo runs on your own machine only, so "who is signed in" is simply the namespaces you listed.
const graph = toNodeHandler(createMemoryGraphHandler({ pagesPerRequest: 40, getNamespaces: () => namespaces, onError: (e) => console.error("[memory-graph]", e) }));

// This computer's CPU and GPU load drive the signals.
const activity = toNodeHandler(createActivityHandler());

// Sample graph with several namespaces: ?size=agents, or ?spaces=name:count,name:count
const agents = { main: 15227, atlas: 2587, birch: 2306, cedar: 2203, delta: 2126, ember: 2022, flint: 431 };
const samples = new Map();
function sample(url) {
  const key = url.search;
  if (samples.has(key)) return samples.get(key);
  const size = url.searchParams.get("size");
  const spaces = url.searchParams.get("spaces");
  let graph;
  if (size === "empty") graph = { nodes: [], edges: [] };
  else if (spaces) graph = mockSpaces(Object.fromEntries(spaces.split(",").map((part) => part.split(":")).filter(([name, n]) => /^[\w:-]{1,100}$/.test(name) && Number(n) > 0).map(([name, n]) => [name, Math.min(60000, Number(n))])));
  else if (size === "agents") graph = mockSpaces(agents);
  else graph = mockGraph(sizes[size] ?? sizes.medium);
  const body = gzipSync(JSON.stringify({ ...graph, asOf: new Date().toISOString() }));
  samples.set(key, body);
  return body;
}

const sizes = { small: { documents: 60, memories: 45 }, medium: { documents: 320, memories: 260 }, large: { documents: 2492, memories: 1508 } };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/api/memory-graph") {
      if (live && namespaces.length) return graph(req, res);
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Encoding", "gzip");
      return res.end(sample(url));
    }
    if (url.pathname === "/api/activity") return activity(req, res);
    if (url.pathname === "/api/mode") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ live: live && namespaces.length > 0 }));
    }
    const path = normalize(url.pathname === "/" ? "/demo/index.html" : url.pathname);
    if (!/^\/(demo|dist)\//.test(path)) throw new Error("not found");
    const body = await readFile(join(root, path));
    res.setHeader("Content-Type", types[extname(path)] ?? "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end("Not found");
  }
}).on("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.error(`Port ${port} is already in use, most likely by a demo that is still running.\nStop it with:  lsof -ti :${port} | xargs kill\nor start this one on another port:  PORT=${port + 1} npm run dev`);
  process.exit(1);
}).listen(port, "127.0.0.1", () => console.log(`memory-graph-3d demo: http://localhost:${port}  (${live && namespaces.length ? "live Supermemory data" : "sample data"})`));
