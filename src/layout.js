// Where every node sits. Pure maths, no DOM: runs inside a Web Worker (see layout-worker.js) so a graph of
// tens of thousands of nodes settles without freezing the page, and on the main thread as a fallback.
//
// Each namespace becomes its own lobe. Inside a lobe, linked nodes are arranged by a force simulation;
// documents with no memories form a shell around it and cost nothing to simulate.

import { forceSimulation, forceLink, forceManyBody } from "d3-force-3d";

// Indexed by edge type: source, derives, updates, extends.
const DISTANCE = [90, 130, 110, 170];
const STRENGTH = [0.5, 0.25, 0.6, 0.08];
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const SHELL_IN = 1.08;
const SHELL_OUT = 1.34;
const frac = (x) => x - Math.floor(x);
const hash = (x) => frac(Math.sin(x * 12.9898) * 43758.5453);

/**
 * @param {{count:number, linkS:Uint32Array, linkT:Uint32Array, linkType:Uint8Array,
 *          group:Uint16Array, groupCount:number, cluster:Uint32Array}} spec
 */
export function createLayout({ count, linkS, linkT, linkType, group, groupCount, cluster }) {
  const G = Math.max(1, groupCount);
  const degree = new Uint32Array(count);
  for (let i = 0; i < linkS.length; i++) {
    degree[linkS[i]]++;
    degree[linkT[i]]++;
  }
  const linkedOf = Array.from({ length: G }, () => []);
  const looseOf = Array.from({ length: G }, () => []);
  for (let i = 0; i < count; i++) (degree[i] ? linkedOf : looseOf)[group[i]].push(i);
  for (const list of linkedOf) list.sort((a, b) => cluster[a] - cluster[b]);

  const positions = new Float32Array(count * 3);
  const groups = new Float32Array(G * 4); // per lobe: centre x, y, z and outer radius
  const centre = new Float64Array(G * 3); // where the lobe is anchored
  const target = new Float64Array(G * 3); // where packing wants it
  const centroid = new Float64Array(G * 3);
  const radius = new Float64Array(G); // radius of the linked ball (or of the whole lobe when nothing is linked)
  for (let g = 0; g < G; g++) {
    radius[g] = linkedOf[g].length ? 34 * Math.cbrt(linkedOf[g].length) + 40 : 30 * Math.cbrt(looseOf[g].length) + 30;
  }
  const outer = (g) => (linkedOf[g].length && looseOf[g].length ? radius[g] * SHELL_OUT : radius[g]);

  // ----- lobes: packed like spheres, biggest in the middle -----
  function pack(iterations) {
    if (G === 1) return;
    for (let it = 0; it < iterations; it++) {
      for (let g = 0; g < G * 3; g++) target[g] *= 0.985;
      for (let a = 0; a < G; a++) {
        for (let b = a + 1; b < G; b++) {
          let dx = target[b * 3] - target[a * 3];
          let dy = target[b * 3 + 1] - target[a * 3 + 1];
          let dz = target[b * 3 + 2] - target[a * 3 + 2];
          let d = Math.hypot(dx, dy, dz);
          const min = (outer(a) + outer(b)) * 1.06;
          if (d >= min) continue;
          if (d < 1e-6) {
            dx = 1;
            dy = dz = 0;
            d = 1;
          }
          const push = (min - d) / d;
          const wa = outer(b) / (outer(a) + outer(b)); // the bigger lobe moves less
          target[a * 3] -= dx * push * wa;
          target[a * 3 + 1] -= dy * push * wa;
          target[a * 3 + 2] -= dz * push * wa;
          target[b * 3] += dx * push * (1 - wa);
          target[b * 3 + 1] += dy * push * (1 - wa);
          target[b * 3 + 2] += dz * push * (1 - wa);
        }
      }
    }
  }
  if (G > 1) {
    let biggest = 0;
    for (let g = 1; g < G; g++) if (outer(g) > outer(biggest)) biggest = g;
    let k = 0;
    for (let g = 0; g < G; g++) {
      if (g === biggest) continue;
      const t = (k + 0.5) / (G - 1);
      const y = 1 - 2 * t;
      const ring = Math.sqrt(1 - y * y);
      const a = GOLDEN * k++;
      const r = outer(biggest) + outer(g);
      target[g * 3] = Math.cos(a) * ring * r;
      target[g * 3 + 1] = y * r;
      target[g * 3 + 2] = Math.sin(a) * ring * r;
    }
    pack(120);
  }
  centre.set(target);
  centroid.set(target);

  // ----- loose documents: fixed directions on a shell around their lobe -----
  const looseDir = new Float32Array(count * 4); // unit direction + radius factor
  for (let g = 0; g < G; g++) {
    const list = looseOf[g];
    const hasCore = linkedOf[g].length > 0;
    list.forEach((index, i) => {
      const t = (i + 0.5) / list.length;
      const y = 1 - 2 * t;
      const ring = Math.sqrt(1 - y * y);
      const a = GOLDEN * i;
      const u = frac(i * 0.6180339887);
      looseDir[index * 4] = Math.cos(a) * ring;
      looseDir[index * 4 + 1] = y;
      looseDir[index * 4 + 2] = Math.sin(a) * ring;
      looseDir[index * 4 + 3] = hasCore ? Math.cbrt(SHELL_IN ** 3 + u * (SHELL_OUT ** 3 - SHELL_IN ** 3)) : Math.cbrt(u * 0.97 + 0.03);
    });
  }

  // ----- linked nodes: force simulation -----
  const simIndex = new Int32Array(count).fill(-1);
  const simNodes = [];
  for (let g = 0; g < G; g++) {
    const list = linkedOf[g];
    for (const index of list) {
      // Each cluster starts as a small knot at its own random spot in the lobe, so neighbours begin together.
      const c = cluster[index] + 1;
      const y = 1 - 2 * hash(c * 3.1);
      const ring = Math.sqrt(1 - y * y);
      const a = hash(c * 7.7) * Math.PI * 2;
      const r = radius[g] * 0.85 * Math.cbrt(hash(c * 1.3));
      simIndex[index] = simNodes.length;
      simNodes.push({
        id: index,
        g,
        x: centre[g * 3] + Math.cos(a) * ring * r + (hash(index + 0.11) - 0.5) * 70,
        y: centre[g * 3 + 1] + y * r + (hash(index + 0.37) - 0.5) * 70,
        z: centre[g * 3 + 2] + Math.sin(a) * ring * r + (hash(index + 0.73) - 0.5) * 70,
      });
    }
  }
  const links = [];
  for (let i = 0; i < linkS.length; i++) {
    links.push({ source: simNodes[simIndex[linkS[i]]], target: simNodes[simIndex[linkT[i]]], type: linkType[i] });
  }
  const n = simNodes.length;
  const big = n > 1500;
  const huge = n > 8000;
  const pull = big ? 0.022 : 0.035;
  const simulation = forceSimulation(simNodes, 3)
    .force("link", forceLink(links).distance((l) => DISTANCE[l.type]).strength((l) => STRENGTH[l.type]))
    .force("charge", forceManyBody().strength(big ? -95 : -70).distanceMax(700).theta(huge ? 1.3 : big ? 1.1 : 0.9))
    .force("lobe", (alpha) => {
      const k = pull * alpha;
      for (const s of simNodes) {
        s.vx += (centre[s.g * 3] - s.x) * k;
        s.vy += (centre[s.g * 3 + 1] - s.y) * k;
        s.vz += (centre[s.g * 3 + 2] - s.z) * k;
      }
    })
    .alphaDecay(huge ? 0.05 : big ? 0.035 : 0.025)
    .velocityDecay(0.42)
    .stop();

  const sum = new Float64Array(G * 4);
  function measure() {
    sum.fill(0);
    for (const s of simNodes) {
      sum[s.g * 4] += s.x;
      sum[s.g * 4 + 1] += s.y;
      sum[s.g * 4 + 2] += s.z;
    }
    for (let g = 0; g < G; g++) {
      const m = linkedOf[g].length;
      for (let a = 0; a < 3; a++) centroid[g * 3 + a] = m ? sum[g * 4 + a] / m : centre[g * 3 + a];
    }
    for (const s of simNodes) {
      sum[s.g * 4 + 3] += (s.x - centroid[s.g * 3]) ** 2 + (s.y - centroid[s.g * 3 + 1]) ** 2 + (s.z - centroid[s.g * 3 + 2]) ** 2;
    }
    for (let g = 0; g < G; g++) {
      const m = linkedOf[g].length;
      if (!m) continue;
      const measured = Math.sqrt(sum[g * 4 + 3] / m) * 1.45 + 30;
      radius[g] += (measured - radius[g]) * 0.35;
    }
    pack(10);
  }

  function write() {
    for (const s of simNodes) {
      positions[s.id * 3] = s.x;
      positions[s.id * 3 + 1] = s.y;
      positions[s.id * 3 + 2] = s.z;
    }
    for (let g = 0; g < G; g++) {
      const cx = centroid[g * 3];
      const cy = centroid[g * 3 + 1];
      const cz = centroid[g * 3 + 2];
      const r = radius[g];
      for (const index of looseOf[g]) {
        const f = r * looseDir[index * 4 + 3];
        positions[index * 3] = cx + looseDir[index * 4] * f;
        positions[index * 3 + 1] = cy + looseDir[index * 4 + 1] * f;
        positions[index * 3 + 2] = cz + looseDir[index * 4 + 2] * f;
      }
      groups[g * 4] = cx;
      groups[g * 4 + 1] = cy;
      groups[g * 4 + 2] = cz;
      groups[g * 4 + 3] = outer(g);
    }
  }

  let ticks = 0;
  write();

  return {
    positions,
    groups,
    get done() {
      return n === 0 || simulation.alpha() <= 0.02;
    },
    tick() {
      simulation.tick();
      ticks++;
      if (ticks % 4 === 1) measure();
      // Lobes slide to their packed spot as one piece.
      for (let g = 0; g < G; g++) {
        for (let a = 0; a < 3; a++) {
          const delta = (target[g * 3 + a] - centre[g * 3 + a]) * 0.25;
          sum[g * 4 + a] = delta;
          centre[g * 3 + a] += delta;
          centroid[g * 3 + a] += delta;
        }
      }
      if (G > 1) {
        for (const s of simNodes) {
          s.x += sum[s.g * 4];
          s.y += sum[s.g * 4 + 1];
          s.z += sum[s.g * 4 + 2];
        }
      }
      write();
    },
  };
}
