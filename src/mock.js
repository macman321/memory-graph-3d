// Sample data in the exact shape of POST /ns/{namespace}/graph, for demos and tests.
// Clearly fake: every title and memory says "Sample".

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOPICS = ["travel plans", "project notes", "reading list", "meeting recap", "recipe", "workout log", "budget", "garden", "music", "home repair"];
const TYPES = ["text", "webpage", "pdf", "note", "tweet", "google_doc"];

/**
 * @param {{documents?:number, memories?:number, seed?:number, now?:number, namespace?:string, prefix?:string}} [options]
 * @returns {{nodes:object[], edges:object[]}}
 */
export function mockGraph({ documents = 320, memories = 260, seed = 7, now = Date.now(), namespace = "sample", prefix = "" } = {}) {
  const rand = rng(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const day = 86400000;
  const iso = (ms) => new Date(ms).toISOString();
  const nodes = [];
  const edges = [];

  for (let i = 0; i < documents; i++) {
    const created = now - rand() * 200 * day;
    nodes.push({
      kind: "document",
      id: `${prefix}doc_${i}`,
      customId: null,
      title: `Sample document ${i + 1}: ${pick(TOPICS)}`,
      summary: `Sample summary for a ${pick(TOPICS)} document.`,
      type: pick(TYPES),
      namespaces: [namespace],
      createdAt: iso(created),
      updatedAt: iso(created + rand() * day),
    });
  }

  // A minority of documents hold most memories, like a real space.
  const hubs = Array.from({ length: Math.max(1, Math.round(documents * 0.3)) }, () => Math.floor(rand() * documents));
  const mems = [];
  for (let i = 0; i < memories; i++) {
    const r = rand();
    const created = r < 0.04 ? now - rand() * 0.9 * day : now - rand() * 180 * day;
    const forgotten = rand() < 0.03;
    const expiring = !forgotten && rand() < 0.04;
    const mem = {
      kind: "memory",
      id: `${prefix}mem_${i}`,
      memory: `Sample memory ${i + 1} about ${pick(TOPICS)}.`,
      namespace,
      isStatic: rand() < 0.1,
      isLatest: true,
      isForgotten: forgotten,
      isInference: false,
      forgetAfter: expiring ? iso(now + (1 + rand() * 5) * day) : null,
      forgetReason: forgotten ? "Sample: no longer true" : null,
      version: 1,
      parentMemoryId: null,
      rootMemoryId: null,
      createdAt: iso(created),
      updatedAt: iso(created),
    };
    mems.push(mem);
    nodes.push(mem);
    const hub = rand() < 0.75 ? pick(hubs) : Math.floor(rand() * documents);
    edges.push({ type: "source", source: `${prefix}doc_${hub}`, target: mem.id, sourceAddedAt: mem.createdAt, sourceRelevanceScore: null });
  }

  // Update chains: older -> newer.
  const chains = Math.round(memories * 0.12);
  for (let c = 0; c < chains; c++) {
    let length = 1 + Math.floor(rand() * 3);
    let prev = mems[Math.floor(rand() * mems.length)];
    if (prev.parentMemoryId || prev.isLatest === false) continue;
    const root = prev;
    while (length-- > 0) {
      const next = mems[Math.floor(rand() * mems.length)];
      if (next === prev || next.parentMemoryId || next.isLatest === false || next === root) continue;
      prev.isLatest = false;
      next.parentMemoryId = prev.id;
      next.rootMemoryId = root.id;
      next.version = prev.version + 1;
      next.createdAt = iso(new Date(prev.createdAt).getTime() + day);
      edges.push({ type: "updates", source: prev.id, target: next.id });
      prev = next;
    }
  }
  const relate = (type, share) => {
    const n = Math.round(memories * share);
    for (let i = 0; i < n; i++) {
      const a = mems[Math.floor(rand() * mems.length)];
      const b = mems[Math.floor(rand() * mems.length)];
      if (a !== b) edges.push({ type, source: a.id, target: b.id });
    }
  };
  relate("extends", 0.1);
  relate("derives", 0.02);
  for (const mem of mems) if (rand() < 0.02 && mem.parentMemoryId == null) mem.isInference = true;

  return { nodes, edges };
}

/** Several namespaces in one graph, e.g. one per agent: mockSpaces({ alpha: 1200, beta: 400 }). */
export function mockSpaces(sizes, { now = Date.now(), memoryShare = 0.42 } = {}) {
  const nodes = [];
  const edges = [];
  Object.entries(sizes).forEach(([namespace, total], i) => {
    const memories = Math.round(total * memoryShare);
    const part = mockGraph({ documents: total - memories, memories, seed: 11 + i, now, namespace, prefix: `${namespace}:` });
    for (const node of part.nodes) nodes.push(node);
    for (const edge of part.edges) edges.push(edge);
  });
  return { nodes, edges, namespaces: Object.keys(sizes) };
}
