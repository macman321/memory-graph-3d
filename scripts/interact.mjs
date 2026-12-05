// Real pointer / wheel / keyboard checks against the running demo.
import { chromium } from "playwright";
const out = process.argv[2] ?? "shots";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto((process.env.BASE ?? "http://localhost:4173") + "/?size=medium");
await page.waitForFunction(() => window.graph?._scene?.settled, null, { timeout: 60000 });
await page.waitForTimeout(500);
const state = () => page.evaluate(() => {
  const s = window.graph._scene;
  return { zoom: Math.round(s.zoomPercent), cam: s.camera.position.toArray().map(Math.round), target: s.controls.target.toArray().map(Math.round), selected: s.selected,
    detail: window.graph.shadowRoot.querySelector(".detail").dataset.open, legend: window.graph.shadowRoot.querySelector(".legend").dataset.open };
});
const results = {};
const start = await state();
// drag to rotate
await page.mouse.move(700, 450); await page.mouse.down(); await page.mouse.move(900, 380, { steps: 12 }); await page.mouse.up();
await page.waitForTimeout(500);
const rotated = await state();
results.dragRotates = String(rotated.cam) !== String(start.cam) && Math.abs(rotated.zoom - start.zoom) <= 1 && rotated.selected === -1;
// scroll to zoom
await page.mouse.wheel(0, -600); await page.waitForTimeout(600);
const zoomed = await state();
results.scrollZoomsIn = zoomed.zoom > rotated.zoom;
// right-drag to pan
await page.mouse.move(700, 450); await page.mouse.down({ button: "right" }); await page.mouse.move(600, 500, { steps: 8 }); await page.mouse.up({ button: "right" });
await page.waitForTimeout(400);
const panned = await state();
results.rightDragPans = String(panned.target) !== String(zoomed.target);
// Z = fit
await page.keyboard.press("z"); await page.waitForTimeout(600);
const fitted = await state();
results.zFits = Math.abs(fitted.zoom - start.zoom) <= 2;
// + button
await page.locator("memory-graph-3d").getByRole("button", { name: "Zoom in" }).click(); await page.waitForTimeout(500);
results.plusZooms = (await state()).zoom > fitted.zoom;
await page.keyboard.press("z"); await page.waitForTimeout(500);
// click a node
const pos = await page.evaluate(() => {
  const g = window.graph, s = g._scene;
  const r = s.renderer.domElement.getBoundingClientRect();
  for (const n of g._model.nodes.filter((n) => n.kind === "memory")) {
    const p = s.screenPosition(n.index);
    const x = r.left + p.x, y = r.top + p.y;
    if (x > 420 && x < 820 && y > 120 && y < 720 && s.pick(x, y, 0) === n.index) return { x, y, id: n.id };
  }
});
await page.mouse.move(pos.x, pos.y); await page.waitForTimeout(250);
results.hoverShowsTip = await page.evaluate(() => window.graph.shadowRoot.querySelector(".tip").dataset.open === "true");
await page.screenshot({ path: `${out}/hover.png` });
await page.mouse.click(pos.x, pos.y); await page.waitForTimeout(400);
const picked = await state();
results.clickSelects = picked.selected >= 0 && picked.detail === "true";
await page.keyboard.press("Escape"); await page.waitForTimeout(200);
results.escapeClears = (await state()).selected === -1;
// legend
await page.locator("memory-graph-3d").getByRole("button", { name: "Legend" }).click();
results.legendOpens = (await state()).legend === "true";
// C = center after pan
await page.keyboard.press("c"); await page.waitForTimeout(500);
console.log(results, errors.length ? errors : "no console errors");
await browser.close();
process.exit(Object.values(results).every(Boolean) && !errors.length ? 0 : 1);
