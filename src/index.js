// <memory-graph-3d endpoint="/api/memory-graph"></memory-graph-3d>
// A framework-free custom element: works in plain HTML, React, Vue, Svelte, anything.

import { GraphScene } from "./scene.js";
import { buildModel, versionChain } from "./model.js";
import { resolveColors, cssVariables } from "./theme.js";
import { STYLES } from "./styles.js";

const ICON = {
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  minus: '<svg viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.5 6h7"/></svg>',
  plus: '<svg viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.5 6h7M6 2.5v7"/></svg>',
  close: '<svg viewBox="0 0 14 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m3 3 8 8M11 3l-8 8"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  find: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2" fill="currentColor"/></svg>',
  check: '<svg class="tick" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.5 7.5 3 3 6-7"/></svg>',
  connections: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width=".8"><path d="M3 3h6M3 3l3 6M9 3 6 9" fill="none"/><circle cx="3" cy="3" r="1.5" stroke="none"/><circle cx="9" cy="3" r="1.5" stroke="none"/><circle cx="6" cy="9" r="1.5" stroke="none"/></g></svg>',
};
const hexIcon = (stroke, fill = "var(--c-mem-fill)") =>
  `<svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,1.2 10.4,3.6 10.4,8.4 6,10.8 1.6,8.4 1.6,3.6" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/></svg>`;
const updateIcon = () =>
  `<svg width="15" height="15" viewBox="0 0 14 14" aria-hidden="true"><polygon points="6.4,2.4 11,4.9 11,9.9 6.4,12.4 1.8,9.9 1.8,4.9" fill="var(--c-mem-fill)" stroke="var(--c-mem-stroke)" stroke-width="1"/><circle cx="10.4" cy="3.6" r="2.6" fill="var(--c-surface)" stroke="var(--c-updates)" stroke-width="1"/><circle cx="10.4" cy="3.6" r=".9" fill="var(--c-updates)"/></svg>`;
const lineIcon = (color, arrow = false) =>
  `<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M1.5 6H${arrow ? 12 : 14.5}" stroke="${color}" stroke-width="2" stroke-linecap="round"/>${arrow ? `<path d="m10 3 4 3-4 3" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ""}</svg>`;

const hexSmall = () => el("span", { html: hexIcon("var(--c-mem-stroke)"), style: "display:contents" });
const hexLarge = () => el("span", { class: "hex-large", html: hexIcon("var(--c-mem-stroke)") });

const dashIcon = (color) =>
  `<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M1.5 6h13" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 3.4"/></svg>`;

const MESSAGES = {
  not_signed_in: ["Sign in to see your memory graph", "Your sign-in has ended. Nothing was lost."],
  namespace_denied: ["You don't have access to this space", "Pick another space, or ask its owner to share it with you."],
  rate_limited: ["Supermemory is busy right now", "Too many requests in a short time. Wait a minute, then try again."],
  missing_key: ["The memory graph isn't connected yet", "The site owner needs to add a Supermemory API key on the server."],
  bad_key: ["The memory graph isn't connected", "The site's Supermemory key was refused. The site owner needs to replace it."],
  offline: ["Can't reach the server", "Check your connection. Nothing was lost."],
  no_webgl: ["3D isn't available in this browser", "Turn on hardware acceleration (WebGL), or open this page in another browser."],
  fallback: ["The memory graph didn't load", "Nothing was changed. Try again in a moment."],
};

const numberFormat = new Intl.NumberFormat();
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === "class") node.className = value;
    else if (key === "html") node.innerHTML = value; // only ever our own static icons
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

function ago(ms) {
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

function nodeTitle(node) {
  if (node.kind === "document") return node.data.title || node.data.summary || `Untitled ${node.data.type || "document"}`;
  return node.data.memory || "Empty memory";
}

// Importing this file on a server (SSR) must not throw.
const Base = typeof HTMLElement === "undefined" ? class {} : HTMLElement;

export class MemoryGraph3D extends Base {
  static observedAttributes = ["endpoint", "namespace", "theme", "legend", "signals", "activity-endpoint", "node-size"];

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._model = null;
    this._loadId = 0;
    this._asOf = null;
    this._counts = new Map();
    this._settings = {};
    this._nsOff = new Set();
    this._query = "";
    this._hits = [];
  }

  // ---------- public API ----------

  /** Give the element a graph directly (raw { nodes, edges } or a documents array) instead of an endpoint. */
  set data(value) {
    this._setGraph(value, Date.now());
  }
  get data() {
    return this._raw ?? null;
  }
  get stats() {
    return this._model?.stats ?? null;
  }
  refresh() {
    return this._load(true);
  }
  /** Drive the signals yourself: { cpu, gpu }, each 0..1. cpu sets how many travel, gpu how fast. */
  set activity(value) {
    this._setActivity(value && typeof value === "object" ? value : null);
  }
  get activity() {
    return this._activity ?? null;
  }
  /** Fly to one namespace's part of the graph. */
  focusNamespace(name) {
    const index = this._model?.groups?.findIndex((g) => g.name === name) ?? -1;
    if (index >= 0) this._scene?.focusGroup(index);
  }
  fit() {
    this._scene?.fit();
  }
  center() {
    this._scene?.centerView();
  }
  zoomIn() {
    this._scene?.zoomBy(1.4);
  }
  zoomOut() {
    this._scene?.zoomBy(1 / 1.4);
  }
  /** Select a node by id; pass null to clear. */
  select(id, { focus = true } = {}) {
    const index = id == null ? -1 : this._model?.nodes.findIndex((n) => n.id === id) ?? -1;
    this._scene?.select(index);
    if (index >= 0 && focus) this._scene.focusNode(index);
  }

  // ---------- lifecycle ----------

  connectedCallback() {
    if (this._root) return;
    if (!this.hasAttribute("tabindex")) this.tabIndex = 0;
    if (!this.hasAttribute("role")) this.setAttribute("role", "application");
    if (!this.hasAttribute("aria-label")) this.setAttribute("aria-label", "3D memory graph. Drag to rotate, scroll to zoom. Press Z to fit, C to center.");
    this._render();
    this._applyTheme();
    this._media = matchMedia("(prefers-color-scheme: dark)");
    this._onScheme = () => this._applyTheme();
    this._media.addEventListener("change", this._onScheme);
    this._onKey = (e) => this._handleKey(e);
    window.addEventListener("keydown", this._onKey);
    this._freshTimer = setInterval(() => this._renderFresh(), 30000);
    this._loadSettings();
    this._applySettings();
    this._watchActivity();
    if (this._pending) {
      const pending = this._pending;
      this._pending = null;
      this._setGraph(pending.value, pending.at);
    } else if (this.getAttribute("endpoint")) this._load();
    else this._showState("empty-setup");
  }

  disconnectedCallback() {
    this._media?.removeEventListener("change", this._onScheme);
    window.removeEventListener("keydown", this._onKey);
    clearInterval(this._freshTimer);
    clearInterval(this._activityTimer);
    this._scene?.dispose();
    this._scene = null;
    this._root = null;
    this.shadowRoot.replaceChildren();
  }

  attributeChangedCallback(name, before, after) {
    if (!this._root || before === after) return;
    if (name === "theme") this._applyTheme();
    if (name === "endpoint" || name === "namespace") {
      this._load();
    }
    if (name === "legend") this._legend.dataset.open = String(after === "open");
    if (name === "signals" || name === "node-size") this._applySettings();
    if (name === "activity-endpoint") this._watchActivity();
  }

  // ---------- DOM ----------

  _render() {
    const style = el("style", { text: STYLES });
    this._stage = el("div", { class: "stage" });

    // Controls
    this._zoomOut = el("output", { text: "100%", "aria-live": "off" });
    const fit = el("button", { class: "pill", type: "button", "aria-keyshortcuts": "Z", onclick: () => this.fit() }, [el("span", { text: "Fit" }), el("kbd", { text: "Z" })]);
    const center = el("button", { class: "pill", type: "button", "aria-keyshortcuts": "C", onclick: () => this.center() }, [el("span", { text: "Center" }), el("kbd", { text: "C" })]);
    const zoom = el("div", { class: "pill zoom", role: "group", "aria-label": "Zoom" }, [
      this._zoomOut,
      el("button", { class: "step", type: "button", "aria-label": "Zoom out", html: ICON.minus, onclick: () => this.zoomOut() }),
      el("button", { class: "step", type: "button", "aria-label": "Zoom in", html: ICON.plus, onclick: () => this.zoomIn() }),
    ]);
    this._legendBody = el("div", { class: "legend-body", id: "legend-body" });
    this._legend = el("div", { class: "legend card", "data-open": String(this.getAttribute("legend") === "open") }, [
      el("button", {
        class: "legend-head", type: "button", "aria-controls": "legend-body",
        "aria-expanded": String(this.getAttribute("legend") === "open"),
        html: `${ICON.chevron}<span>Legend</span>`,
        onclick: (e) => {
          const open = this._legend.dataset.open !== "true";
          this._legend.dataset.open = String(open);
          e.currentTarget.setAttribute("aria-expanded", String(open));
        },
      }),
      this._legendBody,
    ]);
    const controls = el("div", { class: `controls${reducedMotion() ? "" : " enter"}` }, [fit, center, zoom, this._legend]);

    // Top-right
    this._fresh = el("span", { class: "pill fresh", hidden: "" });
    this._refreshBtn = el("button", { class: "pill", type: "button", hidden: "", html: `${ICON.refresh}<span>Refresh</span>`, onclick: () => this._load(true) });
    this._nsLabel = el("span", { text: "All namespaces" });
    this._nsMenu = el("div", { class: "menu card", role: "menu" });
    this._nsBtn = el("button", {
      class: "pill", type: "button", "aria-haspopup": "menu", "aria-expanded": "false",
      onclick: () => this._toggleMenu(),
    });
    this._nsBtn.innerHTML = ICON.tag;
    this._nsBtn.append(this._nsLabel);
    this._nsWrap = el("div", { class: "menu-wrap", hidden: "" }, [this._nsBtn, this._nsMenu]);
    this._settingsBtn = el("button", {
      class: "pill", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": "Settings",
      html: `${ICON.gear}<span class="wide">Settings</span>`, onclick: () => this._toggleSettings(),
    });
    this._settingsPanel = el("section", { class: "settings card", "aria-label": "Settings" });
    const top = el("div", { class: "top" }, [this._fresh, this._refreshBtn, this._nsWrap, this._settingsBtn]);

    // Search: type a topic, everything off its path dims.
    this._searchCount = el("span", { class: "count", "aria-live": "polite" });
    this._searchClear = el("button", { class: "icon-btn", type: "button", "aria-label": "Clear search", hidden: "", html: ICON.close, onclick: () => this._setQuery("", true) });
    this._searchInput = el("input", {
      type: "text", inputmode: "search", enterkeyhint: "search", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
      placeholder: "Find a topic or keyword", "aria-label": "Find memories by topic or keyword",
      oninput: () => {
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => this._setQuery(this._searchInput.value), 160);
      },
      onkeydown: (e) => {
        if (e.key === "Enter") {
          clearTimeout(this._searchTimer);
          if (this._searchInput.value !== this._query) this._setQuery(this._searchInput.value);
          this._stepHit(e.shiftKey ? -1 : 1);
        } else if (e.key === "Escape" && this._searchInput.value) {
          this._setQuery("", true);
          e.stopPropagation();
        }
      },
    });
    this._search = el("label", { class: "pill search", hidden: "" }, [el("span", { html: ICON.find, style: "display:contents" }), this._searchInput, this._searchCount, this._searchClear]);
    this._labels = el("div", { class: "labels" });
    this._detail = el("aside", { class: "detail card", "aria-label": "Selected item" });
    this._tip = el("div", { class: "tip card", role: "tooltip" });
    const touch = matchMedia("(pointer: coarse)").matches;
    this._hint = el("div", {
      class: "hint card",
      text: touch ? "Drag to rotate · Pinch to zoom · Two fingers to move" : "Drag to rotate · Scroll to zoom · Right-drag to move · Click a node",
    });
    this._state = el("div", { class: "state", role: "status" });
    this._live = el("div", { class: "sr", "aria-live": "polite" });

    this._root = el("div", { class: "root" }, [this._stage, this._labels, controls, this._search, top, this._hint, this._tip, this._detail, this._settingsPanel, this._state, this._live]);
    this.shadowRoot.replaceChildren(style, this._root);
    this._root.addEventListener("pointerdown", (e) => {
      if (!e.composedPath().includes(this._nsWrap)) this._toggleMenu(false);
      if (!e.composedPath().includes(this._settingsPanel) && !e.composedPath().includes(this._settingsBtn) && e.target !== this._stage.firstChild) this._toggleSettings(false);
    });
    this._renderLegend();

    try {
      this._scene = new GraphScene(this._stage, {
        onZoom: (z) => {
          this._zoomOut.textContent = `${z < 10 ? Math.max(1, Math.round(z)) : Math.round(z)}%`;
        },
        onInteract: () => {
          this._hint.dataset.gone = "true";
          this._toggleMenu(false);
          this._toggleSettings(false);
        },
        onHover: (index) => this._renderTip(index),
        onSelect: (index) => this._renderDetail(index),
        onFrame: () => {
          this._placeTip();
          this._placeLabels();
        },
      });
      this._scene.renderer.domElement.setAttribute("aria-hidden", "true");
    } catch (error) {
      this._scene = null;
      this._showState("error", "no_webgl", false);
    }
  }

  _applyTheme() {
    const colors = resolveColors(this, this.getAttribute("theme") || "light");
    this._colors = colors;
    this._root.style.cssText = cssVariables(colors);
    this.style.setProperty("color-scheme", colors.name);
    this._scene?.setColors(colors);
  }

  // ---------- data ----------

  async _load(fresh = false) {
    const endpoint = this.getAttribute("endpoint");
    if (!endpoint) return;
    const id = ++this._loadId;
    const hadGraph = Boolean(this._model?.nodes.length);
    if (!hadGraph) this._showState("loading");
    this._refreshBtn.disabled = true;
    try {
      const namespace = this.getAttribute("namespace");
      const post = async (body) => {
        const response = await fetch(endpoint, {
          method: "POST",
          credentials: "same-origin",
          redirect: "manual", // a redirect here means the sign-in has expired
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ ...body, ...(fresh ? { refresh: true } : {}) }),
        });
        if (response.type === "opaqueredirect") throw Object.assign(new Error("not_signed_in"), { code: "not_signed_in" });
        if (!response.ok) {
          const failed = await response.json().catch(() => null);
          const code = typeof failed?.error === "string" && MESSAGES[failed.error]
            ? failed.error
            : response.status === 401 ? "not_signed_in" : response.status === 403 ? "namespace_denied" : response.status === 429 ? "rate_limited" : "fallback";
          throw Object.assign(new Error(code), { code });
        }
        return response.json();
      };
      let data = await post({ paged: true, ...(namespace ? { namespace } : {}) });
      if (id !== this._loadId) return;
      if (data?.paged) {
        // A big graph arrives in parts: a few namespaces at a time, each one page-batch after another.
        const nodes = data.nodes ? [...data.nodes] : [];
        const edges = data.edges ? [...data.edges] : [];
        const queue = data.nodes ? [] : [...(data.namespaces ?? [])];
        const progress = () => {
          if (this._progress?.isConnected) this._progress.textContent = `${numberFormat.format(nodes.length)} items so far`;
        };
        const follow = async (ns, cursor) => {
          while (cursor !== null && id === this._loadId) {
            const part = await post({ paged: true, namespace: ns, ...(cursor ? { cursor } : {}) });
            for (const node of part.nodes ?? []) nodes.push(node);
            for (const edge of part.edges ?? []) edges.push(edge);
            cursor = part.nextCursor ?? null;
            progress();
          }
        };
        const worker = async () => {
          while (queue.length && id === this._loadId) await follow(queue.shift(), "");
        };
        progress();
        await Promise.all([
          ...(data.nodes && data.nextCursor ? [follow(data.namespace, data.nextCursor)] : []),
          ...Array.from({ length: 4 }, worker),
        ]);
        if (id !== this._loadId) return;
        data = { nodes, edges, namespaces: data.namespaces };
      }
      this._setGraph(data, data?.asOf ? new Date(data.asOf).getTime() : Date.now());
      this.dispatchEvent(new CustomEvent("mg-load", { detail: { stats: this._model.stats }, bubbles: true, composed: true }));
    } catch (error) {
      if (id !== this._loadId) return;
      const code = error?.code ?? (error instanceof TypeError ? "offline" : "fallback");
      this.dispatchEvent(new CustomEvent("mg-error", { detail: { code }, bubbles: true, composed: true }));
      if (hadGraph) {
        // Keep the last good graph on screen and say it is stale.
        this._stale = true;
        this._renderFresh();
        this._live.textContent = `${MESSAGES[code][0]}. Showing the last loaded graph.`;
      } else this._showState("error", code);
    } finally {
      if (id === this._loadId) this._refreshBtn.disabled = false;
    }
  }

  _setGraph(value, at) {
    if (!this._root) {
      this._pending = { value, at };
      return;
    }
    this._raw = value;
    const model = buildModel(value);
    this._model = model;
    this._asOf = at;
    this._stale = false;
    this._scene?.setModel(model);
    // Most connected first, then newest: the order nodes are kept in when "Nodes shown" is turned down.
    const order = model.nodes.map((n) => n.index).sort((a, b) =>
      model.nodes[b].degree - model.nodes[a].degree || String(model.nodes[b].data.createdAt ?? "").localeCompare(String(model.nodes[a].data.createdAt ?? "")));
    this._rank = new Uint32Array(order.length);
    order.forEach((index, rank) => {
      this._rank[index] = rank;
    });
    this._hay = null;
    const names = new Set((model.groups ?? []).map((g) => g.name));
    for (const name of [...this._nsOff]) if (!names.has(name)) this._nsOff.delete(name);
    this._applyVisibility(false);
    this._renderDetail(-1);
    this._renderLegend(true);
    this._renderFresh();
    this._renderNamespaces();
    this._renderLabels();
    if (!this._scene) return;
    if (model.nodes.length === 0) this._showState("empty");
    else this._showState(null);
    const s = model.stats;
    this._live.textContent = `Memory graph loaded: ${s.memories} memories, ${s.documents} documents, ${s.connections} connections.`;
  }

  // ---------- states ----------

  _showState(kind, code = "fallback", canRetry = true) {
    const box = el("div", { class: "box" });
    if (kind === "loading") {
      this._progress = el("p", { class: "progress", "aria-live": "off" });
      box.append(el("div", { class: "orbit", html: "<i></i><i></i>" }), el("h3", { text: "Loading your memory graph" }), el("p", { text: "Reading memories, documents and the links between them. A very large space can take a minute the first time." }), this._progress);
    } else if (kind === "empty") {
      box.append(el("h3", { text: "No memories yet" }), el("p", { text: "Memories and the documents they came from will appear here as soon as something is saved to this space." }));
      if (this.getAttribute("endpoint")) box.append(el("button", { class: "btn primary", type: "button", text: "Check again", onclick: () => this._load() }));
    } else if (kind === "empty-setup") {
      box.append(el("h3", { text: "No graph connected" }), el("p", { text: "Set the endpoint attribute to your server route, or assign a graph to the element's data property." }));
    } else if (kind === "error") {
      const [title, body] = MESSAGES[code] ?? MESSAGES.fallback;
      box.append(el("h3", { text: title }), el("p", { text: body }));
      if (code === "not_signed_in") box.append(el("button", { class: "btn primary", type: "button", text: "Sign in again", onclick: () => location.reload() }));
      else if (canRetry && this.getAttribute("endpoint")) box.append(el("button", { class: "btn primary", type: "button", text: "Try again", onclick: () => this._load() }));
    }
    this._state.replaceChildren(box);
    this._state.dataset.open = String(Boolean(kind));
    this._hint.hidden = Boolean(kind);
  }

  _renderFresh() {
    if (!this._fresh) return;
    const hasEndpoint = Boolean(this.getAttribute("endpoint"));
    this._refreshBtn.hidden = !hasEndpoint || !this._asOf;
    this._fresh.hidden = !hasEndpoint || !this._asOf;
    if (!this._asOf) return;
    this._fresh.dataset.stale = String(Boolean(this._stale));
    this._fresh.textContent = `${this._stale ? "Couldn't refresh · as of" : "As of"} ${timeFormat.format(this._asOf)} · ${ago(this._asOf)}`;
  }

  // ---------- namespaces ----------

  /** A checklist: show or hide each namespace's part of the graph, without loading anything again. */
  _renderNamespaces() {
    const groups = this._model?.groups ?? [];
    this._nsWrap.hidden = groups.length < 2;
    if (groups.length < 2) return;
    const off = this._nsOff;
    const shown = groups.filter((g) => !off.has(g.name));
    this._nsLabel.textContent = off.size === 0 ? "All namespaces" : shown.length === 1 ? shown[0].name || "No namespace" : `${shown.length} of ${groups.length} namespaces`;
    const item = (label, checked, onclick, count) =>
      el("button", { type: "button", role: "menuitemcheckbox", "aria-checked": String(checked), onclick }, [
        el("span", { html: ICON.check }),
        el("span", { class: "ns-name", style: "flex:1", text: label }),
        count == null ? null : el("span", { class: "count", text: numberFormat.format(count) }),
      ]);
    const change = () => {
      this._renderNamespaces();
      this._applyVisibility(true);
    };
    this._nsMenu.replaceChildren(
      item("All namespaces", off.size === 0, () => {
        off.clear();
        change();
      }),
      ...groups.map((g) =>
        item(g.name || "No namespace", !off.has(g.name), () => {
          if (off.has(g.name)) off.delete(g.name);
          else off.add(g.name);
          change();
        }, g.count)),
    );
  }

  _toggleMenu(force) {
    if (!this._nsMenu) return;
    const open = force ?? this._nsMenu.dataset.open !== "true";
    this._nsMenu.dataset.open = String(open);
    this._nsBtn.setAttribute("aria-expanded", String(open));
  }

  // ---------- settings ----------

  /** The viewer's own choices, kept on this device. They win over the element's attributes. */
  _loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem("memory-graph-3d:settings") ?? "{}");
      if (saved && typeof saved === "object") this._settings = saved;
    } catch {
      this._settings = {};
    }
  }

  _saveSettings() {
    try {
      localStorage.setItem("memory-graph-3d:settings", JSON.stringify(this._settings));
    } catch {
      // Private browsing or storage turned off: the setting still applies until the page closes.
    }
    this.dispatchEvent(new CustomEvent("mg-settings", { detail: { ...this._settings, nodeSize: this._nodeSize(), signals: this._signalsOn() }, bubbles: true, composed: true }));
  }

  _edgeBrightness() {
    const value = Number(this._settings.edgeBrightness ?? 1);
    return Number.isFinite(value) ? Math.min(2, Math.max(0, value)) : 1;
  }

  _limit() {
    const value = Number(this._settings.limit ?? 1);
    return Number.isFinite(value) ? Math.min(1, Math.max(0.02, value)) : 1;
  }

  /** Work out which nodes are shown: node types, namespaces and the "Nodes shown" limit. */
  _applyVisibility(refit = false) {
    const model = this._model;
    if (!model || !this._scene) return;
    const n = model.nodes.length;
    const s = this._settings;
    const limit = Math.max(1, Math.round(n * this._limit()));
    const mask = new Uint8Array(n);
    let shown = 0;
    for (const node of model.nodes) {
      const typeOn = node.kind === "memory"
        ? s.showMemories !== false
          && !(s.showRecent === false && node.status === "recent")
          && !(s.showExpiring === false && node.status === "expiring")
          && !(s.showForgotten === false && node.status === "forgotten")
          && !(s.showOlder === false && node.data.isLatest === false)
        : s.showDocuments !== false && !(s.showLoose === false && node.degree === 0);
      if (typeOn && !this._nsOff.has(model.groups[node.group]?.name) && this._rank[node.index] < limit) {
        mask[node.index] = 1;
        shown++;
      }
    }
    this._mask = shown === n ? null : mask;
    this._shown = shown;
    this._scene.setVisibility(this._mask, refit);
    this._applySearch();
    this._placeLabels();
    if (this._shownOut) this._shownOut.textContent = `${numberFormat.format(shown)} of ${numberFormat.format(n)}`;
  }

  // ---------- search ----------

  _searchOn() {
    return this._settings.search !== false;
  }

  _setQuery(value, focus = false) {
    this._query = value;
    if (this._searchInput.value !== value) this._searchInput.value = value;
    this._searchClear.hidden = !value;
    this._applySearch();
    if (focus) this._searchInput.focus();
  }

  /** Find nodes whose text holds every word typed, then light up the path of links around them. */
  _applySearch() {
    const model = this._model;
    if (!model || !this._scene) return;
    const words = this._searchOn() ? this._query.toLowerCase().split(/\s+/).filter(Boolean) : [];
    this._hitAt = -1;
    if (words.length === 0) {
      this._hits = [];
      this._scene.setSearch(null);
      this._searchCount.textContent = "";
      return;
    }
    this._hay ??= model.nodes.map((n) => (n.kind === "memory" ? n.data.memory ?? "" : `${n.data.title ?? ""} ${n.data.summary ?? ""}`).toLowerCase());
    const mask = this._mask;
    const level = new Uint8Array(model.nodes.length);
    const hits = [];
    for (let i = 0; i < level.length; i++) {
      if (mask && !mask[i]) continue;
      if (words.every((word) => this._hay[i].includes(word))) {
        hits.push(i);
        level[i] = 2;
      }
    }
    // The path: every link of a match, followed onwards through version history and derived memories.
    const edges = new Set();
    const queue = [...hits];
    const walked = new Set(hits);
    while (queue.length) {
      const index = queue.pop();
      for (const ei of model.neighbors[index]) {
        const e = model.edges[ei];
        if (e.type === "bridge" || (mask && (!mask[e.s] || !mask[e.t]))) continue;
        const other = e.s === index ? e.t : e.s;
        edges.add(ei);
        if (!level[other]) level[other] = 1;
        if ((e.type === "updates" || e.type === "derives") && !walked.has(other)) {
          walked.add(other);
          queue.push(other);
        }
      }
    }
    this._hits = hits;
    this._scene.setSearch(hits.length ? { level, edges: [...edges] } : null);
    this._searchCount.textContent = hits.length ? `${numberFormat.format(hits.length)} found` : "None found";
  }

  /** Enter in the search field flies to the next match. */
  _stepHit(step) {
    const total = this._hits.length;
    if (!total) return;
    this._hitAt = (this._hitAt + step + total) % total;
    this._scene.focusNode(this._hits[this._hitAt]);
    this._searchCount.textContent = `${numberFormat.format(this._hitAt + 1)} of ${numberFormat.format(total)}`;
  }

  _nodeSize() {
    const value = Number(this._settings.nodeSize ?? this.getAttribute("node-size") ?? 1);
    return Number.isFinite(value) ? Math.min(3, Math.max(0.5, value)) : 1;
  }

  _signalsOn() {
    return this._settings.signals ?? this.getAttribute("signals") !== "off";
  }

  _applySettings() {
    this._scene?.setNodeScale(this._nodeSize());
    this._scene?.setSignals(this._signalsOn());
    this._scene?.setAutoRotate(this._settings.rotate !== false);
    this._scene?.setEdgeBrightness(this._edgeBrightness());
    if (this._search) {
      this._search.hidden = !this._searchOn();
      this._root.dataset.search = String(this._searchOn());
    }
    this._applyVisibility(false);
    this._renderLegend();
    if (this._settingsPanel?.dataset.open === "true") this._renderSettings();
  }

  _toggleSettings(force) {
    if (!this._settingsPanel) return;
    const open = force ?? this._settingsPanel.dataset.open !== "true";
    if (open === (this._settingsPanel.dataset.open === "true")) return;
    this._settingsPanel.dataset.open = String(open);
    this._settingsBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      this._toggleMenu(false);
      this._renderSettings();
    } else this._settingsPanel.replaceChildren();
  }

  _renderSettings() {
    const reduced = reducedMotion();
    const set = (key, value) => {
      this._settings[key] = value;
      this._saveSettings();
      this._applySettings();
    };
    const slider = ({ id, label, min, max, step, value, text, small, large, onInput }) => {
      const readout = el("output", { class: "count", text: text(value) });
      const fill = (v) => `${((v - min) / (max - min)) * 100}%`;
      const input = el("input", {
        class: "slider", type: "range", min: String(min), max: String(max), step: String(step), value: String(value), id, "aria-label": label,
        oninput: () => {
          const v = Number(input.value);
          input.style.setProperty("--fill", fill(v));
          onInput(v, readout);
        },
        onchange: () => this._saveSettings(),
      });
      input.style.setProperty("--fill", fill(value));
      return [
        el("div", { class: "set-row" }, [el("label", { class: "label", for: id, text: label }), readout]),
        el("div", { class: "set-row" }, [small, input, large]),
      ];
    };
    const toggle = (label, on, onclick, disabled = false) =>
      el("div", { class: "set-row" }, [
        el("span", { class: "label", text: label }),
        el("button", { class: "switch", type: "button", role: "switch", "aria-checked": String(on), "aria-label": label, disabled: disabled ? "" : null, onclick }, [el("i")]),
      ]);
    const total = this._model?.nodes.length ?? 0;
    const s = this._settings;

    const size = slider({
      id: "node-size", label: "Node size", min: 50, max: 300, step: 5, value: Math.round(this._nodeSize() * 100),
      text: (v) => `${v}%`, small: hexSmall(), large: hexLarge(),
      onInput: (v, readout) => {
        this._settings.nodeSize = v / 100;
        readout.textContent = `${v}%`;
        this._scene?.setNodeScale(v / 100);
      },
    });
    const shown = slider({
      id: "node-limit", label: "Nodes shown", min: 2, max: 100, step: 1, value: Math.round(this._limit() * 100),
      text: () => `${numberFormat.format(this._shown ?? total)} of ${numberFormat.format(total)}`,
      small: el("span", { class: "desc", style: "margin:0", text: "Fewer" }), large: el("span", { class: "desc", style: "margin:0", text: "All" }),
      onInput: (v) => {
        this._settings.limit = v / 100;
        this._applyVisibility(false);
      },
    });
    this._shownOut = shown[0].querySelector("output");
    const lineIconSmall = (opacity) => el("span", { html: lineIcon("var(--c-text-muted)"), style: `display:grid;flex:none;opacity:${opacity}` });
    const brightness = slider({
      id: "edge-brightness", label: "Connector brightness", min: 0, max: 200, step: 5, value: Math.round(this._edgeBrightness() * 100),
      text: (v) => (v === 0 ? "Hidden" : `${v}%`), small: lineIconSmall(0.35), large: lineIconSmall(1),
      onInput: (v, readout) => {
        this._settings.edgeBrightness = v / 100;
        readout.textContent = v === 0 ? "Hidden" : `${v}%`;
        this._scene?.setEdgeBrightness(v / 100);
      },
    });
    const sub = (label, key, enabled) => {
      const row = toggle(label, enabled && s[key] !== false, () => set(key, s[key] === false), !enabled);
      row.classList.add("sub-row");
      return row;
    };
    const memoriesOn = s.showMemories !== false;
    const documentsOn = s.showDocuments !== false;

    this._settingsPanel.replaceChildren(
      el("div", { class: "detail-head" }, [
        el("span", { class: "kind", text: "Settings" }),
        el("button", { class: "icon-btn", type: "button", "aria-label": "Close settings", html: ICON.close, onclick: () => this._toggleSettings(false) }),
      ]),
      ...size,
      ...brightness,
      ...shown,
      el("div", { class: "desc", style: "margin:0 0 6px", text: "Turned down, the most connected and newest stay." }),
      el("div", { class: "section", text: "Show" }),
      toggle("Memories", memoriesOn, () => set("showMemories", !memoriesOn)),
      sub("Recent (< 24h)", "showRecent", memoriesOn),
      sub("Expiring soon", "showExpiring", memoriesOn),
      sub("Forgotten", "showForgotten", memoriesOn),
      sub("Older versions", "showOlder", memoriesOn),
      toggle("Documents", documentsOn, () => set("showDocuments", !documentsOn)),
      sub("Documents with no memories", "showLoose", documentsOn),
      el("div", { class: "section", text: "View" }),
      toggle("Search field", this._searchOn(), () => set("search", !this._searchOn())),
      toggle("Signals", this._signalsOn() && !reduced, () => set("signals", !this._signalsOn()), reduced),
      toggle("Slow rotation", s.rotate !== false && !reduced, () => set("rotate", s.rotate === false), reduced),
      ...(reduced ? [el("div", { class: "desc", style: "margin:0", text: "Motion is off because this device asks for reduced motion." })] : []),
      el("div", { class: "actions" }, [
        el("button", {
          class: "btn", type: "button", text: "Reset to defaults",
          onclick: () => {
            this._settings = {};
            this._saveSettings();
            this._applySettings();
          },
        }),
      ]),
    );
  }

  // ---------- namespace labels in the 3D view ----------

  _renderLabels() {
    const groups = this._model?.groups ?? [];
    this._labelEls = groups.length < 2 ? [] : groups.map((group, index) =>
      el("button", {
        class: "ns-label", type: "button", title: `${group.name || "No namespace"}: ${numberFormat.format(group.count)} items`,
        text: group.name || "No namespace",
        onclick: () => this._scene.focusGroup(index),
      }));
    this._labels.replaceChildren(...this._labelEls);
  }

  _placeLabels() {
    if (!this._labelEls?.length || !this._scene) return;
    this._labelEls.forEach((label, index) => {
      const p = this._scene.groupScreen(index);
      const show = !this._nsOff.has(this._model.groups[index].name) && p.visible && p.x > -40 && p.x < this.clientWidth + 40 && p.y > -10 && p.y < this.clientHeight + 30;
      label.style.visibility = show ? "visible" : "hidden";
      if (show) label.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(Math.max(26, p.y - 6))}px) translate(-50%, -100%)`;
    });
  }

  // ---------- signals: this computer's load ----------

  _watchActivity() {
    clearInterval(this._activityTimer);
    const endpoint = this.getAttribute("activity-endpoint");
    if (!endpoint) return;
    let misses = 0;
    const read = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(endpoint, { credentials: "same-origin", headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error("activity");
        this._setActivity(await response.json());
        misses = 0;
      } catch {
        if (++misses === 3) this._setActivity(null); // back to a steady pace until it answers again
      }
    };
    read();
    this._activityTimer = setInterval(read, 2000);
  }

  _setActivity(value) {
    const unit = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
    const cpu = value ? unit(value.cpu) : null;
    const gpu = value ? unit(value.gpu) : null;
    const had = Boolean(this._activity);
    this._activity = cpu === null && gpu === null ? null : { cpu, gpu };
    // With only one reading, it drives both. With none, a steady pace.
    this._scene?.setActivity(cpu ?? gpu ?? 0.25, gpu ?? cpu ?? 0.25);
    if (had !== Boolean(this._activity)) this._renderLegend();
    else this._renderActivity();
  }

  _renderActivity() {
    for (const key of ["cpu", "gpu"]) {
      const span = this._loadEls?.[key];
      if (!span) continue;
      const value = this._activity?.[key];
      if (value == null) {
        span.textContent = "n/a";
        continue;
      }
      const to = Math.round(value * 100);
      const from = Number.parseInt(span.textContent, 10);
      if (!Number.isFinite(from) || reducedMotion()) {
        span.textContent = `${to}%`;
        continue;
      }
      const start = performance.now();
      const step = (now) => {
        if (!span.isConnected || this._loadEls?.[key] !== span) return;
        const t = Math.min(1, (now - start) / 420);
        span.textContent = `${Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3)))}%`;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  // ---------- legend ----------

  _renderLegend(animate = false) {
    const s = this._model?.stats ?? { memories: 0, documents: 0, connections: 0, source: 0, derives: 0, updates: 0, extends: 0, clusters: 0, updateChain: 0, recent: 0, expiring: 0, forgotten: 0 };
    const count = (key) => {
      const span = el("span", { class: "count", text: numberFormat.format(s[key]) });
      if (animate && !reducedMotion()) this._countUp(span, key, s[key]);
      else this._counts.set(key, s[key]);
      return span;
    };
    const row = (icon, label, key) => el("div", { class: "row" }, [el("span", { html: icon, style: "display:contents" }), el("span", { class: "label", text: label }), key ? count(key) : null]);
    const edge = (icon, label, key, desc) => el("div", {}, [row(icon, label, key), el("div", { class: "desc", text: desc })]);

    const subOpen = this._connectionsOpen ?? true;
    const sub = el("div", { class: "sub", "data-open": String(subOpen) }, [
      edge(lineIcon("var(--c-edge-source-strong)"), "Document source", "source", "Document to memory"),
      edge(lineIcon("var(--c-derives)"), "Derives", "derives", "Memory derived from another memory"),
      edge(lineIcon("var(--c-updates)", true), "Updates", "updates", "Older memory to newer memory"),
      edge(lineIcon("var(--c-related)"), "Related", "extends", "Supporting or extended memory"),
      ...(s.bridges ? [edge(dashIcon("var(--c-signal)"), "Agent bridge", "bridges", "Joins two namespaces' maps. Not a memory link.")] : []),
    ]);
    const connections = el("button", {
      class: "row row-btn", type: "button", "aria-expanded": String(subOpen),
      onclick: (e) => {
        this._connectionsOpen = sub.dataset.open !== "true";
        sub.dataset.open = String(this._connectionsOpen);
        e.currentTarget.setAttribute("aria-expanded", String(this._connectionsOpen));
      },
    }, [
      el("span", { html: ICON.connections, style: "display:contents;color:var(--c-text-muted)" }),
      el("span", { class: "label", html: `Connections <span class="chev" style="display:inline-block;vertical-align:-1px;margin-left:4px">${ICON.chevron}</span>` }),
      count("connections"),
    ]);
    connections.querySelector(".chev svg").setAttribute("width", "11");
    connections.querySelector(".chev svg").setAttribute("height", "11");

    const status = (icon, label, desc) =>
      el("div", { class: "status" }, [row(icon, label), desc ? el("div", { class: "desc", text: desc }) : null]);

    const groups = this._model?.groups ?? [];
    const spaces = groups.length < 2 ? [] : [
      el("div", { class: "section", text: "Namespaces" }),
      ...groups.map((group, index) =>
        el("button", { class: "row row-btn", type: "button", title: `Show ${group.name || "items with no namespace"}`, onclick: () => this._scene?.focusGroup(index) }, [
          el("span", { class: "label ns-name", text: group.name || "No namespace" }),
          el("span", { class: "count", text: numberFormat.format(group.count) }),
        ])),
    ];

    const signalsOff = !this._signalsOn() || reducedMotion();
    this._loadEls = {};
    const load = (key, label, desc) => {
      this._loadEls[key] = el("span", { class: "count" });
      return el("div", {}, [el("div", { class: "row" }, [el("span", { class: "dot" }), el("span", { class: "label", text: label }), this._loadEls[key]]), el("div", { class: "desc", text: desc, style: "margin-left:20px" })]);
    };
    const signals = [
      el("div", { class: "section", text: "Signals" }),
      ...(signalsOff
        ? [el("div", { class: "desc", style: "margin-left:0", text: reducedMotion() ? "Off, because this device asks for reduced motion." : "Off." })]
        : this._activity
          ? [load("cpu", "CPU load", "Sets how many signals travel"), load("gpu", "GPU load", "Sets how fast they travel")]
          : [el("div", { class: "desc", style: "margin-left:0", text: "Steady pace. Not connected to a computer's load." })]),
    ];

    this._legendBody.replaceChildren(
      ...spaces,
      el("div", { class: "section", text: "Statistics" }),
      row(hexIcon("var(--c-mem-stroke)"), "Memories", "memories"),
      row('<span class="sq"></span>', "Documents", "documents"),
      connections,
      sub,
      el("div", { class: "section", text: "Clusters" }),
      el("div", { class: "row" }, [el("span", { class: "label", text: "Visible clusters", style: "color:var(--c-text-muted);font-size:11.5px" }), count("clusters")]),
      el("div", { class: "section", text: "Memory status" }),
      status(updateIcon(), "Update chain", `${numberFormat.format(s.updateChain)} ${s.updateChain === 1 ? "memory has" : "memories have"} versions`),
      status(hexIcon("var(--c-recent)"), "Recent (< 24h)"),
      status(hexIcon("var(--c-expiring)"), "Expiring soon"),
      status(hexIcon("var(--c-forgotten)"), "Forgotten"),
      ...signals,
      ...(this._model?.truncated ? [el("div", { class: "note", text: "This space is very large: showing the most recent part of it." })] : []),
    );
    this._renderActivity();
  }

  /** Numbers roll to their new value instead of jumping. */
  _countUp(span, key, to) {
    const from = this._counts.get(key) ?? 0;
    this._counts.set(key, to);
    if (from === to) return;
    const start = performance.now();
    const step = (now) => {
      if (!span.isConnected) return;
      const t = Math.min(1, (now - start) / 420);
      span.textContent = numberFormat.format(Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(step);
    };
    span.textContent = numberFormat.format(from);
    requestAnimationFrame(step);
  }

  // ---------- hover tip ----------

  _renderTip(index) {
    const node = index >= 0 ? this._model?.nodes[index] : null;
    this._tipIndex = node && index !== this._scene.selected ? index : -1;
    this._tip.dataset.open = String(this._tipIndex >= 0);
    if (this._tipIndex >= 0) {
      this._tip.textContent = nodeTitle(node);
      this._placeTip();
    }
  }

  _placeTip() {
    if (!(this._tipIndex >= 0) || !this._scene) return;
    const p = this._scene.screenPosition(this._tipIndex);
    const w = this._tip.offsetWidth;
    const x = Math.max(8, Math.min(this.clientWidth - w - 8, p.x - w / 2));
    const y = p.y - 44 < 8 ? p.y + 22 : p.y - 44;
    this._tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // ---------- detail card ----------

  _renderDetail(index) {
    const model = this._model;
    const node = index >= 0 ? model?.nodes[index] : null;
    this._detail.dataset.open = String(Boolean(node));
    this._renderTip(-1);
    this.dispatchEvent(new CustomEvent("mg-select", { detail: node ? { id: node.id, kind: node.kind, node: node.data } : null, bubbles: true, composed: true }));
    if (!node) {
      this._detail.replaceChildren();
      return;
    }
    const d = node.data;
    const chip = (label, color) => el("span", { class: "chip", style: color ? `--chip:${color}` : null }, [el("i"), el("span", { text: label })]);
    const head = el("div", { class: "detail-head" }, [
      el("span", { html: node.kind === "memory" ? hexIcon("var(--c-mem-stroke)") : '<span class="sq" style="display:block"></span>', style: "display:contents" }),
      el("span", { class: "kind", text: node.kind === "memory" ? "Memory" : `Document${d.type ? ` · ${d.type}` : ""}` }),
      el("button", { class: "icon-btn", type: "button", "aria-label": "Close details", html: ICON.close, onclick: () => this._scene.select(-1) }),
    ]);
    const parts = [head];

    if (node.kind === "memory") {
      const chips = el("div", { class: "chips" });
      if (node.status === "forgotten") chips.append(chip("Forgotten", "var(--c-forgotten)"));
      if (node.status === "expiring") {
        const days = Math.max(1, Math.ceil((new Date(d.forgetAfter).getTime() - Date.now()) / 86400000));
        chips.append(chip(`Expires in ${days} day${days === 1 ? "" : "s"}`, "var(--c-expiring)"));
      }
      if (node.status === "recent") chips.append(chip("New in the last 24 hours", "var(--c-recent)"));
      if (node.isUpdate) chips.append(chip(d.isLatest === false ? `Older version ${d.version ?? ""}`.trim() : `Latest version ${d.version ?? ""}`.trim(), "var(--c-updates)"));
      if (d.isStatic) chips.append(chip("Permanent"));
      if (d.isInference) chips.append(chip("Inferred"));
      if (chips.children.length) parts.push(chips);
      parts.push(el("p", { text: d.memory || "This memory has no text." }));
      if (d.forgetReason) parts.push(el("div", { class: "meta", text: `Why it was forgotten: ${d.forgetReason}` }));
      if (d.namespace) parts.push(el("div", { class: "meta", text: `Namespace: ${d.namespace}` }));
    } else {
      parts.push(el("h3", { text: nodeTitle(node) }));
      if (d.summary && d.summary !== nodeTitle(node)) parts.push(el("p", { text: d.summary }));
      if (d.namespaces?.length) parts.push(el("div", { class: "meta", text: `Namespace: ${d.namespaces.join(", ")}` }));
    }
    const created = new Date(d.createdAt);
    if (!Number.isNaN(created.getTime())) {
      const time = el("time", { datetime: created.toISOString(), title: created.toString(), text: dateFormat.format(created) });
      parts.push(el("div", { class: "meta" }, ["Saved ", time]));
    }

    const link = (other, note, current = false) =>
      el("button", {
        class: "link", type: "button", "aria-current": current ? "true" : null,
        onclick: () => {
          this._scene.select(other.index);
          this._scene.focusNode(other.index);
        },
      }, [
        el("span", { html: other.kind === "memory" ? hexIcon("var(--c-mem-stroke)") : '<span class="sq" style="display:block"></span>', style: "display:contents" }),
        el("span", { text: nodeTitle(other) }),
        note ? el("em", { text: note }) : null,
      ]);

    const chain = versionChain(model, index);
    if (chain) {
      parts.push(el("div", { class: "section", text: "Version history" }));
      chain.forEach((entry, i) => parts.push(link(entry, `v${entry.data.version ?? i + 1}${entry.data.isLatest !== false && i === chain.length - 1 ? " · latest" : ""}`, entry.index === index)));
    }

    const inChain = new Set((chain ?? []).map((n) => n.index));
    const words = { source: node.kind === "memory" ? "source" : "memory", derives: "derives", updates: "updates", extends: "related", bridge: "agent bridge" };
    const linked = model.neighbors[index]
      .map((ei) => {
        const e = model.edges[ei];
        return { other: model.nodes[e.s === index ? e.t : e.s], type: e.type };
      })
      .filter((x) => !(x.type === "updates" && inChain.has(x.other.index)));
    if (linked.length) {
      parts.push(el("div", { class: "section", text: `Connected (${linked.length})` }));
      linked.slice(0, 12).forEach((x) => parts.push(link(x.other, words[x.type])));
      if (linked.length > 12) parts.push(el("div", { class: "meta", text: `and ${linked.length - 12} more, highlighted in the graph` }));
    }
    parts.push(el("div", { class: "actions" }, [
      el("button", { class: "btn primary", type: "button", text: "Zoom to this", onclick: () => this._scene.focusNode(index) }),
    ]));
    this._detail.replaceChildren(...parts);
    this._detail.scrollTop = 0;
  }

  // ---------- keyboard ----------

  _handleKey(e) {
    if (!this._scene || e.metaKey || e.ctrlKey || e.altKey) return;
    const path = e.composedPath();
    const typing = path.some((n) => n instanceof HTMLElement && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));
    const inside = path.includes(this);
    if (typing || !(inside || (this.matches(":hover") && (document.activeElement === document.body || document.activeElement === null)))) return;
    const key = e.key.toLowerCase();
    if (key === "z") this.fit();
    else if (key === "c") this.center();
    else if (key === "+" || key === "=") this.zoomIn();
    else if (key === "-" || key === "_") this.zoomOut();
    else if (key === "escape" && this._settingsPanel.dataset.open === "true") this._toggleSettings(false);
    else if (key === "escape" && this._nsMenu.dataset.open === "true") this._toggleMenu(false);
    else if (key === "escape" && this._scene.selected >= 0) this._scene.select(-1);
    else return;
    e.preventDefault();
  }
}

if (typeof customElements !== "undefined" && !customElements.get("memory-graph-3d")) {
  customElements.define("memory-graph-3d", MemoryGraph3D);
}

export { buildModel, normalizeGraph, memoryStatus } from "./model.js";
export { THEMES } from "./theme.js";
