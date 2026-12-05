// Turns a Supermemory graph response into the model the 3D view draws.
// Pure functions, no DOM: safe to run in Node for tests.
//
// Accepted inputs:
//   1. the raw API page(s):      { nodes: [...], edges: [...] }
//   2. the documents array that @supermemory/memory-graph's fetchMemoryGraph returns
//   3. { documents: [...] }
// so an existing /api/memory-graph route works unchanged.

const DAY = 24 * 60 * 60 * 1000;
export const EXPIRING_WINDOW_MS = 7 * DAY;
export const RECENT_WINDOW_MS = DAY;

export const EDGE_TYPES = ["source", "derives", "updates", "extends"];

/** Convert any accepted input into { nodes, edges, namespaces? } in the raw API shape. */
export function normalizeGraph(input) {
  if (!input) return { nodes: [], edges: [] };
  if (Array.isArray(input)) return documentsToGraph(input);
  if (Array.isArray(input.nodes)) {
    return {
      nodes: input.nodes,
      edges: Array.isArray(input.edges) ? input.edges : [],
      namespaces: Array.isArray(input.namespaces) ? input.namespaces : undefined,
      namespace: input.namespace ?? undefined,
      truncated: Boolean(input.truncated),
    };
  }
  if (Array.isArray(input.documents)) return documentsToGraph(input.documents);
  return { nodes: [], edges: [] };
}

function documentsToGraph(documents) {
  const nodes = [];
  const edges = [];
  const seen = new Set();
  for (const doc of documents) {
    if (!doc || seen.has(doc.id)) continue;
    seen.add(doc.id);
    nodes.push({
      kind: "document",
      id: doc.id,
      customId: doc.customId ?? null,
      title: doc.title ?? null,
      summary: doc.summary ?? null,
      type: doc.documentType ?? doc.type ?? "document",
      namespaces: doc.namespaces ?? [],
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
    for (const mem of doc.memories ?? []) {
      edges.push({ type: "source", source: doc.id, target: mem.id });
      if (seen.has(mem.id)) continue;
      seen.add(mem.id);
      nodes.push({
        kind: "memory",
        id: mem.id,
        memory: mem.memory ?? mem.content ?? "",
        namespace: mem.namespace ?? mem.spaceContainerTag ?? mem.spaceId ?? null,
        isStatic: Boolean(mem.isStatic),
        isLatest: mem.isLatest !== false,
        isForgotten: Boolean(mem.isForgotten),
        isInference: Boolean(mem.isInference),
        forgetAfter: mem.forgetAfter ?? null,
        forgetReason: mem.forgetReason ?? null,
        version: mem.version ?? 1,
        parentMemoryId: mem.parentMemoryId ?? null,
        rootMemoryId: mem.rootMemoryId ?? null,
        createdAt: mem.createdAt,
        updatedAt: mem.updatedAt,
      });
      for (const [otherId, relation] of Object.entries(mem.memoryRelations ?? {})) {
        edges.push({ type: relation, source: otherId, target: mem.id });
      }
    }
  }
  return { nodes, edges };
}

/** forgotten > expiring (within 7 days) > recent (under 24 hours) > default. Same order Supermemory uses. */
export function memoryStatus(memory, now = Date.now()) {
  if (memory.isForgotten) return "forgotten";
  if (memory.forgetAfter) {
    const left = new Date(memory.forgetAfter).getTime() - now;
    if (left > 0 && left < EXPIRING_WINDOW_MS) return "expiring";
    if (left <= 0) return "forgotten";
  }
  const age = now - new Date(memory.createdAt).getTime();
  if (age >= 0 && age < RECENT_WINDOW_MS) return "recent";
  return "default";
}

/**
 * Build the drawable model.
 * @returns {{
 *   nodes: Array<{id:string, index:number, kind:'memory'|'document', data:object, status:string,
 *                 isUpdate:boolean, cluster:number, degree:number}>,
 *   edges: Array<{s:number, t:number, type:string}>,
 *   neighbors: Array<number[]>,   // node index -> edge indices
 *   stats: object
 * }}
 */
export function buildModel(input, now = Date.now()) {
  const raw = normalizeGraph(input);
  const nodes = [];
  const indexById = new Map();

  for (const n of raw.nodes) {
    if (!n || n.id == null || indexById.has(n.id)) continue;
    const kind = n.kind === "document" ? "document" : "memory";
    const index = nodes.length;
    indexById.set(n.id, index);
    nodes.push({
      id: n.id,
      index,
      kind,
      data: n,
      status: kind === "memory" ? memoryStatus(n, now) : "default",
      isUpdate: false,
      cluster: -1,
      degree: 0,
      group: 0,
    });
  }

  const edges = [];
  const seenEdges = new Set();
  const hasUpdateRelation = new Set();
  for (const e of raw.edges) {
    if (!e) continue;
    let s = indexById.get(e.source);
    let t = indexById.get(e.target);
    if (s === undefined || t === undefined || s === t) continue;
    const type = EDGE_TYPES.includes(e.type) ? e.type : "extends";
    if (type === "source" && nodes[s].kind === "memory" && nodes[t].kind === "document") {
      [s, t] = [t, s]; // always document -> memory
    }
    if (type === "updates") {
      // The arrow runs from the older memory to the newer one.
      const a = nodes[s].data;
      const b = nodes[t].data;
      const older =
        Number.isFinite(a.version) && Number.isFinite(b.version) && a.version !== b.version
          ? a.version > b.version
          : new Date(a.createdAt).getTime() > new Date(b.createdAt).getTime();
      if (older) [s, t] = [t, s];
      hasUpdateRelation.add(t);
    }
    const key = type === "source" || type === "updates" ? `${type}:${s}:${t}` : `${type}:${Math.min(s, t)}:${Math.max(s, t)}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    edges.push({ s, t, type });
  }

  const neighbors = nodes.map(() => []);
  edges.forEach((e, i) => {
    neighbors[e.s].push(i);
    neighbors[e.t].push(i);
    nodes[e.s].degree++;
    nodes[e.t].degree++;
  });

  // Update chain: an older version, a memory with a parent, or the newer end of an "updates" link.
  for (const n of nodes) {
    if (n.kind !== "memory") continue;
    n.isUpdate = n.data.isLatest === false || Boolean(n.data.parentMemoryId) || hasUpdateRelation.has(n.index);
  }

  // Clusters: memories that share a document or are linked to each other.
  const parent = nodes.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (const e of edges) parent[find(e.s)] = find(e.t);
  const clusterIds = new Map();
  const memoryClusters = new Set();
  for (const n of nodes) {
    const root = find(n.index);
    if (!clusterIds.has(root)) clusterIds.set(root, clusterIds.size);
    n.cluster = clusterIds.get(root);
    if (n.kind === "memory") memoryClusters.add(n.cluster);
  }

  // Groups: one per namespace (one per agent). A document goes with the first memory made from it.
  const allowed = new Set(raw.namespaces ?? []);
  const nameOf = nodes.map((n) => (n.kind === "memory" ? n.data.namespace ?? null : null));
  for (const e of edges) {
    if (e.type === "source" && nameOf[e.s] == null && nameOf[e.t] != null) nameOf[e.s] = nameOf[e.t];
  }
  const tally = new Map();
  nodes.forEach((n, i) => {
    if (nameOf[i] == null) {
      const own = n.data.namespaces ?? [];
      nameOf[i] = own.find((ns) => allowed.has(ns)) ?? own[0] ?? "";
    }
    const name = String(nameOf[i]);
    nameOf[i] = name;
    const entry = tally.get(name) ?? { name, count: 0, memories: 0, documents: 0 };
    entry.count++;
    entry[n.kind === "memory" ? "memories" : "documents"]++;
    tally.set(name, entry);
  });
  const groups = [...tally.values()].sort((a, b) => b.count - a.count);
  const groupIndex = new Map(groups.map((g, i) => [g.name, i]));
  nodes.forEach((n, i) => {
    n.group = groupIndex.get(nameOf[i]);
  });

  const count = (type) => edges.reduce((sum, e) => sum + (e.type === type ? 1 : 0), 0);
  const memories = nodes.filter((n) => n.kind === "memory");
  const stats = {
    memories: memories.length,
    documents: nodes.length - memories.length,
    connections: edges.length,
    source: count("source"),
    derives: count("derives"),
    updates: count("updates"),
    extends: count("extends"),
    clusters: memoryClusters.size,
    updateChain: memories.filter((n) => n.isUpdate).length,
    recent: memories.filter((n) => n.status === "recent").length,
    expiring: memories.filter((n) => n.status === "expiring").length,
    forgotten: memories.filter((n) => n.status === "forgotten").length,
  };

  // Bridges: when several namespaces are shown, their busiest memories are joined so the maps read as one
  // connected system. These are drawn links, not Supermemory relations, and are not counted as connections.
  stats.bridges = 0;
  if (groups.length > 1) {
    const hubs = groups.map(() => []);
    // Memories first, so the bridges stay when documents are hidden.
    for (const n of [...nodes].sort((a, b) => (a.kind === b.kind ? b.degree - a.degree : a.kind === "memory" ? -1 : 1))) {
      if (hubs[n.group].length < 6) hubs[n.group].push(n.index);
    }
    const pairs = [];
    for (let g = 1; g < groups.length; g++) pairs.push([0, g]);
    for (let g = 1; g + 1 < groups.length; g++) pairs.push([g, g + 1]);
    if (groups.length > 3) pairs.push([groups.length - 1, 1]);
    for (const [a, b] of pairs) {
      for (let k = 0; k < Math.min(hubs[a].length, hubs[b].length); k++) {
        neighbors[hubs[a][k]].push(edges.length);
        neighbors[hubs[b][k]].push(edges.length);
        edges.push({ s: hubs[a][k], t: hubs[b][k], type: "bridge" });
        stats.bridges++;
      }
    }
  }

  return {
    nodes,
    edges,
    neighbors,
    stats,
    groups,
    namespaces: raw.namespaces,
    namespace: raw.namespace,
    truncated: Boolean(raw.truncated),
  };
}

/** The version history a memory belongs to, oldest first, or null when it stands alone. */
export function versionChain(model, index) {
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  const start = model.nodes[index];
  if (!start || start.kind !== "memory") return null;
  const children = new Map();
  for (const n of model.nodes) {
    const p = n.kind === "memory" ? n.data.parentMemoryId : null;
    if (p) children.set(p, [...(children.get(p) ?? []), n]);
  }
  const visited = new Set();
  const back = [];
  let cur = start;
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    back.push(cur);
    cur = cur.data.parentMemoryId ? byId.get(cur.data.parentMemoryId) : undefined;
  }
  back.reverse();
  cur = start;
  while (cur) {
    const next = (children.get(cur.id) ?? []).find((c) => !visited.has(c.id));
    if (!next) break;
    visited.add(next.id);
    back.push(next);
    cur = next;
  }
  return back.length > 1 ? back : null;
}
