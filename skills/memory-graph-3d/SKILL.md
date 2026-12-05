---
name: memory-graph-3d
description: Add a 3D Supermemory memory graph to a website or app. Use when the user asks for a memory graph, a 3D memory map, a Supermemory graph, or to "add the memory graph" to a site. Installs one framework-free custom element (<memory-graph-3d>) and a small authenticated server route that keeps the Supermemory API key private. Works with plain HTML, React/Next.js, Vue, Svelte, and JavaScript, Cloudflare Worker or Python backends.
---

# Add a 3D memory graph

You are adding `<memory-graph-3d>` to the user's project. It draws a Supermemory space in 3D: drag to rotate,
scroll or pinch to zoom, right-drag or two fingers to move, click a node for details. It has the same controls
(Fit `Z`, Center `C`, zoom − / +) and the same legend, symbols and colours as Supermemory's own 2D graph.

Two files do all the work, both bundled with this skill:

- `${CLAUDE_SKILL_DIR}/assets/memory-graph-3d.js`: the browser element. Self-contained (three.js is inside), no build step needed.
- `${CLAUDE_SKILL_DIR}/assets/memory-graph-server.js`: the server helper. No dependencies; needs only the global `fetch` (Node 18+, Bun, Deno, Cloudflare Workers).

## Steps

1. **Look at the project first.** Find the framework, where static files are served from, how users are signed in,
   and whether there is a Wrangler config or an existing `/api` folder. Ask before making changes beyond the three below.

2. **Copy the browser file** into the project's static folder (for example `public/memory-graph-3d.js`). Do not edit it.

3. **Add the server route `POST /api/memory-graph`.** Copy `memory-graph-server.js` next to the project's other
   server code and wire it up using the matching example in
   [references/server-routes.md](references/server-routes.md) (Next.js, Express, Cloudflare Workers/Hono, Python).
   Rules that are not optional:
   - The Supermemory key lives only in the server environment as `SUPERMEMORY_API_KEY`. Never put it in browser
     code, HTML, a `NEXT_PUBLIC_`/`VITE_` variable, or a commit. If the key is missing, tell the user where to
     add it (their host's secret settings, or `.env` locally, which must be git-ignored); never ask them to paste it into chat.
   - `getNamespaces(request)` must return only the namespaces the **signed-in** caller may see, taken from the
     project's own session, and `null` when nobody is signed in. Never take the namespace from the browser on trust.
     Supermemory namespaces allow only letters, digits, `_`, `:` and `-` (max 100): map ids such as emails or `auth0|123` first.
   - A scoped Supermemory key cannot read the graph endpoint; it needs a normal (full-access) key.

4. **Render the element** in a container with a real height:

   ```html
   <script type="module" src="/memory-graph-3d.js"></script>
   <memory-graph-3d endpoint="/api/memory-graph" style="height: 600px"></memory-graph-3d>
   ```

   In React/Next.js, load the script on the client only (for example `useEffect(() => { import("/memory-graph-3d.js") }, [])`,
   or `<Script type="module" src="/memory-graph-3d.js" />`) and use the tag as normal JSX. In TypeScript add
   `declare namespace JSX { interface IntrinsicElements { "memory-graph-3d": any } }` if the tag is not recognised.

5. **Match the site's look only where needed.** Default theme is light, like the Supermemory console.
   `theme="dark"` or `theme="auto"` (follows the device). Individual colours can be overridden from CSS, e.g.
   `memory-graph-3d { --mg-bg: #fff; --mg-mem-stroke: #2563eb; --mg-font: Inter, sans-serif; }`.
   Do not restyle the rest of the user's site.

6. **Verify before saying it is done.** Run the project, open the page, and confirm: nodes appear, drag rotates,
   scroll zooms, clicking a node opens its details, and the legend counts are non-zero. Take a screenshot if you
   can. Confirm a signed-out request to the route returns 401 and that the key does not appear in any file served
   to the browser. Report anything you could not check.

## Element reference

| Attribute | Meaning |
| --- | --- |
| `endpoint` | Your server route. The element sends `POST` with cookies and an optional `{ "namespace": "..." }` body. |
| `namespace` | Ask for one namespace out of those the server allows. Omit to show all allowed. |
| `theme` | `light` (default), `dark`, or `auto`. |
| `legend` | `open` to start with the legend expanded. |
| `signals` | `off` to turn the moving signals off. |
| `activity-endpoint` | Optional `GET` route returning `{ cpu, gpu }` (each 0 to 1) to drive the signals. |
| `node-size` | Starting node size, e.g. `1.5`. Viewers can change it in Settings. |

Properties and methods: `el.data = { nodes, edges }` (draw a graph you already have, no endpoint needed),
`el.refresh()`, `el.fit()`, `el.center()`, `el.zoomIn()`, `el.zoomOut()`, `el.select(id)`, `el.stats`.

Events (all bubble): `mg-select` (detail: `{ id, kind, node }` or `null`), `mg-load` (detail: `{ stats }`),
`mg-error` (detail: `{ code }`).

The route may return either the raw Supermemory shape `{ nodes, edges }` (what the bundled helper returns) or the
documents array from `@supermemory/memory-graph/server`'s `fetchMemoryGraph`, so an existing route keeps working.

## Symbols and colours (same key as Supermemory)

Hexagon = memory, square = document. Lines: grey = document source, gold = derives, purple arrow = updates
(older to newer), green = related. Hexagon outline: green = recent (under 24 hours), orange = expiring within
7 days, red = forgotten. A purple ring marker = part of an update chain (has versions).

## Several namespaces and signals

- Return a list from `getNamespaces` to show several namespaces at once, one lobe each (for example one per agent).
  Large spaces are fine: the route pages through up to 40,000 items per namespace and caches for `cacheSeconds` (default 60).
  On Cloudflare Workers (or any host that caps outgoing requests) pass `pagesPerRequest: 40`: the browser then loads the graph in parts.
- Viewers get a Settings panel (node size, connector brightness, how many nodes, a switch per node type, signals, rotation)
  and a keyword search that lights up matching memories. Nothing to wire up.
- Signals move along the links. To tie them to a computer's load, copy `${CLAUDE_SKILL_DIR}/assets/memory-graph-activity.js`
  to the server (Node only), expose `createActivityHandler({ authorize })` as `GET /api/activity` behind the same sign-in,
  and add `activity-endpoint="/api/activity"` to the element. CPU load sets how many signals, GPU load how fast.
  The route reports the machine it runs on. Without it, signals run at a steady pace; `signals="off"` disables them.
