# Server route examples

Every example does the same three things: check who is signed in, decide which namespaces they may see, and
call Supermemory with the key from the server environment. Replace the `getSession` / `auth` lines with the
project's real sign-in check.

## Next.js (App Router) — `app/api/memory-graph/route.js`

```js
import { createMemoryGraphHandler } from "@/lib/memory-graph-server";
import { auth } from "@/auth"; // the project's own session helper

export const POST = createMemoryGraphHandler({
  apiKey: process.env.SUPERMEMORY_API_KEY,
  getNamespaces: async () => {
    const session = await auth();
    return session?.user?.id ? `user_${session.user.id}` : null; // null = 401
  },
});
```

## Express — `server.js`

```js
import { createMemoryGraphHandler, toNodeHandler } from "./memory-graph-server.js";

app.post("/api/memory-graph", toNodeHandler(createMemoryGraphHandler({
  apiKey: process.env.SUPERMEMORY_API_KEY,
  // toNodeHandler passes the cookies and headers through; read the session from them.
  getNamespaces: (request) => namespacesForCookie(request.headers.get("cookie")),
})));
```

## Cloudflare Workers / Hono

```js
import { createMemoryGraphHandler } from "./memory-graph-server.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/memory-graph") {
      return createMemoryGraphHandler({
        apiKey: env.SUPERMEMORY_API_KEY, // set with: wrangler secret put SUPERMEMORY_API_KEY
        pagesPerRequest: 40, // Workers cap outgoing requests: the browser loads a big graph in parts
        // Your sign-in check. Behind Cloudflare Access, verify the Cf-Access-Jwt-Assertion token first
        // (do not trust the email header alone) and turn workers.dev off so Access cannot be bypassed.
        getNamespaces: async (req) => namespaceFor(await verifiedEmail(req, env)),
      })(request);
    }
    return env.ASSETS.fetch(request);
  },
};
```

With Hono: `app.post("/api/memory-graph", (c) => handler(c.req.raw))`.

A complete, private Worker with the Access token check, an email allow-list, security headers and an edge cache
is in the repository under `cloud/` (https://github.com/macman321/memory-graph-3d/tree/main/cloud).

## Python (FastAPI)

No helper file needed; this is the whole route.

```python
import os, re, httpx
from fastapi import Depends, HTTPException

@app.post("/api/memory-graph")
async def memory_graph(user = Depends(current_user)):  # the project's own sign-in dependency
    namespace = f"user_{user.id}"
    if not re.fullmatch(r"[a-zA-Z0-9_:-]{1,100}", namespace):
        raise HTTPException(400, "bad_namespace")
    nodes, edges, cursor = [], [], None
    async with httpx.AsyncClient(timeout=30) as client:
        for _ in range(60):
            params = {"limit": 100, **({"cursor": cursor} if cursor else {})}
            r = await client.post(
                f"https://api.supermemory.ai/ns/{namespace}/graph", params=params, json={},
                headers={"Authorization": f"Bearer {os.environ['SUPERMEMORY_API_KEY']}"},
            )
            if r.status_code != 200:
                raise HTTPException(502, "upstream_error")  # log r.text on the server, never send it on
            page = r.json()
            nodes += page["nodes"]; edges += page["edges"]; cursor = page.get("nextCursor")
            if not cursor:
                break
    return {"nodes": nodes, "edges": edges}
```

## Several namespaces

Return a list from `getNamespaces` and the helper merges them; the element then shows a namespace picker
("All namespaces" plus each one). The browser can only ever ask for a namespace that is on that list.

## Error codes the route sends to the browser

`not_signed_in` (401), `namespace_denied` (403), `rate_limited` (429), `missing_key`, `bad_key`,
`upstream_error`. The element turns each into a plain message with a "Try again" button. Supermemory's own error
text is never sent to the browser; pass `onError: (e) => console.error(e)` to log it on the server.
