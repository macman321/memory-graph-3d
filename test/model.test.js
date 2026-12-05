import test from "node:test";
import assert from "node:assert/strict";
import { buildModel, normalizeGraph, memoryStatus, versionChain } from "../src/model.js";
import { mockGraph, mockSpaces } from "../src/mock.js";
import { createLayout } from "../src/layout.js";
import { createMemoryGraphHandler, fetchGraph, MemoryGraphError } from "../src/server.js";

const now = Date.parse("2026-12-04T12:00:00Z");
const mem = (id, extra = {}) => ({ kind: "memory", id, memory: id, namespace: "n", isStatic: false, isLatest: true, isForgotten: false, isInference: false, forgetAfter: null, forgetReason: null, version: 1, parentMemoryId: null, rootMemoryId: null, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", ...extra });
const doc = (id) => ({ kind: "document", id, customId: null, title: id, summary: null, type: "text", namespaces: ["n"], createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" });

test("status order: forgotten, expiring, recent, default", () => {
  assert.equal(memoryStatus(mem("a", { isForgotten: true, createdAt: "2026-12-04T11:00:00Z" }), now), "forgotten");
  assert.equal(memoryStatus(mem("a", { forgetAfter: "2026-12-08T00:00:00Z" }), now), "expiring");
  assert.equal(memoryStatus(mem("a", { forgetAfter: "2027-06-01T00:00:00Z" }), now), "default");
  assert.equal(memoryStatus(mem("a", { createdAt: "2026-12-04T01:00:00Z" }), now), "recent");
  assert.equal(memoryStatus(mem("a"), now), "default");
});

test("counts, clusters, update chain and arrow direction", () => {
  const graph = {
    nodes: [doc("d1"), doc("d2"), doc("d3"), mem("m1", { isLatest: false }), mem("m2", { version: 2, parentMemoryId: "m1" }), mem("m3"), mem("m4")],
    edges: [
      { type: "source", source: "d1", target: "m1" },
      { type: "source", source: "d1", target: "m2" },
      { type: "source", source: "d2", target: "m3" },
      { type: "updates", source: "m2", target: "m1" }, // wrong way round on purpose
      { type: "extends", source: "m3", target: "m4" },
      { type: "extends", source: "m4", target: "m3" }, // repeat
      { type: "source", source: "d2", target: "missing" },
    ],
  };
  const model = buildModel(graph, now);
  assert.deepEqual(
    { ...model.stats },
    { memories: 4, documents: 3, connections: 5, source: 3, derives: 0, updates: 1, extends: 1, clusters: 2, updateChain: 2, recent: 0, expiring: 0, forgotten: 0, bridges: 0 },
  );
  const update = model.edges.find((e) => e.type === "updates");
  assert.equal(model.nodes[update.s].id, "m1");
  assert.equal(model.nodes[update.t].id, "m2");
  assert.deepEqual(versionChain(model, model.nodes.findIndex((n) => n.id === "m2")).map((n) => n.id), ["m1", "m2"]);
  assert.equal(versionChain(model, model.nodes.findIndex((n) => n.id === "m3")), null);
});

test("accepts the documents array from @supermemory/memory-graph", () => {
  const docs = [{ id: "d1", title: "T", summary: null, documentType: "text", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", memories: [
    { ...mem("m1"), spaceContainerTag: "n", memoryRelations: {} },
    { ...mem("m2"), memoryRelations: { m1: "updates" } },
  ] }];
  const raw = normalizeGraph(docs);
  assert.equal(raw.nodes.length, 3);
  const model = buildModel(docs, now);
  assert.equal(model.stats.source, 2);
  assert.equal(model.stats.updates, 1);
});

test("mock data builds", () => {
  const model = buildModel(mockGraph({ documents: 50, memories: 40 }));
  assert.equal(model.stats.memories, 40);
  assert.equal(model.stats.documents, 50);
});

test("fetchGraph follows nextCursor and sends the key", async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push([String(url), init.headers.Authorization]);
    const cursor = new URL(url).searchParams.get("cursor");
    return new Response(JSON.stringify(cursor ? { nodes: [doc("d2")], edges: [], nextCursor: null } : { nodes: [doc("d1")], edges: [], nextCursor: "abc" }));
  };
  const graph = await fetchGraph({ apiKey: "k", namespace: "user_1", fetch: fake });
  assert.equal(graph.nodes.length, 2);
  assert.equal(calls[0][0], "https://api.supermemory.ai/ns/user_1/graph?limit=100");
  assert.equal(calls[1][0], "https://api.supermemory.ai/ns/user_1/graph?limit=100&cursor=abc");
  assert.equal(calls[0][1], "Bearer k");
  await assert.rejects(fetchGraph({ apiKey: "k", namespace: "bad name!", fetch: fake }), MemoryGraphError);
});

test("handler refuses signed-out callers and namespaces outside the allowed list", async () => {
  const post = (body) => new Request("http://x/api/memory-graph", { method: "POST", body: JSON.stringify(body) });
  const signedOut = createMemoryGraphHandler({ apiKey: "k", getNamespaces: () => null });
  assert.equal((await signedOut(post({}))).status, 401);
  const handler = createMemoryGraphHandler({ apiKey: "k", getNamespaces: () => ["mine"] });
  const denied = await handler(post({ namespace: "someone_else" }));
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "namespace_denied" });
  assert.equal((await handler(new Request("http://x/api/memory-graph"))).status, 405);
  const noKey = await createMemoryGraphHandler({ apiKey: "", getNamespaces: () => ["mine"] })(post({}));
  assert.deepEqual(await noKey.json(), { error: "missing_key" });
});

test("namespaces become groups and the layout places every node", () => {
  const model = buildModel(mockSpaces({ big: 600, small: 150 }));
  assert.deepEqual(model.groups.map((g) => [g.name, g.count]), [["big", 600], ["small", 150]]);
  assert.equal(model.stats.bridges, 6); // the two namespaces are joined, and that is not counted as a connection
  assert.equal(model.stats.connections, model.edges.length - 6);
  const type = { source: 0, derives: 1, updates: 2, extends: 3 };
  const links = model.edges.filter((e) => e.type !== "bridge");
  const layout = createLayout({
    count: model.nodes.length,
    linkS: Uint32Array.from(links, (e) => e.s),
    linkT: Uint32Array.from(links, (e) => e.t),
    linkType: Uint8Array.from(links, (e) => type[e.type]),
    group: Uint16Array.from(model.nodes, (n) => n.group),
    groupCount: model.groups.length,
    cluster: Uint32Array.from(model.nodes, (n) => n.cluster),
  });
  for (let i = 0; i < 400 && !layout.done; i++) layout.tick();
  assert.ok(layout.done);
  assert.ok(layout.positions.every(Number.isFinite));
  const g = layout.groups;
  assert.ok(Math.hypot(g[4] - g[0], g[5] - g[1], g[6] - g[2]) >= g[3] + g[7]); // lobes do not overlap
});
