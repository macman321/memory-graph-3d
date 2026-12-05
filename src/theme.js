// Colours. "light" matches the Supermemory console; "dark" follows the defaults in their open-source package.
// Any of these can be overridden from the page's CSS with --mg-<name>, e.g. memory-graph-3d { --mg-bg: #fff }.

export const THEMES = {
  light: {
    bg: "#f5f5f5",
    surface: "#ffffff",
    border: "#e4e5e9",
    text: "#14171f",
    textMuted: "#636b78",
    doc: "#9fa3ac",
    memStroke: "#4a7af0",
    memFill: "#dfeafc",
    edgeSource: "#c9cbd1",
    edgeSourceStrong: "#585e6c",
    derives: "#a78b33",
    updates: "#5f30a2",
    related: "#3e755a",
    recent: "#3f8f66",
    expiring: "#c67d2a",
    forgotten: "#d4544e",
    focus: "#2f5fd8",
    signal: "#2456e0",
  },
  dark: {
    bg: "#0f1419",
    surface: "#1a1f29",
    border: "#2f3541",
    text: "#ffffff",
    textMuted: "#9aa7b8",
    doc: "#667080",
    memStroke: "#5b93e0",
    memFill: "#0d2034",
    edgeSource: "#39414e",
    edgeSourceStrong: "#a3afc0",
    derives: "#fbbf24",
    updates: "#9b8ae6",
    related: "#5fae8b",
    recent: "#10b981",
    expiring: "#f59e0b",
    forgotten: "#ef4444",
    focus: "#8fb4ff",
    signal: "#a9cdff",
  },
};

const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Resolve the palette for an element: theme attribute, then --mg-* overrides from CSS. */
export function resolveColors(host, theme) {
  let name = theme;
  if (name !== "light" && name !== "dark") {
    name = name === "auto" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  const base = THEMES[name];
  const style = getComputedStyle(host);
  const colors = { name };
  for (const key of Object.keys(base)) {
    const override = style.getPropertyValue(`--mg-${kebab(key)}`).trim();
    colors[key] = override || base[key];
  }
  return colors;
}

export function cssVariables(colors) {
  return Object.entries(colors)
    .filter(([key]) => key !== "name")
    .map(([key, value]) => `--c-${kebab(key)}:${value}`)
    .join(";");
}
