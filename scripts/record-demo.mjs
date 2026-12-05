// Records the demo video off-screen (nothing appears on your display), on sample data.
//   npm run dev   (in another terminal, without a key)   then   node scripts/record-demo.mjs [out-dir]
// Needs ffmpeg on the PATH. Writes demo.mp4 and demo.gif.
import { chromium } from "playwright";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const out = process.argv[2] ?? "docs";
const base = process.env.BASE ?? "http://localhost:4173";
const frames = join(out, ".frames");
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
const W = 1440, H = 810;

const browser = await chromium.launch({ args: [process.env.SOFTWARE ? "--use-angle=swiftshader" : "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.goto(`${base}/?theme=dark&spaces=main:5200,atlas:1500,birch:1300,cedar:1200,delta:1100,ember:1000,flint:500`);
await page.waitForFunction(() => window.graph?._scene?.settled, null, { timeout: 240000 });
await page.evaluate(() => {
  // The demo page's own heading is not part of the component: hide it so the graph fills the frame.
  document.querySelector("h1").remove();
  document.querySelector("#mode").remove();
  document.body.style.padding = "0";
  // A drawn pointer, because an off-screen browser has none.
  const dot = document.createElement("div");
  dot.style.cssText = "position:fixed;z-index:99999;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,255,255,.22);border:1.5px solid rgba(255,255,255,.9);pointer-events:none;transition:transform .12s, background .12s;will-change:left,top";
  document.body.append(dot);
  addEventListener("mousemove", (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }, true);
  addEventListener("mousedown", () => { dot.style.transform = "scale(.7)"; dot.style.background = "rgba(255,255,255,.55)"; }, true);
  addEventListener("mouseup", () => { dot.style.transform = ""; dot.style.background = "rgba(255,255,255,.22)"; }, true);
});
await page.waitForTimeout(600);
await page.evaluate(() => window.graph.fit());
await page.mouse.move(W * 0.62, H * 0.7);
await page.waitForTimeout(1500);

const cdp = await page.context().newCDPSession(page);
const shots = [];
let pending = [];
cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
  const name = `f${String(shots.length).padStart(5, "0")}.jpg`;
  shots.push({ name, t: metadata.timestamp });
  pending.push(writeFile(join(frames, name), Buffer.from(data, "base64")));
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 93, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

const wait = (ms) => page.waitForTimeout(ms);
const fit = page.getByRole("button", { name: "Fit" });
let at = { x: W * 0.62, y: H * 0.7 };
async function glide(x, y, ms = 700) {
  const steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    await page.mouse.move(at.x + (x - at.x) * e, at.y + (y - at.y) * e);
    await wait(ms / steps);
  }
  at = { x, y };
}
async function to(locator, ms = 700) {
  const box = await locator.boundingBox();
  await glide(box.x + box.width / 2, box.y + box.height / 2, ms);
}
async function click(locator, ms = 700) {
  await to(locator, ms);
  await wait(120);
  await page.mouse.down();
  await wait(90);
  await page.mouse.up();
}
async function slide(locator, fraction, ms = 1100) {
  const box = await locator.boundingBox();
  const value = await locator.evaluate((i) => (i.value - i.min) / (i.max - i.min));
  const y = box.y + box.height / 2;
  const pad = 13;
  const xAt = (f) => box.x + pad + (box.width - pad * 2) * f;
  await glide(xAt(value), y, 600);
  await page.mouse.down();
  await glide(xAt(fraction), y, ms);
  await page.mouse.up();
}

// 1. The whole map, turning on its own, signals travelling.
await wait(3600);

// 2. Zoom into the biggest lobe and turn it by hand.
await glide(W * 0.5, H * 0.52, 600);
for (let i = 0; i < 26; i++) { await page.mouse.wheel(0, -90); await wait(45); }
await wait(700);
await page.mouse.down();
await glide(W * 0.68, H * 0.44, 1500);
await glide(W * 0.56, H * 0.6, 1200);
await page.mouse.up();
await wait(500);

// 3. Click a well-connected memory near the middle of the view: its details open.
const spot = await page.evaluate(([w, h]) => {
  const g = window.graph, s = g._scene;
  let best = null;
  g._model.nodes.forEach((n, i) => {
    if (n.kind !== "memory" || n.degree < 3) return;
    const p = s.screenPosition(i);
    if (!p || p.x < w * 0.3 || p.x > w * 0.62 || p.y < h * 0.3 || p.y > h * 0.7) return;
    if (s.pick(p.x, p.y) !== i) return;
    if (!best || n.degree > best.degree) best = { x: p.x, y: p.y, degree: n.degree };
  });
  return best;
}, [W, H]);
if (spot) {
  await glide(spot.x, spot.y, 900);
  await wait(500);
  await page.mouse.down(); await wait(80); await page.mouse.up();
  await wait(2200);
  await click(page.getByRole("button", { name: "Close details" }), 600);
} else console.log("no node found to click");
await wait(300);

// 4. Search: everything else dims, the memory path stays lit.
await click(fit, 600);
await wait(1100);
const search = page.getByPlaceholder("Find a topic or keyword");
await click(search, 700);
await page.keyboard.type("garden", { delay: 120 });
await wait(2400);
await page.keyboard.press("Enter");
await wait(2000);
await click(page.getByRole("button", { name: "Clear search" }), 500);
await click(fit, 600);
await wait(1100);

// 5. Settings: brighter connectors, bigger nodes, hide documents.
await click(page.getByRole("button", { name: "Settings", exact: true }), 700);
await wait(600);
await slide(page.getByRole("slider", { name: "Connector brightness" }), 0.95);
await wait(800);
await slide(page.getByRole("slider", { name: "Node size" }), 0.5);
await wait(800);
await click(page.getByRole("switch", { name: "Documents", exact: true }), 700);
await wait(1800);
await click(page.getByRole("switch", { name: "Documents", exact: true }), 300);
await wait(900);
await slide(page.getByRole("slider", { name: "Node size" }), 0.2, 700);
await slide(page.getByRole("slider", { name: "Connector brightness" }), 0.5, 700);
await click(page.getByRole("button", { name: "Close settings" }), 500);
await wait(400);

// 6. Namespaces: switch two agents off and on again.
await click(page.getByRole("button", { name: /namespaces/i }).first(), 700);
await wait(500);
const items = page.locator("memory-graph-3d [role=menu] [role^=menuitem]");
const n = await items.count();
if (n >= 4) {
  await click(items.nth(n - 1), 500); await wait(700);
  await click(items.nth(n - 2), 400); await wait(1500);
  await click(items.nth(n - 2), 300); await wait(500);
  await click(items.nth(n - 1), 400); await wait(700);
} else console.log("namespace items found:", n);
await page.keyboard.press("Escape");
await click(fit, 600);
await glide(W * 0.6, H * 0.78, 500);

// 7. Back to the whole map.
await wait(3600);

await cdp.send("Page.stopScreencast");
await Promise.all(pending);
await browser.close();

// Frames carry their own timestamps: keep the real pacing.
const list = shots.map((s, i) => `file '${s.name}'\nduration ${Math.max(0.001, (shots[i + 1]?.t ?? s.t + 0.033) - s.t).toFixed(4)}`).join("\n") + `\nfile '${shots.at(-1).name}'\n`;
await writeFile(join(frames, "list.txt"), list);
const seconds = shots.at(-1).t - shots[0].t;
console.log(`${shots.length} frames over ${seconds.toFixed(1)} s (${(shots.length / seconds).toFixed(1)} fps)`);
const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
ff(["-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"), "-c:v", "libx264", "-crf", "27", "-preset", "slow", "-vf", "fps=30,scale=1280:-2,format=yuv420p", "-movflags", "+faststart", join(out, "demo.mp4")]);
console.log("wrote", join(out, "demo.mp4"));
