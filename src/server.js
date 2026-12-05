// Server side of memory-graph-3d. Keeps the Supermemory API key off the browser.
// Uses only the global fetch/Request/Response: Node 18+, Bun, Deno, Cloudflare Workers, Next.js route handlers.

const NAMESPACE_PATTERN = /^[a-zA-Z0-9_:-]{1,100}$/;
const DEFAULT_BASE_URL = "https://api.supermemory.ai";

export class MemoryGraphError extends Error {
  /** @param {number} status @param {string} code short, safe-to-show code @param {string} [message] */
  constructor(status, code, message) {
    super(message ?? code);
    this.name = "MemoryGraphError";
    this.status = status;
    this.code = code;
  }
}

function codeForStatus(status) {
  if (status === 400) return "bad_request";
  if (status === 401) return "bad_key";
  if (status === 403) return "namespace_denied";
  if (status === 429) return "rate_limited";
  return "upstream_error";
}

/**
 * Read one namespace's whole graph, following nextCursor.
 * Pass `cursor` to continue from an earlier call; `nextCursor` is set when it stopped at maxPages with more to read.
 * @param {{apiKey:string, namespace:string, baseUrl?:string, limit?:number, maxPages?:number, cursor?:string|null, fetch?:typeof fetch}} options
 * @returns {Promise<{nodes:object[], edges:object[], truncated:boolean, nextCursor:string|null}>}
 */
export async function fetchGraph({
  apiKey,
  namespace,
  baseUrl = DEFAULT_BASE_URL,
  limit = 100,
  maxPages = 400,
  cursor: startCursor = null,
  fetch: fetchImpl = globalThis.fetch,
}) {
  if (!apiKey) throw new MemoryGraphError(500, "missing_key", "SUPERMEMORY_API_KEY is not set on the server");
  if (!NAMESPACE_PATTERN.test(String(namespace ?? ""))) {
    throw new MemoryGraphError(400, "bad_namespace", "Namespace must be 1-100 letters, digits, _ : or -");
  }
  const nodes = [];
  const edges = [];
  let cursor = startCursor || null;
  let truncated = false;
  for (let page = 0; ; page++) {
    if (page >= maxPages) {
      truncated = true;
      break;
    }
    const url = new URL(`/ns/${encodeURIComponent(namespace)}/graph`, baseUrl);
    url.searchParams.set("limit", String(limit));
    if (cursor) url.searchParams.set("cursor", cursor);
    let response;
    for (let attempt = 0; ; attempt++) {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: "{}",
      });
      // A big space is hundreds of pages: wait out a rate limit or a hiccup instead of failing the whole graph.
      if ((response.status !== 429 && response.status < 500) || attempt >= 4) break;
      const asked = Number(response.headers?.get?.("retry-after"));
      const wait = Number.isFinite(asked) && asked > 0 ? Math.min(asked, 15) * 1000 : 500 * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const detail = typeof body?.error === "string" ? body.error : `Supermemory answered ${response.status}`;
      throw new MemoryGraphError(response.status, codeForStatus(response.status), detail);
    }
    const data = await response.json();
    nodes.push(...(data.nodes ?? []));
    edges.push(...(data.edges ?? []));
    cursor = data.nextCursor ?? null;
    if (!cursor) break;
  }
  return { nodes, edges, truncated, nextCursor: truncated ? cursor : null };
}

/** Merge several namespaces into one graph, dropping repeats. */
export async function fetchGraphs({ namespaces, ...options }) {
  const pages = await Promise.all(namespaces.map((namespace) => fetchGraph({ ...options, namespace })));
  const nodes = [];
  const edges = [];
  const seenNodes = new Set();
  const seenEdges = new Set();
  for (const page of pages) {
    for (const node of page.nodes) {
      if (seenNodes.has(node.id)) continue;
      seenNodes.add(node.id);
      nodes.push(node);
    }
    for (const edge of page.edges) {
      const key = `${edge.type}:${edge.source}:${edge.target}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      edges.push(edge);
    }
  }
  return { nodes, edges, truncated: pages.some((p) => p.truncated) };
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

/**
 * Build the POST /api/memory-graph handler.
 *
 * `getNamespaces(request)` is where YOUR app signs the caller in. Return the namespace (or list of
 * namespaces) that this signed-in user may see, or null/empty when they are not signed in.
 * The browser may ask for one of them with a JSON body { "namespace": "..." }; anything outside the
 * list is refused, so a visitor can never read someone else's memories.
 *
 * @param {{
 *   apiKey?: string,
 *   getNamespaces: (request: Request) => string | string[] | null | undefined | Promise<string | string[] | null | undefined>,
 *   baseUrl?: string, limit?: number, maxPages?: number,
 *   cacheSeconds?: number,   // keep a loaded graph this long (default 60); the browser's Refresh button skips it
 *   pagesPerRequest?: number, // set (e.g. 40) to let the browser load a big graph in parts: each request reads at most
 *                             // this many Supermemory pages. Needed on hosts that cap outgoing requests, such as Cloudflare Workers.
 *   onError?: (error: unknown) => void,
 * }} options
 * @returns {(request: Request) => Promise<Response>}
 */
export function createMemoryGraphHandler({ apiKey, getNamespaces, baseUrl, limit, maxPages, cacheSeconds = 60, pagesPerRequest = 0, onError }) {
  if (typeof getNamespaces !== "function") {
    throw new TypeError("createMemoryGraphHandler needs getNamespaces(request): it decides whose memories the caller may see");
  }
  const cache = new Map(); // namespace list -> { at, promise }
  return async function memoryGraphHandler(request) {
    if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
    try {
      const allowedRaw = await getNamespaces(request);
      const allowed = (Array.isArray(allowedRaw) ? allowedRaw : [allowedRaw]).filter(Boolean).map(String);
      if (allowed.length === 0) return json(401, { error: "not_signed_in" });

      const body = await request.json().catch(() => ({}));
      const asked = typeof body?.namespace === "string" && body.namespace ? body.namespace : null;
      if (asked && !allowed.includes(asked)) return json(403, { error: "namespace_denied" });

      const key = apiKey ?? globalThis.process?.env?.SUPERMEMORY_API_KEY;
      const options = { apiKey: key, baseUrl, limit, maxPages };
      // In parts: first the list of namespaces, then one namespace at a time, a few pages per request.
      if (body?.paged === true && pagesPerRequest > 0) {
        if (!asked) return json(200, { paged: true, namespaces: allowed });
        const cursor = typeof body.cursor === "string" && body.cursor.length <= 2000 ? body.cursor : null;
        const part = await fetchGraph({ ...options, namespace: asked, cursor, maxPages: pagesPerRequest });
        return json(200, { paged: true, namespace: asked, nodes: part.nodes, edges: part.edges, nextCursor: part.nextCursor });
      }

      const wanted = asked ? [asked] : allowed;
      const cacheKey = wanted.join(",");
      let entry = cache.get(cacheKey);
      if (!entry || body?.refresh === true || Date.now() - entry.at > cacheSeconds * 1000) {
        const promise = (wanted.length === 1 ? fetchGraph({ ...options, namespace: wanted[0] }) : fetchGraphs({ ...options, namespaces: wanted }))
          .then((graph) => ({ ...graph, asOf: new Date().toISOString() }));
        entry = { at: Date.now(), promise };
        cache.set(cacheKey, entry);
        promise.catch(() => cache.get(cacheKey) === entry && cache.delete(cacheKey));
      }
      const graph = await entry.promise;
      return json(200, { ...graph, namespace: asked, namespaces: allowed });
    } catch (error) {
      onError?.(error);
      if (error instanceof MemoryGraphError) {
        // Only the short code goes to the browser; the detail stays in the server log.
        const status = error.status >= 400 && error.status < 600 ? (error.status === 401 ? 502 : error.status) : 502;
        return json(status, { error: error.code });
      }
      return json(502, { error: "upstream_error" });
    }
  };
}

/** Adapter for Express / plain Node http: app.post('/api/memory-graph', toNodeHandler(handler)) */
export function toNodeHandler(handler) {
  return async function nodeHandler(req, res) {
    const chunks = [];
    if (req.body !== undefined && req.body !== null && typeof req.body === "object" && !req.readable) {
      chunks.push(Buffer.from(JSON.stringify(req.body)));
    } else {
      for await (const chunk of req) chunks.push(chunk);
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
    const origin = `http://${req.headers.host ?? "localhost"}`;
    const request = new Request(new URL(req.url ?? "/", origin), {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
    });
    const response = await handler(request);
    res.statusCode = response.status;
    response.headers.forEach((value, name) => res.setHeader(name, value));
    let body = Buffer.from(await response.arrayBuffer());
    // A full graph can be many megabytes of text; it shrinks about tenfold.
    if (body.length > 4096 && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
      const { gzipSync } = await import("node:zlib");
      body = gzipSync(body, { level: 5 });
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
    }
    res.end(body);
  };
}
