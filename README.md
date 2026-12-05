# memory-graph-3d

**Your AI's memory as a 3D map.** A drop-in 3D memory graph for [Supermemory](https://supermemory.ai): every
memory and document is a node, every relation a link, and each agent or namespace gets its own "brain" you can
fly around.

[![Demo: the map turning, then zooming into one agent's memories](docs/demo.gif)](https://macman321.github.io/memory-graph-3d/)

**[Try the live demo](https://macman321.github.io/memory-graph-3d/)** (sample data, nothing to install) ·
**[Watch the 1-minute video](https://github.com/macman321/memory-graph-3d/releases/latest/download/demo.mp4)** ·
[Security](SECURITY.md) · MIT licensed, free

[![CI](https://github.com/macman321/memory-graph-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/macman321/memory-graph-3d/actions/workflows/ci.yml)

Unofficial: this project is not made by or affiliated with Supermemory. It reads your space through
Supermemory's public graph API.

## What you get

- **A real 3D map of real memory.** Hexagons are memories, squares are documents. Drag to rotate, scroll or pinch
  to zoom, click a node to read it and see its version history and what it connects to.
- **One "brain" per agent.** Show several namespaces at once and each becomes its own lobe, with a floating name.
  Dashed bridges join neighbouring lobes. Switch any of them off from a checklist.
- **Signals.** Small pulses travel along the links and nodes glow as they arrive. Optionally tie them to a
  computer's load: CPU sets how many, GPU sets how fast.
- **Search that proves it is real data.** Type a topic: matching memories, their sources and their history stay
  lit, everything else dims.
- **Settings for the viewer.** Node size, connector brightness, how many nodes to show, a switch for each kind of
  node (recent, expiring, forgotten, older versions, documents with no memories), signals, slow rotation.
- **Big graphs.** Tested with 47,000 nodes and 29,000 links across 7 namespaces: one draw call per layer, layout
  in a background thread.
- **One file, no framework.** `<memory-graph-3d>` is a custom element. Works in plain HTML, React, Next.js, Vue,
  Svelte. three.js is bundled inside; it loads nothing from other sites.
- **Private by design.** Your API key stays on your server, and your server decides whose memories each visitor
  may see. See [SECURITY.md](SECURITY.md).
- **Works by touch and keyboard**, in light or dark, and respects "reduce motion".

| Search lights up a memory path | A memory, its versions and its links |
| --- | --- |
| ![Search](docs/search.gif) | ![Details](docs/details.png) |

| Settings | Light theme, legend open |
| --- | --- |
| ![Settings](docs/settings.png) | ![Light theme](docs/light.png) |

## Quick start: see your own memory in 2 minutes

You need [Node.js](https://nodejs.org) 20.12 or newer and a Supermemory API key.

```sh
git clone https://github.com/macman321/memory-graph-3d.git
cd memory-graph-3d
npm install
cp .env.example .env      # then open .env and fill in your key and namespaces
npm run dev               # opens on http://localhost:4173
```

- With no `.env`, the demo runs on sample data.
- `.env` is git-ignored. The demo listens on your own computer only (`127.0.0.1`), so your key and memories stay
  on your machine.
- Use a normal, full-access Supermemory key: a scoped key cannot read the graph endpoint.
- List several namespaces separated by commas to see one lobe each.

### Using OpenClaw? Let your agent open it

This repository is also an OpenClaw skill. Install it, then ask your agent "show me my memory map":

```sh
openclaw skills install @macman321/memory-graph-3d        # from ClawHub
openclaw skills install git:macman321/memory-graph-3d     # or straight from this repository
```

The agent starts the map on your own machine (`127.0.0.1` only) with your Supermemory key from the environment
(`SUPERMEMORY_API_KEY`, or `skills.entries.memory-graph-3d.apiKey` in `openclaw.json`) and gives you the address.
It installs no packages. The skill itself is two small files you can read first:
[`openclaw-skill/`](openclaw-skill).

### Several agents by hand

If your agents save to Supermemory, each agent's namespace (container tag) is a lobe. Put them all in `.env`:

```sh
SUPERMEMORY_NAMESPACES=agent_one,agent_two,agent_three
```

You can find the exact namespace names in the Supermemory console. A first load of a very large space can take
about a minute; a running count shows progress.

## Add it to your own site

1. **Copy one file** into your site's static folder: [`dist/memory-graph-3d.js`](dist/memory-graph-3d.js).
   Or load it from a CDN: `https://cdn.jsdelivr.net/gh/macman321/memory-graph-3d@v0.1.1/dist/memory-graph-3d.js`.
   Or `npm install github:macman321/memory-graph-3d`.

2. **Add a server route** that holds the key and checks who is signed in. Next.js shown; Express, Cloudflare
   Workers and Python are in [server-routes.md](skills/memory-graph-3d/references/server-routes.md).

   ```js
   // app/api/memory-graph/route.js
   import { createMemoryGraphHandler } from "@/lib/memory-graph-server"; // a copy of dist/server.js

   export const POST = createMemoryGraphHandler({
     apiKey: process.env.SUPERMEMORY_API_KEY,
     getNamespaces: async (request) => {
       const user = await getSignedInUser(request); // your own sign-in check
       return user ? `user_${user.id}` : null;      // null = 401. Return a list to show several namespaces.
     },
   });
   ```

3. **Put the element on a page**, in a container with a height:

   ```html
   <script type="module" src="/memory-graph-3d.js"></script>
   <memory-graph-3d endpoint="/api/memory-graph" theme="dark" style="height: 600px"></memory-graph-3d>
   ```

Already have a route from Supermemory's own instructions (`fetchMemoryGraph` from
`@supermemory/memory-graph/server`)? Point `endpoint` at it: the element reads that response too.

No server at all? Hand it data directly: `element.data = { nodes, edges }`.

### Let Claude Code install it for you

This repository is also a Claude Code plugin with one skill that adds the graph to whatever project you are in:

```sh
claude plugin marketplace add macman321/memory-graph-3d
claude plugin install memory-graph-3d@memory-graph-3d
```

Then ask Claude: "add the 3D memory graph to this site".

## Reference

### Attributes

| Attribute | Meaning |
| --- | --- |
| `endpoint` | Your server route (`POST`, same-origin cookies). |
| `namespace` | Ask for one namespace out of those the server allows. Omit for all of them. |
| `theme` | `light` (default, matches the Supermemory console), `dark`, or `auto` (follows the device). |
| `legend` | `open` to start with the legend expanded. |
| `signals` | `off` to turn the moving signals off. |
| `activity-endpoint` | A `GET` route returning `{ "cpu": 0.23, "gpu": 0.08 }` (each 0 to 1) to drive the signals. |
| `node-size` | Starting node size, for example `1.5`. The viewer can change it in Settings. |

### Script access

- Properties: `el.data = { nodes, edges }`, `el.activity = { cpu, gpu }`, `el.stats`.
- Methods: `el.refresh()`, `el.fit()`, `el.center()`, `el.zoomIn()`, `el.zoomOut()`, `el.select(id)`,
  `el.focusNamespace(name)`.
- Events: `mg-load` (`{ stats }`), `mg-select` (`{ id, kind, node }` or `null`), `mg-settings`, `mg-error` (`{ code }`).
- React: `import { MemoryGraph3D } from "memory-graph-3d/react"`.

### Look

Colours and font can be changed from CSS, for example
`memory-graph-3d { --mg-bg: #fff; --mg-mem-stroke: #2563eb; --mg-font: Inter; }`. Every colour in
[`src/theme.js`](src/theme.js) has a `--mg-…` name.

### What the symbols mean

The key matches Supermemory's own graph.

| Symbol | Meaning |
| --- | --- |
| Hexagon / square | Memory / document |
| Grey line | Document a memory came from |
| Purple arrow | Updates: older memory to newer |
| Green line | Related memories |
| Gold line | Memory derived from another |
| Dashed line | Agent bridge between two namespaces (drawn by this component, not a Supermemory relation) |
| Green / orange / red outline | Recent (under 24 hours) / expiring within 7 days / forgotten |
| Purple ring | Part of an update chain |

### Server route options

`createMemoryGraphHandler({ apiKey, getNamespaces, cacheSeconds, maxPages, pagesPerRequest, onError })`

- `getNamespaces(request)`: required. Your sign-in check. Returns the namespace or list of namespaces the caller
  may see, or `null`.
- `cacheSeconds` (default 60): how long a loaded graph is kept. The Refresh button always reads again.
- `maxPages` (default 400): up to 40,000 items per namespace.
- `pagesPerRequest`: set to about 40 on hosts that limit outgoing requests (Cloudflare Workers). The browser then
  loads the graph in parts and shows a running count.
- `onError(error)`: your log. The browser only ever gets a short code.

Rate limits and brief Supermemory errors are retried automatically.

### Signals from a real computer

`memory-graph-3d/activity` gives you the route for Node (macOS, and Linux with an NVIDIA card):
`createActivityHandler({ authorize })`. It reports the load of the machine it runs on, so run it on the computer
you want to watch, behind your sign-in. With no activity route, signals run at a steady pace.

## Host it privately on Cloudflare

[`cloud/`](cloud) is a complete private site: one Worker serving the page and the route, behind Cloudflare Access.

- The Worker verifies the Access token itself (signature, application, issuer, expiry) and checks the email against
  an allow-list, so it fails closed. It refuses calls from other sites and sends strict security headers.
- Each part of the graph is kept at the edge for 15 minutes, so reopening is quick.
- Setup: create an Access application for your hostname, copy `cloud/wrangler.example.jsonc` to
  `cloud/wrangler.jsonc` (git-ignored) and fill it in, then from `cloud/` run `npx wrangler deploy` and
  `npx wrangler secret put SUPERMEMORY_API_KEY`.

## Good to know

- **First load of a huge space is slow** (about a minute for 47,000 nodes), because Supermemory's graph API hands
  out 100 items at a time. After that it is cached.
- **Search looks through what is already loaded** in the page (memory text, document titles and summaries). It is
  keyword search, not Supermemory's semantic search.
- **Older phones and tablets**: if a very large graph feels heavy, turn down "Nodes shown" in Settings.
- **Browsers**: current Chrome, Edge, Safari and Firefox (needs WebGL 2).

## How it is built

- [`src/model.js`](src/model.js) turns the API response into nodes, links, clusters and counts.
- [`src/layout.js`](src/layout.js) places everything: a 3D force simulation per lobe, run in a Web Worker.
- [`src/scene.js`](src/scene.js) draws it with three.js: every node is a flat symbol drawn by one shader.
- [`src/index.js`](src/index.js) is the element and its controls; [`src/server.js`](src/server.js) is the route helper.

```sh
npm test                           # model, layout, server route and Worker tests
npm run build                      # writes dist/
node scripts/record-demo.mjs       # re-records the demo video, off-screen
```

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Please never post a real
API key or real memory text in an issue.

## Credits and licence

MIT licensed. Bundles [three.js](https://threejs.org) and [d3-force-3d](https://github.com/vasturiano/d3-force-3d)
(both MIT). The memory status rules (forgotten, expiring, recent) follow Supermemory's open-source graph package.
"Supermemory" is a trademark of its owner; this is an independent community project.
