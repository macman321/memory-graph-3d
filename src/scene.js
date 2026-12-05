// The WebGL view: flat, billboarded symbols (hexagon = memory, square = document) in real 3D space.
// One draw call for all nodes, one per edge type, one for the signals that travel along the links.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { createLayout } from "./layout.js";

// The layout worker's code, inlined by the build. Missing (or blocked by a strict CSP): the layout runs on the main thread.
const WORKER_SOURCE = typeof __LAYOUT_WORKER__ === "string" ? __LAYOUT_WORKER__ : null;
const TRAIL = 3; // points drawn per signal: a head and a short tail

const FOV = 50;
const NODE_SIZE = { memory: 30, document: 26 };
const EDGE_STYLE = {
  source: { width: 1, opacity: 0.85 },
  derives: { width: 1.6, opacity: 0.85 },
  updates: { width: 1.8, opacity: 0.62 },
  extends: { width: 1.6, opacity: 0.5 },
  bridge: { width: 2.2, opacity: 0.85 }, // joins two namespaces' maps; dashed
};
const EDGE_ORDER = ["source", "extends", "derives", "updates", "bridge"];

const VERTEX = /* glsl */ `
  attribute vec3 aStroke;
  attribute vec3 aFill;
  attribute float aSize;
  attribute float aShape;   // 0 hexagon, 1 square
  attribute float aBadge;   // 1 = update-chain marker
  attribute float aDim;     // 0 normal .. 1 dimmed
  attribute float aHot;     // size multiplier for hover / selection
  attribute float aFire;    // 1 the moment a signal arrives, fading to 0
  attribute float aHide;    // 1 = filtered out in Settings
  uniform float uScale;     // device px per world unit at depth 1
  uniform float uNodeScale; // the viewer's node-size setting
  uniform float uPixelRatio;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vStroke;
  varying vec3 vFill;
  varying float vShape;
  varying float vBadge;
  varying float vFade;
  varying float vPx;
  varying float vFire;
  void main() {
    vFire = aFire;
    if (aHide > 0.5) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = max(-mv.z, 0.001);
    // The quad is 1.4x the symbol so the update marker fits at its corner.
    float px = aSize * uNodeScale * 1.4 * aHot * (1.0 + 0.3 * aFire) * uScale / depth;
    px = clamp(px, 4.5 * uNodeScale * uPixelRatio, 64.0 * uNodeScale * aHot * (1.0 + 0.3 * aFire) * uPixelRatio);
    gl_PointSize = px;
    // Sit just in front of the line ends that meet at this node's centre.
    vec4 front = projectionMatrix * (mv + vec4(0.0, 0.0, aSize * 0.7, 0.0));
    gl_Position.z = front.z / front.w * gl_Position.w;
    vPx = px;
    float fog = smoothstep(uFogNear, uFogFar, depth) * 0.72;
    vFade = max(fog, aDim * 0.86);
    vStroke = aStroke;
    vFill = aFill;
    vShape = aShape;
    vBadge = aBadge;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uBg;
  uniform vec3 uBadge;
  uniform vec3 uBadgeFill;
  varying vec3 vStroke;
  varying vec3 vFill;
  varying float vShape;
  varying float vBadge;
  varying float vFade;
  varying float vPx;
  varying float vFire;

  float sdHex(vec2 p, float r) {
    const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
    p = abs(p);
    p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
    p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
    return length(p) * sign(p.y);
  }
  float sdBox(vec2 p, float b, float r) {
    vec2 q = abs(p) - vec2(b - r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec2 uv = (gl_PointCoord * 2.0 - 1.0) * 1.4;   // symbol spans -1..1
    uv.y = -uv.y;
    float aa = 2.8 / vPx;                          // one device pixel in uv units
    float d = vShape > 0.5 ? sdBox(uv, 0.80, 0.16) : sdHex(uv.yx, 0.86);
    float cover = 1.0 - smoothstep(-aa, aa, d);

    // Outline thickness: about 1.6px, never thinner than 14% of the symbol. Tiny symbols become solid.
    float stroke = max(0.17, 2.2 * aa);
    float inner = smoothstep(-stroke - aa, -stroke + aa, d);
    float solid = smoothstep(16.0, 9.0, vPx);
    vec3 col = mix(vFill, vStroke, max(max(inner, solid), vFire * 0.6));
    if (vShape > 0.5) col = vStroke;

    float alpha = cover;
    if (vBadge > 0.5 && vPx > 13.0) {
      vec2 c = uv - vec2(0.68, 0.68);
      float r = length(c);
      float disc = 1.0 - smoothstep(0.56 - aa, 0.56 + aa, r);
      float ring = smoothstep(0.36 - aa, 0.36 + aa, r);
      float dot = 1.0 - smoothstep(0.17 - aa, 0.17 + aa, r);
      vec3 badge = mix(uBadgeFill, uBadge, max(ring, dot));
      col = mix(col, badge, disc);
      alpha = max(alpha, disc);
    }
    if (alpha < 0.04) discard;
    col = mix(col, uBg, vFade);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

// Soft halo behind a node: faint at rest for memories, bright when a signal arrives.
const GLOW_VERTEX = /* glsl */ `
  attribute vec3 aStroke;
  attribute float aSize;
  attribute float aShape;
  attribute float aDim;
  attribute float aFire;
  attribute float aHide;
  uniform float uScale;
  uniform float uPixelRatio;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uRest;
  uniform float uNodeScale;
  uniform vec3 uSignal;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float depth = max(-mv.z, 0.001);
    float px = clamp(aSize * uNodeScale * 1.4 * uScale / depth, 4.5 * uNodeScale * uPixelRatio, 64.0 * uNodeScale * uPixelRatio);
    float rest = (aShape < 0.5 && px > 9.0 * uPixelRatio) ? uRest : 0.0;
    float level = max(aFire, rest);
    float fog = smoothstep(uFogNear, uFogFar, depth) * 0.72;
    vA = level * (1.0 - fog) * (1.0 - aDim * 0.85);
    vCol = aShape > 0.5 ? uSignal : aStroke;
    if (aHide > 0.5 || vA < 0.012) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    gl_Position = projectionMatrix * mv;
    gl_PointSize = px * (2.2 + aFire);
  }
`;
const GLOW_FRAGMENT = /* glsl */ `
  uniform float uGlow;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord * 2.0 - 1.0);
    float a = pow(max(0.0, 1.0 - r), 1.7) * vA * uGlow;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol, a);
    #include <colorspace_fragment>
  }
`;

// Signals: small bright points that run along the links.
const SIGNAL_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aFade;
  uniform float uScale;
  uniform float uPixelRatio;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = max(-mv.z, 0.001);
    gl_PointSize = clamp(11.0 * uScale / depth, 2.4 * uPixelRatio, 10.0 * uPixelRatio) * mix(0.55, 1.0, aFade);
    float fog = smoothstep(uFogNear, uFogFar, depth) * 0.72;
    vA = aFade * (1.0 - fog * 0.8);
    vCol = aColor;
  }
`;
const SIGNAL_FRAGMENT = /* glsl */ `
  uniform float uAlpha;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord * 2.0 - 1.0);
    float a = smoothstep(1.0, 0.35, r) * vA * uAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vCol, a);
    #include <colorspace_fragment>
  }
`;

const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export class GraphScene {
  /**
   * @param {HTMLElement} container
   * @param {{onHover?:Function, onSelect?:Function, onZoom?:Function, onInteract?:Function, onSettle?:Function}} hooks
   */
  constructor(container, hooks = {}) {
    this.container = container;
    this.hooks = hooks;
    this.model = null;
    this.colors = null;
    this.hovered = -1;
    this.selected = -1;
    this.userMoved = false;
    this.needsRender = true;
    this.radius = 400;
    this.center = new THREE.Vector3();
    this.tween = null;
    this.disposed = false;
    this.visible = true;
    this.layoutRun = 0;
    this.autoRotate = true;
    this.edgeBrightness = 1;
    this.dragging = false;
    this.lastTouch = 0;
    this.search = null;
    this.signalsOn = true;
    this.activity = { volume: 0.25, speed: 0.25 }; // where the signals are heading
    this.level = { volume: 0.25, speed: 0.25 };    // where they are now (eased)
    this.shared = {
      uScale: { value: 1 },
      uPixelRatio: { value: 1 },
      uFogNear: { value: 100 },
      uFogFar: { value: 1000 },
      uBg: { value: new THREE.Color() },
      uNodeScale: { value: 1 },
    };

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const canvas = this.renderer.domElement;
    canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none;cursor:grab";
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 100, 1000);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 100000);
    this.camera.position.set(0, 0, 1200);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 1.1;
    this.controls.panSpeed = 0.9;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = true;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener("change", () => {
      this.needsRender = true;
    });
    this.controls.addEventListener("start", () => {
      this.userMoved = true;
      this.tween = null;
      canvas.style.cursor = "grabbing";
      this.dragging = true;
      this.hooks.onInteract?.();
    });
    this.controls.addEventListener("end", () => {
      this.dragging = false;
      this.lastTouch = performance.now();
      canvas.style.cursor = this.hovered >= 0 ? "pointer" : "grab";
    });

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this._bindPointer(canvas);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.intersection = new IntersectionObserver((entries) => {
      this.visible = entries[0]?.isIntersecting ?? true;
      if (this.visible) this.needsRender = true;
    });
    this.intersection.observe(container);
    this.resize();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  // ---------- data ----------

  setColors(colors) {
    this.colors = colors;
    const bg = new THREE.Color(colors.bg);
    this.renderer.setClearColor(bg, 1);
    this.scene.fog.color.copy(bg);
    if (this.model) this._paint();
    this.needsRender = true;
  }

  setModel(model) {
    this._clear();
    this.model = model;
    this.hovered = -1;
    this.selected = -1;
    this.userMoved = false;
    if (!model || model.nodes.length === 0) {
      this.needsRender = true;
      return;
    }
    const n = model.nodes.length;
    this.positions = new Float32Array(n * 3);
    this.search = null;
    this.edgeLive = new Uint8Array(model.edges.length).fill(1);
    this._buildNodes();
    this._buildEdges();
    this._buildSignals();
    this._refreshSignalEdges();
    this._paint();
    this._refreshEmphasis();
    this._startLayout();
    this.needsRender = true;
  }

  _clear() {
    this.layoutRun++;
    this.worker?.terminate();
    this.worker = null;
    this.localLayout = null;
    this.target = null;
    this.groupInfo = null;
    this.signals = null;
    this.glow = null;
    this.fire = null;
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
    }
    this.points = null;
    this.lines = {};
    this.highlight = null;
    this.arrows = null;
  }

  _buildNodes() {
    const { nodes } = this.model;
    const n = nodes.length;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aStroke", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute("aFill", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const size = new Float32Array(n);
    const shape = new Float32Array(n);
    const badge = new Float32Array(n);
    const hot = new Float32Array(n).fill(1);
    nodes.forEach((node, i) => {
      size[i] = NODE_SIZE[node.kind];
      shape[i] = node.kind === "document" ? 1 : 0;
      badge[i] = node.isUpdate ? 1 : 0;
    });
    geometry.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geometry.setAttribute("aShape", new THREE.BufferAttribute(shape, 1));
    geometry.setAttribute("aBadge", new THREE.BufferAttribute(badge, 1));
    geometry.setAttribute("aDim", new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aHot", new THREE.BufferAttribute(hot, 1).setUsage(THREE.DynamicDrawUsage));
    this.hide = new Float32Array(n);
    geometry.setAttribute("aHide", new THREE.BufferAttribute(this.hide, 1).setUsage(THREE.DynamicDrawUsage));
    this.fire = new Float32Array(n);
    this.fireLive = false;
    geometry.setAttribute("aFire", new THREE.BufferAttribute(this.fire, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...this.shared,
        uBadge: { value: new THREE.Color() },
        uBadgeFill: { value: new THREE.Color() },
      },
      alphaToCoverage: true,
      depthTest: true,
      depthWrite: true,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.group.add(this.points);

    this.glow = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: GLOW_VERTEX,
        fragmentShader: GLOW_FRAGMENT,
        uniforms: { ...this.shared, uRest: { value: 0.16 }, uGlow: { value: 0.8 }, uSignal: { value: new THREE.Color() } },
        transparent: true,
        depthTest: true,
        depthWrite: false,
      }),
    );
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 0;
    this.group.add(this.glow);
  }

  _buildEdges() {
    const { edges } = this.model;
    this.lines = {};
    this.edgeSlots = new Array(edges.length); // edge index -> [type, slot]
    // Tens of thousands of grey source lines would bury the nodes, so they thin out as the graph grows.
    const sourceFade = THREE.MathUtils.clamp(1.15 - edges.length / 20000, 0.4, 1);
    for (const type of EDGE_ORDER) {
      const list = [];
      edges.forEach((edge, i) => {
        if (edge.type === type) {
          this.edgeSlots[i] = list.length;
          list.push(i);
        }
      });
      if (list.length === 0) continue;
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(new Float32Array(list.length * 6));
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
      const material = new LineMaterial({
        linewidth: EDGE_STYLE[type].width,
        transparent: true,
        opacity: EDGE_STYLE[type].opacity * (type === "source" ? sourceFade : 1),
        depthWrite: false,
        fog: true,
        ...(type === "bridge" ? { dashed: true, dashSize: 18, gapSize: 12 } : {}),
      });
      const mesh = new LineSegments2(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.userData.edges = list;
      mesh.userData.opacity = mesh.material.opacity;
      this.lines[type] = mesh;
      this.group.add(mesh);
    }

    // Arrowheads on "updates": older memory -> newer memory.
    const updates = this.lines.updates?.userData.edges ?? [];
    if (updates.length) {
      const cone = new THREE.ConeGeometry(5, 15, 10);
      cone.rotateX(Math.PI / 2); // point along +Z
      this.arrows = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ fog: true }), updates.length);
      this.arrows.frustumCulled = false;
      this.arrows.renderOrder = 1;
      this.group.add(this.arrows);
    }

    // Highlight overlay for the selected / hovered node's links.
    const hGeometry = new LineSegmentsGeometry();
    hGeometry.setPositions(new Float32Array(6));
    hGeometry.setColors(new Float32Array(6));
    hGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    this.highlight = new LineSegments2(
      hGeometry,
      new LineMaterial({ linewidth: 2.4, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, fog: false }),
    );
    this.highlight.frustumCulled = false;
    this.highlight.renderOrder = 3;
    this.highlight.visible = false;
    this.group.add(this.highlight);
    this._syncEdges();
  }

  /** Apply theme colours to every buffer. */
  _paint() {
    const c = this.colors;
    if (!c || !this.points) return;
    const { nodes } = this.model;
    const stroke = this.points.geometry.attributes.aStroke;
    const fill = this.points.geometry.attributes.aFill;
    const tmp = new THREE.Color();
    const bgColor = new THREE.Color(c.bg);
    const strokeFor = { default: c.memStroke, recent: c.recent, expiring: c.expiring, forgotten: c.forgotten };
    nodes.forEach((node, i) => {
      tmp.set(node.kind === "document" ? c.doc : strokeFor[node.status] ?? c.memStroke);
      // Documents that produced no memories stay in the background.
      if (node.kind === "document" && node.degree === 0) tmp.lerp(bgColor, 0.5);
      stroke.setXYZ(i, tmp.r, tmp.g, tmp.b);
      tmp.set(node.kind === "document" ? c.doc : c.memFill);
      fill.setXYZ(i, tmp.r, tmp.g, tmp.b);
    });
    stroke.needsUpdate = true;
    fill.needsUpdate = true;
    const u = this.points.material.uniforms;
    u.uBg.value.set(c.bg);
    u.uBadge.value.set(c.updates);
    u.uBadgeFill.value.set(c.surface);
    const edgeColor = { source: c.edgeSource, derives: c.derives, updates: c.updates, extends: c.related, bridge: c.signal };
    for (const [type, mesh] of Object.entries(this.lines)) mesh.material.color.set(edgeColor[type]);
    this.arrows?.material.color.set(c.updates);
    // Glow and signals add light on a dark background, and lay colour over a light one.
    const dark = c.name === "dark";
    if (this.glow) {
      this.glow.material.uniforms.uSignal.value.set(c.signal);
      this.glow.material.uniforms.uGlow.value = dark ? 0.95 : 0.7;
      this.glow.material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      this.glow.material.needsUpdate = true;
    }
    this.signalColors = [c.signal, c.derives, c.updates, c.related].map((hex) => new THREE.Color(hex));
    if (this.signals) {
      this.signals.material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      this.signals.material.needsUpdate = true;
      for (let k = 0; k < this.sigMax; k++) this._colorSignal(k);
    }
    this._refreshHighlight();
  }

  // ---------- layout ----------

  _startLayout() {
    const { nodes } = this.model;
    const edges = this.model.edges.filter((e) => e.type !== "bridge"); // bridges are drawn, they do not pull
    const typeIndex = { source: 0, derives: 1, updates: 2, extends: 3 };
    const spec = {
      count: nodes.length,
      linkS: Uint32Array.from(edges, (e) => e.s),
      linkT: Uint32Array.from(edges, (e) => e.t),
      linkType: Uint8Array.from(edges, (e) => typeIndex[e.type]),
      group: Uint16Array.from(nodes, (node) => node.group ?? 0),
      groupCount: this.model.groups?.length ?? 1,
      cluster: Uint32Array.from(nodes, (node) => node.cluster),
    };
    this.settled = false;
    this.layoutDone = false;
    this.target = null;
    this.group.visible = false;
    const run = ++this.layoutRun;
    const local = () => {
      this.localLayout = createLayout(spec);
      this._onLayout(this.localLayout.positions, this.localLayout.groups, this.localLayout.done);
    };
    let worker = null;
    if (WORKER_SOURCE && typeof Worker === "function") {
      try {
        GraphScene.workerUrl ??= URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
        worker = new Worker(GraphScene.workerUrl);
      } catch {
        worker = null;
      }
    }
    if (!worker) return local();
    this.worker = worker;
    worker.onmessage = (event) => {
      if (run === this.layoutRun) this._onLayout(event.data.positions, event.data.groups, event.data.done);
    };
    worker.onerror = () => {
      if (run !== this.layoutRun) return;
      worker.terminate();
      this.worker = null;
      this.target = null;
      local();
    };
    worker.postMessage({ type: "start", spec });
  }

  /** New positions from the layout. The view eases towards them, so the graph grows smoothly at any size. */
  _onLayout(positions, groups, done) {
    if (!this.points) return;
    const first = !this.target;
    this.target = positions;
    this.groupInfo = groups;
    this.layoutDone = done;
    if (first) {
      this.positions.set(positions);
      this._applyLayout();
      this.group.visible = true;
      this.fit(false);
    }
    this.needsRender = true;
  }

  _applyLayout() {
    this.points.geometry.attributes.position.needsUpdate = true;
    this._syncEdges();
    this._measure();
  }

  _finishLayout() {
    this.settled = true;
    this.worker?.terminate();
    this.worker = null;
    this.localLayout = null;
    if (!this.userMoved) this.fit(!prefersReducedMotion());
    this.needsRender = true;
    this.hooks.onSettle?.();
  }

  _tickLayout() {
    if (this.settled || !this.target) return;
    const local = this.localLayout;
    if (local && !local.done) {
      const start = performance.now();
      do local.tick();
      while (performance.now() - start < 7 && !local.done);
      this.layoutDone = local.done;
    }
    const p = this.positions;
    const t = this.target;
    if (prefersReducedMotion()) {
      // No settling animation: wait quietly, then show the finished layout.
      if (!this.layoutDone) return;
      p.set(t);
      this._applyLayout();
      this._finishLayout();
      return;
    }
    let far = 0;
    for (let i = 0; i < p.length; i++) {
      const d = t[i] - p[i];
      p[i] += d * 0.2;
      if (d > far) far = d;
      else if (-d > far) far = -d;
    }
    const arrived = this.layoutDone && far < 0.5;
    if (arrived) p.set(t);
    this._applyLayout();
    if (!this.userMoved && !this.tween) this._frame(0.12);
    if (arrived) this._finishLayout();
    this.needsRender = true;
  }

  // ---------- signals ----------

  /** Draw every node bigger or smaller: 1 is the normal size. */
  setNodeScale(scale) {
    this.shared.uNodeScale.value = THREE.MathUtils.clamp(Number(scale) || 1, 0.25, 4);
    this.needsRender = true;
  }

  /** Show only some nodes: mask[i] = 1 keeps node i, null shows everything. Links to hidden nodes hide too. */
  setVisibility(mask, refit = false) {
    if (!this.points) return;
    const { edges } = this.model;
    const hide = this.hide;
    for (let i = 0; i < hide.length; i++) hide[i] = mask && !mask[i] ? 1 : 0;
    this.points.geometry.attributes.aHide.needsUpdate = true;
    edges.forEach((e, i) => {
      this.edgeLive[i] = hide[e.s] || hide[e.t] ? 0 : 1;
    });
    if (this.hovered >= 0 && hide[this.hovered]) this._setHover(-1);
    if (this.selected >= 0 && hide[this.selected]) this.select(-1);
    this._refreshSignalEdges();
    this._syncEdges();
    this._measure();
    this._refreshEmphasis();
    if (refit && this.target) this.fit(true);
    this.needsRender = true;
  }

  /** Highlight a search result: { level: Uint8Array (2 = match, 1 = on its path, 0 = other), edges: number[] }, or null. */
  setSearch(search) {
    this.search = search;
    if (!this.points) return;
    this._refreshSignalEdges();
    this._refreshEmphasis();
  }

  /** How strongly the links are drawn: 0 hides them, 1 is normal, 2 is brightest. */
  setEdgeBrightness(value) {
    this.edgeBrightness = THREE.MathUtils.clamp(Number.isFinite(Number(value)) ? Number(value) : 1, 0, 2);
    if (this.points) this._refreshEmphasis();
    this.needsRender = true;
  }

  /** Let the graph turn slowly while nobody is touching it. */
  setAutoRotate(on) {
    this.autoRotate = Boolean(on);
  }

  /** Signals only travel on links that are visible, and during a search only along the matching path. */
  _refreshSignalEdges() {
    const count = this.model.edges.length;
    this.edgeSignal = new Uint8Array(count);
    const list = [];
    const from = this.search ? this.search.edges : null;
    if (from) {
      for (const ei of from) {
        if (!this.edgeLive[ei]) continue;
        this.edgeSignal[ei] = 1;
        list.push(ei);
      }
    } else {
      for (let ei = 0; ei < count; ei++) {
        if (!this.edgeLive[ei]) continue;
        this.edgeSignal[ei] = 1;
        list.push(ei);
      }
    }
    this.signalList = Int32Array.from(list);
  }

  /** Turn the moving signals on or off. */
  setSignals(on) {
    this.signalsOn = Boolean(on);
    this.needsRender = true;
  }

  /** volume and speed, each 0..1: how many signals travel and how fast. */
  setActivity(volume, speed) {
    const unit = (v, fallback) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
    this.activity.volume = unit(volume, this.activity.volume);
    this.activity.speed = unit(speed, this.activity.speed);
  }

  _buildSignals() {
    const edgeCount = this.model.edges.length;
    this.sigMax = Math.min(5000, edgeCount * 2, Math.max(60, Math.round(edgeCount * 0.2)));
    this.sigActive = 0;
    if (!this.sigMax) return;
    const m = this.sigMax;
    this.sigEdge = new Int32Array(m);
    this.sigDir = new Int8Array(m);
    this.sigT = new Float32Array(m);
    this.sigPace = new Float32Array(m);
    const fade = new Float32Array(m * TRAIL);
    for (let i = 0; i < fade.length; i++) fade[i] = [1, 0.55, 0.28][i % TRAIL];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(m * TRAIL * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(m * TRAIL * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    geometry.setDrawRange(0, 0);
    this.signals = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: SIGNAL_VERTEX,
        fragmentShader: SIGNAL_FRAGMENT,
        uniforms: { ...this.shared, uAlpha: { value: 1 } },
        transparent: true,
        depthTest: true,
        depthWrite: false,
      }),
    );
    this.signals.frustumCulled = false;
    this.signals.renderOrder = 4;
    this.group.add(this.signals);
  }

  _colorSignal(k) {
    const type = this.model.edges[this.sigEdge[k]]?.type;
    const color = this.signalColors?.[type === "derives" ? 1 : type === "updates" ? 2 : type === "extends" ? 3 : 0];
    if (!color || !this.signals) return;
    const attribute = this.signals.geometry.attributes.aColor;
    for (let j = 0; j < TRAIL; j++) attribute.setXYZ(k * TRAIL + j, color.r, color.g, color.b);
    attribute.needsUpdate = true;
  }

  /** Put signal k on a link: one leaving `fromNode` (a signal passed on), or any link (a new signal). */
  _spawnSignal(k, fromNode = -1, avoidEdge = -1, anywhere = false) {
    const { edges, neighbors } = this.model;
    let edge = -1;
    if (fromNode >= 0) {
      const list = neighbors[fromNode];
      for (let attempt = 0; attempt < 4 && edge < 0; attempt++) {
        const candidate = list[Math.floor(Math.random() * list.length)];
        if (this.edgeSignal[candidate] && (candidate !== avoidEdge || attempt === 3)) edge = candidate;
      }
    }
    if (edge >= 0) this.sigDir[k] = edges[edge].s === fromNode ? 1 : -1;
    else {
      edge = this.signalList[Math.floor(Math.random() * this.signalList.length)];
      // Document -> memory and older -> newer have a direction; the others run both ways.
      const type = edges[edge].type;
      this.sigDir[k] = type === "source" || type === "updates" || Math.random() < 0.5 ? 1 : -1;
    }
    this.sigEdge[k] = edge;
    this.sigT[k] = anywhere ? Math.random() : 0;
    this.sigPace[k] = 0.7 + Math.random() * 0.6;
    this._colorSignal(k);
  }

  _updateSignals(dt) {
    const { edges } = this.model;
    const fire = this.fire;
    // Nodes that fired fade back to rest.
    if (this.fireLive) {
      const decay = Math.exp(-dt * 4.5);
      let any = false;
      for (let i = 0; i < fire.length; i++) {
        if (fire[i] === 0) continue;
        fire[i] = fire[i] < 0.01 ? 0 : fire[i] * decay;
        any = true;
      }
      this.fireLive = any;
      this.points.geometry.attributes.aFire.needsUpdate = true;
    }
    if (!this.signals) return;
    if (this.signalList.length === 0) {
      this.sigActive = 0;
      this.signals.geometry.setDrawRange(0, 0);
      return;
    }

    const ease = Math.min(1, dt * 1.6);
    this.level.volume += (this.activity.volume - this.level.volume) * ease;
    this.level.speed += (this.activity.speed - this.level.speed) * ease;
    const want = Math.max(1, Math.min(this.signalList.length * 2, Math.round(this.sigMax * (0.08 + 0.92 * Math.pow(this.level.volume, 0.8)))));
    const step = Math.max(1, Math.ceil(this.sigMax * dt * 0.9));
    if (want > this.sigActive) {
      const next = Math.min(want, this.sigActive + step);
      for (let k = this.sigActive; k < next; k++) this._spawnSignal(k, -1, -1, true);
      this.sigActive = next;
    } else if (want < this.sigActive) this.sigActive = Math.max(want, this.sigActive - step);

    const speed = 70 + 520 * this.level.speed; // world units per second
    const gap = 7 + speed * 0.035;             // faster signals leave longer tails
    const p = this.positions;
    const out = this.signals.geometry.attributes.position.array;
    for (let k = 0; k < this.sigActive; k++) {
      if (!this.edgeSignal[this.sigEdge[k]]) this._spawnSignal(k, -1, -1, true); // its link was hidden or left the search
      let e = edges[this.sigEdge[k]];
      let a = this.sigDir[k] > 0 ? e.s : e.t;
      let b = this.sigDir[k] > 0 ? e.t : e.s;
      let dx = p[b * 3] - p[a * 3];
      let dy = p[b * 3 + 1] - p[a * 3 + 1];
      let dz = p[b * 3 + 2] - p[a * 3 + 2];
      let length = Math.hypot(dx, dy, dz) || 1;
      let t = this.sigT[k] + (dt * speed * this.sigPace[k]) / length;
      if (t >= 1) {
        // Arrived: the node fires, and usually passes the signal on to one of its other links.
        fire[b] = 1;
        this.fireLive = true;
        if (Math.random() < 0.7) this._spawnSignal(k, b, this.sigEdge[k]);
        else this._spawnSignal(k);
        e = edges[this.sigEdge[k]];
        a = this.sigDir[k] > 0 ? e.s : e.t;
        b = this.sigDir[k] > 0 ? e.t : e.s;
        dx = p[b * 3] - p[a * 3];
        dy = p[b * 3 + 1] - p[a * 3 + 1];
        dz = p[b * 3 + 2] - p[a * 3 + 2];
        length = Math.hypot(dx, dy, dz) || 1;
        t = 0;
      }
      this.sigT[k] = t;
      for (let j = 0; j < TRAIL; j++) {
        const at = Math.max(0, t - (j * gap) / length);
        const o = (k * TRAIL + j) * 3;
        out[o] = p[a * 3] + dx * at;
        out[o + 1] = p[a * 3 + 1] + dy * at;
        out[o + 2] = p[a * 3 + 2] + dz * at;
      }
    }
    this.signals.geometry.attributes.position.needsUpdate = true;
    this.signals.geometry.setDrawRange(0, this.sigActive * TRAIL);
    this.signals.material.uniforms.uAlpha.value = this.selected >= 0 ? 0.55 : 1;
  }

  _stopSignals() {
    if (this.signals?.geometry.drawRange.count) {
      this.signals.geometry.setDrawRange(0, 0);
      this.sigActive = 0;
      this.needsRender = true;
    }
    if (this.fireLive) {
      this.fire.fill(0);
      this.fireLive = false;
      this.points.geometry.attributes.aFire.needsUpdate = true;
      this.needsRender = true;
    }
  }

  _syncEdges() {
    const { edges } = this.model;
    const p = this.positions;
    for (const mesh of Object.values(this.lines)) {
      const buffer = mesh.geometry.attributes.instanceStart.data;
      const array = buffer.array;
      mesh.userData.edges.forEach((edgeIndex, slot) => {
        const e = edges[edgeIndex];
        const o = slot * 6;
        const end = this.edgeLive[edgeIndex] ? e.t : e.s; // a hidden link collapses to nothing
        array[o] = p[e.s * 3];
        array[o + 1] = p[e.s * 3 + 1];
        array[o + 2] = p[e.s * 3 + 2];
        array[o + 3] = p[end * 3];
        array[o + 4] = p[end * 3 + 1];
        array[o + 5] = p[end * 3 + 2];
      });
      buffer.needsUpdate = true;
      if (mesh.material.dashed) mesh.computeLineDistances();
    }
    if (this.arrows) {
      const m = new THREE.Matrix4();
      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      const none = new THREE.Vector3(0, 0, 0);
      const forward = new THREE.Vector3(0, 0, 1);
      this.lines.updates.userData.edges.forEach((edgeIndex, slot) => {
        const e = edges[edgeIndex];
        from.fromArray(p, e.s * 3);
        to.fromArray(p, e.t * 3);
        dir.subVectors(to, from);
        const length = dir.length() || 1;
        dir.divideScalar(length);
        q.setFromUnitVectors(forward, dir);
        to.addScaledVector(dir, -Math.min(length * 0.45, NODE_SIZE.memory * 0.5 + 12));
        this.arrows.setMatrixAt(slot, m.compose(to, q, this.edgeLive[edgeIndex] ? one : none));
      });
      this.arrows.instanceMatrix.needsUpdate = true;
    }
    if (this.highlight?.visible) this._refreshHighlight();
  }

  _measure() {
    const p = this.positions;
    const hide = this.hide;
    const total = p.length / 3;
    let n = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < total; i++) {
      if (hide[i]) continue;
      n++;
      cx += p[i * 3];
      cy += p[i * 3 + 1];
      cz += p[i * 3 + 2];
    }
    if (n === 0) return;
    cx /= n;
    cy /= n;
    cz /= n;
    let max = 0;
    for (let i = 0; i < total; i++) {
      if (hide[i]) continue;
      const d = (p[i * 3] - cx) ** 2 + (p[i * 3 + 1] - cy) ** 2 + (p[i * 3 + 2] - cz) ** 2;
      if (d > max) max = d;
    }
    this.center.set(cx, cy, cz);
    this.radius = Math.sqrt(max) + NODE_SIZE.document;
  }

  // ---------- camera ----------

  _fitDistance(radius = this.radius) {
    const vFov = (FOV * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    return (radius * 1.08) / Math.sin(Math.min(vFov, hFov) / 2);
  }

  /** Fly to one namespace's lobe. */
  focusGroup(index, animate = true) {
    const info = this.groupInfo;
    if (!info || index < 0 || index * 4 >= info.length) return;
    this.userMoved = true;
    this._flyTo(new THREE.Vector3(info[index * 4], info[index * 4 + 1], info[index * 4 + 2]), this._fitDistance(info[index * 4 + 3]), animate);
  }

  /** Where a lobe's top edge sits on screen (CSS px), for its label. */
  groupScreen(index) {
    const info = this.groupInfo;
    if (!info || !this.group.visible) return { visible: false };
    const centre = new THREE.Vector3(info[index * 4], info[index * 4 + 1], info[index * 4 + 2]);
    const radius = info[index * 4 + 3];
    const distance = this.camera.position.distanceTo(centre);
    const v = centre.project(this.camera);
    const h = this.container.clientHeight || 1;
    const unit = h / 2 / Math.tan((FOV * Math.PI) / 360);
    return {
      x: (v.x * 0.5 + 0.5) * this.container.clientWidth,
      y: (1 - (v.y * 0.5 + 0.5)) * h - (radius * unit) / distance,
      visible: v.z < 1 && distance > radius * 1.3,
    };
  }

  get distance() {
    return this.camera.position.distanceTo(this.controls.target);
  }

  /** 100% = one world unit is one CSS pixel (a memory is 30px wide). */
  get zoomPercent() {
    const h = this.container.clientHeight || 1;
    const unit = h / 2 / Math.tan((FOV * Math.PI) / 360);
    return (unit / this.distance) * 100;
  }

  /** Follow the graph while it settles, without a tween. */
  _frame(rate) {
    const target = this.controls.target;
    target.lerp(this.center, rate);
    const want = this._fitDistance();
    const dir = this.camera.position.clone().sub(target);
    const dist = dir.length();
    dir.multiplyScalar((dist + (want - dist) * rate) / dist);
    this.camera.position.copy(target).add(dir);
  }

  _flyTo(target, distance, animate = true) {
    const from = { target: this.controls.target.clone(), distance: this.distance };
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.lengthSq() === 0) dir.set(0, 0, 1);
    const apply = (t) => {
      const tg = from.target.clone().lerp(target, t);
      // Zoom feels even when it moves in equal ratios, not equal distances.
      const d = from.distance * Math.pow(distance / from.distance, t);
      this.controls.target.copy(tg);
      this.camera.position.copy(tg).addScaledVector(dir, d);
      this.needsRender = true;
    };
    if (!animate || prefersReducedMotion()) {
      this.tween = null;
      apply(1);
      this.controls.update();
      this._emitZoom();
      return;
    }
    this.tween = { start: performance.now(), duration: 320, apply };
  }

  fit(animate = true) {
    if (!this.model?.nodes.length) return;
    this._flyTo(this.center.clone(), this._fitDistance(), animate);
  }

  centerView(animate = true) {
    if (!this.model?.nodes.length) return;
    this._flyTo(this.center.clone(), this.distance, animate);
  }

  zoomBy(factor, animate = true) {
    const d = THREE.MathUtils.clamp(this.distance / factor, this.controls.minDistance, this.controls.maxDistance);
    this.userMoved = true;
    this._flyTo(this.controls.target.clone(), d, animate);
  }

  focusNode(index, animate = true) {
    if (!this.model?.nodes[index]) return;
    const target = new THREE.Vector3().fromArray(this.positions, index * 3);
    this.userMoved = true;
    this._flyTo(target, Math.min(this.distance, Math.max(520, this._fitDistance() * 0.42)), animate);
  }

  // ---------- picking, hover, selection ----------

  _bindPointer(canvas) {
    let down = null;
    canvas.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      this._pointer = { x: e.clientX, y: e.clientY };
      this._pickQueued = true;
    });
    canvas.addEventListener("pointerleave", () => {
      this._pointer = null;
      this._setHover(-1);
    });
    canvas.addEventListener("pointerup", (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 600;
      down = null;
      if (moved > 6 || !quick || e.button !== 0) return;
      const hit = this.pick(e.clientX, e.clientY, e.pointerType === "touch" ? 14 : 6);
      this.select(hit);
    });
    canvas.addEventListener("dblclick", (e) => {
      const hit = this.pick(e.clientX, e.clientY, 6);
      if (hit >= 0) this.focusNode(hit);
    });
  }

  /** Nearest node under a client-space point, or -1. */
  pick(clientX, clientY, slack = 6) {
    if (!this.model?.nodes.length) return -1;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const w = rect.width;
    const h = rect.height;
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const unit = h / 2 / Math.tan((FOV * Math.PI) / 360);
    const p = this.positions;
    const { nodes } = this.model;
    const scale = this.shared.uNodeScale.value;
    let best = -1;
    let bestDepth = Infinity;
    const hide = this.hide;
    for (let i = 0; i < nodes.length; i++) {
      if (hide[i]) continue;
      const px = p[i * 3];
      const py = p[i * 3 + 1];
      const pz = p[i * 3 + 2];
      const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
      if (cw <= 0) continue;
      const sx = ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((m[1] * px + m[5] * py + m[9] * pz + m[13]) / cw * 0.5 + 0.5)) * h;
      const r = Math.max(4, (NODE_SIZE[nodes[i].kind] * unit) / cw / 2) * scale + slack;
      if (Math.abs(sx - x) > r || Math.abs(sy - y) > r) continue;
      if (cw < bestDepth) {
        bestDepth = cw;
        best = i;
      }
    }
    return best;
  }

  /** Where a node sits on screen (CSS px, relative to the container). */
  screenPosition(index) {
    const v = new THREE.Vector3().fromArray(this.positions, index * 3).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.container.clientWidth,
      y: (1 - (v.y * 0.5 + 0.5)) * this.container.clientHeight,
      visible: v.z < 1,
    };
  }

  _setHover(index) {
    if (index === this.hovered) return;
    this.hovered = index;
    this.renderer.domElement.style.cursor = index >= 0 ? "pointer" : "grab";
    this._refreshEmphasis();
    this.hooks.onHover?.(index);
  }

  select(index) {
    if (index === this.selected) return;
    this.selected = index;
    this._refreshEmphasis();
    this.hooks.onSelect?.(index);
  }

  _refreshEmphasis() {
    if (!this.points) return;
    const { nodes, edges, neighbors } = this.model;
    const dim = this.points.geometry.attributes.aDim;
    const hot = this.points.geometry.attributes.aHot;
    const focus = this.selected >= 0 ? this.selected : this.hovered;
    // A search dims everything off the matching path, until a node is selected.
    const level = this.selected < 0 ? this.search?.level : null;
    const dimOthers = this.selected >= 0 || Boolean(level);
    const keep = new Set();
    if (focus >= 0) {
      keep.add(focus);
      for (const ei of neighbors[focus]) {
        if (!this.edgeLive[ei]) continue;
        keep.add(edges[ei].s);
        keep.add(edges[ei].t);
      }
    }
    for (let i = 0; i < nodes.length; i++) {
      dim.array[i] = dimOthers && !keep.has(i) && !(level && level[i]) ? 1 : 0;
      hot.array[i] = i === this.selected ? 1.45 : i === this.hovered ? 1.3 : level && level[i] === 2 ? 1.25 : 1;
    }
    dim.needsUpdate = true;
    hot.needsUpdate = true;
    for (const [type, mesh] of Object.entries(this.lines)) {
      const k = this.edgeBrightness;
      mesh.material.opacity = Math.min(1, mesh.userData.opacity * k) * (dimOthers ? 0.16 : 1);
      // Past 100% the lines also thicken, since a line cannot be more than fully opaque.
      mesh.material.linewidth = EDGE_STYLE[type].width * (k > 1 ? 1 + (k - 1) * 0.9 : 1);
      mesh.visible = k > 0.005;
    }
    if (this.arrows) {
      this.arrows.material.transparent = dimOthers;
      this.arrows.material.opacity = dimOthers ? 0.2 : 1;
      this.arrows.material.needsUpdate = true;
    }
    this._refreshHighlight();
    this.needsRender = true;
  }

  _refreshHighlight() {
    if (!this.highlight || !this.model || !this.colors) return;
    const focus = this.selected >= 0 ? this.selected : this.hovered;
    let list = focus >= 0 ? this.model.neighbors[focus].filter((ei) => this.edgeLive[ei]) : [];
    if (this.selected < 0 && this.search) list = this.search.edges.slice(0, 8000).concat(list);
    if (list.length === 0) {
      this.highlight.visible = false;
      return;
    }
    const c = this.colors;
    const edgeColor = { source: c.edgeSourceStrong, derives: c.derives, updates: c.updates, extends: c.related, bridge: c.signal };
    const positions = new Float32Array(list.length * 6);
    const colors = new Float32Array(list.length * 6);
    const tmp = new THREE.Color();
    const p = this.positions;
    list.forEach((ei, k) => {
      const e = this.model.edges[ei];
      positions.set([p[e.s * 3], p[e.s * 3 + 1], p[e.s * 3 + 2], p[e.t * 3], p[e.t * 3 + 1], p[e.t * 3 + 2]], k * 6);
      tmp.set(edgeColor[e.type]);
      colors.set([tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b], k * 6);
    });
    this.highlight.geometry.dispose();
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(positions);
    geometry.setColors(colors);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    this.highlight.geometry = geometry;
    this.highlight.visible = true;
  }

  // ---------- frame loop ----------

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.needsRender = true;
    this._emitZoom();
  }

  _emitZoom() {
    const z = this.zoomPercent;
    if (Math.abs(z - (this._lastZoom ?? -1)) > 0.05) {
      this._lastZoom = z;
      this.hooks.onZoom?.(z);
    }
  }

  _loop(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._loop);
    if (!this.visible || document.hidden) return;

    this._tickLayout();
    const dt = Math.min(0.05, (now - (this._last ?? now)) / 1000);
    this._last = now;
    if (this.points && this.group.visible && this.signalsOn && !prefersReducedMotion()) {
      this._updateSignals(dt);
      if (this.sigActive || this.fireLive) this.needsRender = true;
    } else if (this.points) this._stopSignals();

    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.duration);
      this.tween.apply(1 - Math.pow(1 - t, 3));
      if (t >= 1) this.tween = null;
    }
    this.controls.minDistance = 40;
    this.controls.maxDistance = Math.max(4000, this.radius * 12);
    // Turn slowly while nobody is touching the graph; hold still for a hovered or selected node.
    const idle = !this.dragging && performance.now() - this.lastTouch > 2500;
    this.controls.autoRotate = this.autoRotate && idle && this.selected < 0 && this.hovered < 0 && !this.tween && this.group.visible && !prefersReducedMotion();
    this.controls.autoRotateSpeed = 0.3;
    this.controls.update(dt);
    if (this.controls.autoRotate && this._pointer) this._pickQueued = true;

    if (this._pickQueued && this._pointer) {
      this._pickQueued = false;
      this._setHover(this.pick(this._pointer.x, this._pointer.y));
    }
    if (!this.needsRender) return;
    this.needsRender = false;

    const dist = this.camera.position.distanceTo(this.center);
    const near = Math.max(dist - this.radius * 0.6, dist * 0.3);
    const far = dist + this.radius * 1.9;
    this.scene.fog.near = near;
    this.scene.fog.far = far + (far - near) * 0.4; // lines never fade out completely
    if (this.points) {
      const u = this.shared;
      const pr = this.renderer.getPixelRatio();
      u.uPixelRatio.value = pr;
      u.uScale.value = ((this.container.clientHeight || 1) / 2 / Math.tan((FOV * Math.PI) / 360)) * pr;
      u.uFogNear.value = near;
      u.uFogFar.value = far;
    }
    this.renderer.render(this.scene, this.camera);
    this._emitZoom();
    this.hooks.onFrame?.();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._raf);
    this.resizeObserver.disconnect();
    this.intersection.disconnect();
    this._clear();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
