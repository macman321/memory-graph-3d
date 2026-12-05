export const STYLES = /* css */ `
:host {
  display: block;
  position: relative;
  height: 600px;
  min-height: 280px;
  border-radius: 14px;
  overflow: hidden;
  container: mg / size;
  font-family: var(--mg-font, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  font-size: 13px;
  line-height: 1.35;
  color: var(--c-text);
  background: var(--c-bg);
  -webkit-tap-highlight-color: transparent;
}
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.root { position: absolute; inset: 0; }
.stage { position: absolute; inset: 0; }
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--c-focus); outline-offset: 2px; }
.stage canvas:focus-visible { outline-offset: -3px; }

.pill, .card {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  box-shadow: 0 1px 2px rgba(0,0,0,.05), 0 4px 10px -4px rgba(0,0,0,.12);
}
.pill {
  display: inline-flex; align-items: center; gap: 8px;
  min-height: 36px; padding: 0 12px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}
button.pill:hover, .step:hover, .row-btn:hover, .menu button:hover { background: color-mix(in srgb, var(--c-text) 6%, var(--c-surface)); }
button.pill:active, .step:active { transform: scale(.97); }
kbd {
  font: inherit; font-size: 11px; color: var(--c-text-muted);
  border: 1px solid var(--c-border); border-radius: 5px;
  min-width: 20px; padding: 1px 5px; text-align: center;
}
@media (hover: none) { kbd { display: none; } }

/* Bottom-left control stack: Fit, Center, zoom, Legend (same order as Supermemory). */
.controls {
  position: absolute; left: 14px; bottom: 14px; top: 14px;
  display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 8px;
  pointer-events: none;
  width: 232px; max-width: calc(100% - 28px);
}
.controls > * { pointer-events: auto; }
.zoom { cursor: default; padding-right: 5px; gap: 6px; }
.zoom output { min-width: 40px; font-variant-numeric: tabular-nums; }
.step {
  width: 28px; height: 28px; border-radius: 8px;
  display: grid; place-items: center;
  background: transparent; border: 1px solid var(--c-border); cursor: pointer; padding: 0;
  position: relative;
}
.step::after { content: ""; position: absolute; inset: -5px -2px; } /* larger hit area */
.step svg { width: 12px; height: 12px; }

.legend { border-radius: 12px; width: 100%; min-height: 0; display: flex; flex-direction: column; }
.legend-head {
  display: flex; align-items: center; gap: 8px; width: 100%;
  min-height: 42px; padding: 0 12px; background: none; border: 0; cursor: pointer;
  font-size: 14px; text-align: left; border-radius: 12px;
}
.legend-head svg { width: 12px; height: 12px; transition: transform .2s; }
.legend[data-open="true"] .legend-head svg { transform: rotate(90deg); }
.legend-body { display: none; overflow-y: auto; overscroll-behavior: contain; padding: 4px 12px 12px; min-height: 0; }
.legend[data-open="true"] .legend-body { display: block; }
.section { font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--c-text-muted); margin: 14px 0 8px; }
.section:first-child { margin-top: 2px; }
.row { display: flex; align-items: center; gap: 8px; min-height: 22px; }
.row .label { flex: 1; min-width: 0; }
.row .count { color: var(--c-text-muted); font-variant-numeric: tabular-nums; }
.row svg, .row .sq { flex: none; }
.link .sq, .row .sq, .detail-head .sq { flex: none; }
.sq { width: 12px; height: 12px; border-radius: 2.5px; background: var(--c-doc); }
.sub { padding-left: 10px; display: none; }
.sub[data-open="true"] { display: block; }
.sub .row { margin-top: 6px; }
.desc { color: var(--c-text-muted); font-size: 11.5px; margin: 1px 0 0 24px; }
.status .desc { margin-left: 22px; }
.row-btn { background: none; border: 0; padding: 0 4px; margin: 0 -4px; width: calc(100% + 8px); cursor: pointer; text-align: left; border-radius: 6px; }
.row-btn .chev { width: 11px; height: 11px; color: var(--c-text-muted); transition: transform .2s; }
.row-btn[aria-expanded="true"] .chev { transform: rotate(90deg); }
.note { color: var(--c-text-muted); font-size: 11.5px; margin-top: 12px; }

.ns-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dot { width: 8px; height: 8px; margin: 0 2px; border-radius: 50%; background: var(--c-signal); flex: none; }

/* A name floating over each namespace's part of the graph. */
.labels { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.ns-label {
  position: absolute; left: 0; top: 0; max-width: 190px; padding: 3px 9px; border-radius: 999px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 12px; cursor: pointer; pointer-events: auto; visibility: hidden;
  background: color-mix(in srgb, var(--c-surface) 86%, transparent); border: 1px solid var(--c-border);
}
.ns-label:hover { background: var(--c-surface); }

/* Top-right: freshness, refresh, namespace. */
.top {
  position: absolute; right: 14px; top: 14px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: flex-end;
  max-width: calc(100% - 28px);
}
.fresh { color: var(--c-text-muted); font-size: 12px; cursor: default; }
.fresh[data-stale="true"] { color: var(--c-expiring); }
.pill svg { width: 14px; height: 14px; flex: none; }
.menu-wrap { position: relative; }
.menu {
  position: absolute; right: 0; top: calc(100% + 6px); min-width: 200px; max-height: min(420px, calc(100cqh - 90px)); overflow: auto;
  border-radius: 12px; padding: 6px; display: none; z-index: 5;
}
.menu[data-open="true"] { display: block; }
.menu button {
  display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 0 10px;
  background: none; border: 0; border-radius: 8px; cursor: pointer; text-align: left;
}
.menu button[aria-checked="true"] { font-weight: 600; }
.menu .count { color: var(--c-text-muted); font-weight: 400; font-variant-numeric: tabular-nums; }
.menu .tick { width: 14px; visibility: hidden; }
.menu button[aria-checked="true"] .tick { visibility: visible; }

/* Search field, top left. */
.search {
  position: absolute; left: 14px; top: 14px; width: 262px; max-width: calc(100% - 28px);
  cursor: text; padding: 0 4px 0 12px; gap: 6px; z-index: 3;
}
.search input {
  flex: 1; min-width: 0; height: 34px; border: 0; outline: 0; background: none; font: inherit; color: inherit; padding: 0;
}
.search input::placeholder { color: var(--c-text-muted); opacity: 1; }
.search:focus-within { outline: 2px solid var(--c-focus); outline-offset: 2px; }
.search .count { font-size: 12px; color: var(--c-text-muted); font-variant-numeric: tabular-nums; }
.search .icon-btn { width: 28px; height: 28px; margin: 0; flex: none; }
.root[data-search="true"] .controls { top: 62px; }
.root[data-search="true"] .top { max-width: calc(100% - 304px); }

/* Settings panel. */
.settings {
  position: absolute; right: 14px; top: 62px; width: 290px; max-width: calc(100% - 28px);
  max-height: calc(100% - 76px); overflow-y: auto; border-radius: 14px; padding: 14px; display: none; z-index: 6;
}
.settings[data-open="true"] { display: block; animation: rise .26s cubic-bezier(.2,.8,.2,1); }
.set-row { display: flex; align-items: center; gap: 10px; min-height: 36px; }
.set-row .label { flex: 1; }
.sub-row { padding-left: 14px; color: var(--c-text-muted); }
.set-row svg { flex: none; }
.hex-large { display: grid; flex: none; }
.hex-large svg { width: 22px; height: 22px; }
.slider {
  -webkit-appearance: none; appearance: none; flex: 1; min-width: 0; height: 36px; margin: 0; background: transparent; cursor: pointer;
  --fill: 20%; touch-action: pan-y;
}
.slider::-webkit-slider-runnable-track {
  height: 6px; border-radius: 3px;
  background: linear-gradient(to right, var(--c-mem-stroke) var(--fill), var(--c-border) var(--fill));
}
.slider::-moz-range-track { height: 6px; border-radius: 3px; background: var(--c-border); }
.slider::-moz-range-progress { height: 6px; border-radius: 3px; background: var(--c-mem-stroke); }
.slider::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none; width: 24px; height: 24px; margin-top: -9px; border-radius: 50%;
  background: var(--c-surface); border: 2px solid var(--c-mem-stroke); box-shadow: 0 1px 4px rgba(0,0,0,.25);
  transition: transform .15s;
}
.slider::-moz-range-thumb {
  width: 20px; height: 20px; border-radius: 50%;
  background: var(--c-surface); border: 2px solid var(--c-mem-stroke); box-shadow: 0 1px 4px rgba(0,0,0,.25);
}
.slider:active::-webkit-slider-thumb { transform: scale(1.15); }
.switch {
  width: 46px; height: 28px; flex: none; padding: 0; border-radius: 999px; border: 1px solid var(--c-border); cursor: pointer;
  background: color-mix(in srgb, var(--c-text) 14%, var(--c-surface)); position: relative; transition: background .2s;
}
.switch::after { content: ""; position: absolute; inset: -8px 0; }
.switch i {
  position: absolute; left: 2px; top: 2px; width: 22px; height: 22px; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform .22s cubic-bezier(.2,.8,.2,1);
}
.switch[aria-checked="true"] { background: var(--c-mem-stroke); border-color: var(--c-mem-stroke); }
.switch[aria-checked="true"] i { transform: translateX(18px); }
.switch:disabled { opacity: .5; cursor: default; }

/* Selected node. */
.detail {
  position: absolute; right: 14px; top: 62px; width: 320px; max-width: calc(100% - 28px);
  max-height: calc(100% - 76px); overflow-y: auto; overscroll-behavior: contain;
  border-radius: 14px; padding: 14px; display: none;
}
.detail[data-open="true"] { display: block; animation: rise .26s cubic-bezier(.2,.8,.2,1); }
.detail-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.detail-head .kind { flex: 1; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--c-text-muted); }
.icon-btn {
  width: 36px; height: 36px; margin: -8px -8px -8px 0; border-radius: 10px; border: 0; background: none; cursor: pointer;
  display: grid; place-items: center;
}
.icon-btn:hover { background: color-mix(in srgb, var(--c-text) 7%, transparent); }
.icon-btn svg { width: 14px; height: 14px; }
.detail h3 { font-size: 15px; font-weight: 600; margin: 0 0 6px; overflow-wrap: anywhere; }
.detail p { margin: 0 0 10px; overflow-wrap: anywhere; white-space: pre-wrap; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; }
.chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 12px;
  border: 1px solid color-mix(in srgb, var(--chip, var(--c-text-muted)) 55%, transparent);
  background: color-mix(in srgb, var(--chip, var(--c-text-muted)) 10%, transparent);
}
.chip i { width: 7px; height: 7px; border-radius: 50%; background: var(--chip, var(--c-text-muted)); }
.meta { color: var(--c-text-muted); font-size: 12px; margin: 0 0 4px; }
.detail .section { margin-top: 14px; }
.link {
  display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 4px 8px; margin: 0 -8px; width: calc(100% + 16px);
  background: none; border: 0; border-radius: 8px; cursor: pointer; text-align: left;
}
.link:hover { background: color-mix(in srgb, var(--c-text) 6%, transparent); }
.link span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link em { font-style: normal; color: var(--c-text-muted); font-size: 11.5px; flex: none; }
.link[aria-current="true"] { font-weight: 600; }
.actions { display: flex; gap: 8px; margin-top: 12px; }
.btn {
  min-height: 36px; padding: 0 14px; border-radius: 10px; cursor: pointer;
  border: 1px solid var(--c-border); background: var(--c-surface);
}
.btn.primary { background: var(--c-text); color: var(--c-surface); border-color: var(--c-text); }
.btn:hover { filter: brightness(.96); }

.tip {
  position: absolute; left: 0; top: 0; max-width: 260px; padding: 6px 10px; border-radius: 9px; pointer-events: none;
  font-size: 12px; display: none; z-index: 4;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.tip[data-open="true"] { display: block; }

.hint {
  position: absolute; right: 14px; bottom: 14px; padding: 7px 12px; border-radius: 999px; font-size: 12px; color: var(--c-text-muted);
  pointer-events: none; transition: opacity .3s; max-width: calc(100% - 270px);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.hint[data-gone="true"] { opacity: 0; }

.state {
  position: absolute; inset: 0; display: none; place-items: center; text-align: center; padding: 24px;
  background: color-mix(in srgb, var(--c-bg) 82%, transparent);
}
.state[data-open="true"] { display: grid; }
.state .box { max-width: 340px; }
.state h3 { margin: 0 0 6px; font-size: 16px; font-weight: 600; }
.state p { margin: 0 0 14px; color: var(--c-text-muted); }
.state .progress { font-variant-numeric: tabular-nums; min-height: 1.35em; }
.orbit { width: 54px; height: 54px; margin: 0 auto 14px; position: relative; }
.orbit i {
  position: absolute; inset: 0; border-radius: 50%; border: 2px solid transparent; border-top-color: var(--c-mem-stroke);
  animation: spin 1.1s linear infinite;
}
.orbit i + i { inset: 9px; border-top-color: var(--c-updates); animation-duration: 1.7s; animation-direction: reverse; }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

@keyframes rise { from { opacity: 0; transform: translateY(12px); } }
@keyframes spin { to { transform: rotate(360deg); } }
.enter > * { animation: rise .46s cubic-bezier(.2,.8,.2,1) backwards; }
.enter > :nth-child(2) { animation-delay: 55ms; }
.enter > :nth-child(3) { animation-delay: 110ms; }
.enter > :nth-child(4) { animation-delay: 165ms; }

/* Touch screens: 44px targets. */
@media (pointer: coarse) {
  .pill { min-height: 44px; padding: 0 16px; }
  .step { width: 36px; height: 36px; }
  .step::after { inset: -4px; }
  .legend-head { min-height: 44px; }
  .icon-btn { width: 44px; height: 44px; }
  .menu button, .link, .btn { min-height: 44px; }
  .row-btn { min-height: 32px; }
  .ns-label { padding: 8px 12px; font-size: 13px; }
  .set-row, .slider { min-height: 44px; }
  .search { min-height: 44px; }
  .search .icon-btn { width: 40px; height: 40px; }
  .root[data-search="true"] .controls { top: 70px; }
  .slider { height: 44px; }
}

/* Narrow embeds (phones, side panels): details move to the top, full width. */
@container mg (width < 560px) {
  .hint { display: none; }
  .detail { left: 14px; right: 14px; width: auto; max-height: 46%; }
  .fresh { display: none; }
  .wide { display: none; }
  .search { top: 66px; width: auto; right: 14px; }
  .root[data-search="true"] .top { max-width: calc(100% - 28px); }
  .root[data-search="true"] .controls, .root[data-search="true"] .detail, .root[data-search="true"] .settings { top: 120px; }
  .root[data-search="true"] .detail, .root[data-search="true"] .settings { max-height: calc(100% - 134px); }
  .settings { left: 14px; right: 14px; width: auto; }
  .controls { width: 214px; }
}

@media (prefers-reduced-motion: reduce) {
  .enter > *, .detail[data-open="true"] { animation: none; }
  .orbit i { animation: none; border-color: var(--c-mem-stroke); }
  .legend-head svg, .row-btn .chev, .hint, .switch, .switch i, .slider::-webkit-slider-thumb { transition: none; }
  .settings[data-open="true"] { animation: none; }
  button.pill:active, .step:active { transform: none; }
}
`;
