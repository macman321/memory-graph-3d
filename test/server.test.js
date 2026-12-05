import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryGraphHandler } from "../src/server.js";

// A pretend Supermemory with 100 pages of one memory each.
function upstream(calls) {
  return async (url, init) => {
    calls.push({ url: String(url), auth: init.headers.Authorization });
    const page = Number(new URL(url).searchParams.get("cursor") ?? 0);
    return Response.json({ nodes: [{ kind: "memory", id: `m${page}` }], edges: [], nextCursor: page < 99 ? String(page + 1) : null });
  };
}
const post = (body) => new Request("https://site.example/api/memory-graph", { method: "POST", body: JSON.stringify(body) });

test("loading in parts: namespace list first, then a few pages per request, never outside the allowed list", async (t) => {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = upstream(calls);
  t.after(() => (globalThis.fetch = real));
  const handler = createMemoryGraphHandler({ apiKey: "secret-key", pagesPerRequest: 40, getNamespaces: () => ["a", "b"] });

  const list = await (await handler(post({ paged: true }))).json();
  assert.deepEqual(list, { paged: true, namespaces: ["a", "b"] });
  assert.equal(calls.length, 0, "listing namespaces reads nothing from Supermemory");

  let cursor;
  let total = 0;
  let requests = 0;
  do {
    const response = await handler(post({ paged: true, namespace: "a", ...(cursor ? { cursor } : {}) }));
    const text = await response.text();
    assert.equal(response.status, 200);
    assert.ok(!text.includes("secret-key"), "the key is never in a response");
    const part = JSON.parse(text);
    total += part.nodes.length;
    cursor = part.nextCursor;
    requests++;
  } while (cursor);
  assert.equal(total, 100);
  assert.equal(requests, 3);
  assert.ok(calls.every((c) => c.auth === "Bearer secret-key" && c.url.includes("/ns/a/graph")));

  assert.equal((await handler(post({ paged: true, namespace: "someone_else" }))).status, 403);
  assert.equal(calls.filter((c) => c.url.includes("someone_else")).length, 0);
});

test("nobody signed in: 401 and nothing is read", async (t) => {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = upstream(calls);
  t.after(() => (globalThis.fetch = real));
  const handler = createMemoryGraphHandler({ apiKey: "k", pagesPerRequest: 40, getNamespaces: () => null });
  for (const body of [{}, { paged: true }, { paged: true, namespace: "a" }, { namespace: "a" }]) {
    const response = await handler(post(body));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "not_signed_in" });
  }
  assert.equal(calls.length, 0);
});

test("a handler cannot be created without a sign-in check", () => {
  assert.throws(() => createMemoryGraphHandler({ apiKey: "k" }), /getNamespaces/);
});
