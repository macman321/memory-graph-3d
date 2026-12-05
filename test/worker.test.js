// The Cloudflare Worker, run in Node with a made-up signing key: sign-in checks, loading in parts, edge cache.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloud/src/worker.js";

test("Worker: only a valid Access token for an allowed email gets data", async (t) => {
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
  const b64 = (x) => Buffer.from(x).toString("base64url");
  const token = async (claims, key = privateKey) => {
    const head = b64(JSON.stringify({ alg: "RS256", kid: "k1" })), body = b64(JSON.stringify(claims));
    return `${head}.${body}.${b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${body}`))))}`;
  };
  let upstream = 0;
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; delete globalThis.caches; });
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (url.includes("/cdn-cgi/access/certs")) return Response.json({ keys: [jwk] });
    upstream++;
    const cursor = new URL(url).searchParams.get("cursor");
    const page = cursor ? Number(cursor) : 0;
    return Response.json({ nodes: [{ kind: "memory", id: `m${page}`, namespace: "a" }], edges: [], nextCursor: page < 99 ? String(page + 1) : null });
  };
  const store = new Map();
  globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => void store.set(r.url, res) } };
  const env = { ACCESS_TEAM_DOMAIN: "team.example", ACCESS_AUD: "aud1", ALLOWED_EMAILS: "ok@example.com", SUPERMEMORY_NAMESPACES: "a,b", SUPERMEMORY_API_KEY: "k", ASSETS: { fetch: async () => new Response("page") } };
  const ctx = { waitUntil: (p) => p };
  const now = Math.floor(Date.now() / 1000);
  const good = { aud: ["aud1"], iss: "https://team.example", exp: now + 600, email: "ok@example.com" };
  const call = async (jwt, body, headers = {}) => {
    const r = await worker.fetch(new Request("https://memory.example/api/memory-graph", { method: "POST", headers: { "content-type": "application/json", ...(jwt ? { "cf-access-jwt-assertion": jwt } : {}), ...headers }, body: JSON.stringify(body) }), env, ctx);
    return [r.status, await r.json()];
  };
  const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const out = {};
  out.noToken = (await call(null, {}))[0];
  out.forgedSignature = (await call(await token(good, other.privateKey), {}))[0];
  out.wrongAud = (await call(await token({ ...good, aud: ["x"] }), {}))[0];
  out.expired = (await call(await token({ ...good, exp: now - 5 }), {}))[0];
  out.emailNotAllowed = (await call(await token({ ...good, email: "no@example.com" }), {}))[0];
  const jwt = await token(good);
  out.otherSite = (await call(jwt, { paged: true }, { origin: "https://evil.example" }))[0];
  const first = await call(jwt, { paged: true });
  out.list = first[1].namespaces?.join(",");
  out.namespaceOutsideList = (await call(jwt, { paged: true, namespace: "zzz" }))[0];
  const part1 = await call(jwt, { paged: true, namespace: "a" });
  out.part1 = [part1[0], part1[1].nodes.length, part1[1].nextCursor, upstream];
  const part2 = await call(jwt, { paged: true, namespace: "a", cursor: part1[1].nextCursor });
  const part3 = await call(jwt, { paged: true, namespace: "a", cursor: part2[1].nextCursor });
  out.total = part1[1].nodes.length + part2[1].nodes.length + part3[1].nodes.length;
  out.lastCursor = part3[1].nextCursor;
  const before = upstream;
  await call(jwt, { paged: true, namespace: "a" });
  out.secondLoadFromCache = upstream === before;
  await call(jwt, { paged: true, namespace: "a", refresh: true });
  out.refreshReadsAgain = upstream === before + 40;
  assert.deepEqual(out, {
      noToken: 401, forgedSignature: 401, wrongAud: 401, expired: 401, emailNotAllowed: 401, otherSite: 403,
      list: "a,b", namespaceOutsideList: 403, part1: [200, 40, "40", 40], total: 100, lastCursor: null,
      secondLoadFromCache: true, refreshReadsAgain: true,
    });
});
