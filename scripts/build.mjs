import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

const banner = { js: "/* memory-graph-3d — MIT. Bundles three.js (MIT) and d3-force-3d (MIT). */" };
// The layout runs in a Web Worker. Its code is built first and carried inside the main file as text,
// so a site still copies a single file.
const worker = await build({ entryPoints: ["src/layout-worker.js"], bundle: true, minify: true, format: "iife", target: "es2022", write: false, legalComments: "none" });
const define = { __LAYOUT_WORKER__: JSON.stringify(worker.outputFiles[0].text) };

const common = { define, entryPoints: ["src/index.js"], bundle: true, minify: true, target: "es2022", banner, legalComments: "none" };

// One self-contained file for any site: <script type="module" src="memory-graph-3d.js">
await build({ ...common, format: "esm", outfile: "dist/memory-graph-3d.js" });
// Classic <script> tag build for sites without module support in their pipeline.
await build({ ...common, format: "iife", globalName: "MemoryGraph3D", outfile: "dist/memory-graph-3d.global.js" });
// Server helper as a single dependency-free file, easy to copy into any backend.
await build({ entryPoints: ["src/server.js"], bundle: true, format: "esm", platform: "neutral", target: "es2022", external: ["node:*"], outfile: "dist/server.js" });

// Keep the skill's copies in step with the build.
const assets = "skills/memory-graph-3d/assets";
await mkdir(assets, { recursive: true });
await copyFile("dist/memory-graph-3d.js", `${assets}/memory-graph-3d.js`);
await copyFile("dist/server.js", `${assets}/memory-graph-server.js`);
await copyFile("src/activity.js", `${assets}/memory-graph-activity.js`);
// The Cloudflare site serves the same file.
await mkdir("cloud/public", { recursive: true });
await copyFile("dist/memory-graph-3d.js", "cloud/public/memory-graph-3d.js");
// The OpenClaw skill is written once in openclaw-skill/. A copy at the repository root lets
// `openclaw skills install git:macman321/memory-graph-3d` work.
await copyFile("openclaw-skill/SKILL.md", "SKILL.md");
await copyFile("openclaw-skill/scripts/memory-map.sh", "scripts/memory-map.sh");
console.log("built dist/ and skill assets");
