// Headless screenshots for visual checks: node scripts/shots.mjs [outDir]
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const out = process.argv[2] ?? "shots";
const base = process.env.BASE ?? "http://localhost:4173";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const shots = [
  ["ipad-landscape", 1180, 820, "?size=medium&legend=open", null],
  ["ipad-landscape-large", 1180, 820, "?size=large", null],
  ["ipad-portrait-dark", 820, 1180, "?size=medium&theme=dark&legend=open", null],
  ["iphone", 390, 844, "?size=medium", null],
  ["selected", 1180, 820, "?size=medium", "select"],
  ["iphone-selected", 390, 844, "?size=small", "select"],
  ["empty", 1180, 820, "?size=empty", null],
];
for (const [name, width, height, query, action] of shots) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: width < 500 });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base + "/" + query);
  await page.waitForFunction(() => window.graph?.stats, null, { timeout: 15000 }).catch(() => {});
  const t0 = Date.now();
  await page.waitForFunction(() => window.graph?._scene?.settled || !window.graph?.stats?.memories, null, { timeout: 60000 }).catch(() => errors.push("layout did not settle in 60s"));
  const settle = Date.now() - t0;
  await page.waitForTimeout(600);
  if (action === "select") {
    await page.evaluate(() => {
      const g = window.graph;
      const n = g._model.nodes.filter((n) => n.kind === "memory" && n.isUpdate).sort((a, b) => b.degree - a.degree)[0];
      g.select(n.id);
    });
    await page.waitForTimeout(700);
  }
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name, `settled in ${settle}ms`, errors.length ? errors : "no errors");
  await page.close();
}
await browser.close();
