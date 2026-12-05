// One headless screenshot: node scripts/shot-one.mjs <out.png> "<query>" [width] [height] [js to run after settling]
import { chromium } from "playwright";

const [out, query = "", width = "1180", height = "820", action = ""] = process.argv.slice(2);
const base = process.env.BASE ?? "http://localhost:4173";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) }, deviceScaleFactor: 2 });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(base + "/" + query);
const t0 = Date.now();
await page.waitForFunction(() => window.graph?.stats, null, { timeout: 120000 }).catch(() => errors.push("no data in 120s"));
const loaded = Date.now() - t0;
await page.waitForFunction(() => window.graph?._scene?.settled || !window.graph?.stats?.memories, null, { timeout: 240000 }).catch(() => errors.push("layout did not settle in 240s"));
const settled = Date.now() - t0;
if (action) await page.evaluate(action);
await page.waitForTimeout(action ? 2500 : 1500);
const info = await page.evaluate(() => {
  const s = window.graph._scene;
  return { nodes: window.graph._model.nodes.length, edges: window.graph._model.edges.length, signals: s.sigActive, worker: Boolean(window.Worker), zoom: Math.round(s.zoomPercent) };
});
await page.screenshot({ path: out });
console.log(out, { loaded, settled, ...info }, errors.length ? errors : "no errors");
await browser.close();
