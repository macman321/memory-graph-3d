// How busy this computer is, for the graph's signals: CPU load sets how many travel, GPU load how fast.
// Node only (it reads the operating system). Put it behind the same sign-in as the graph route.
//
//   import { createActivityHandler } from "memory-graph-3d/activity";
//   const activity = createActivityHandler({ authorize: (request) => isSignedIn(request) });
//   // GET /api/activity -> { "cpu": 0.23, "gpu": 0.08 }   (each 0..1; gpu is null when it can't be read)

import os from "node:os";
import { execFile } from "node:child_process";

function cpuTimes() {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    for (const value of Object.values(cpu.times)) total += value;
    idle += cpu.times.idle;
  }
  return { idle, total };
}

const run = (command, args) =>
  new Promise((resolve) => {
    execFile(command, args, { timeout: 1500, maxBuffer: 8 << 20 }, (error, stdout) => resolve(error ? null : String(stdout)));
  });

async function gpuLoad() {
  if (process.platform === "darwin") {
    // Built into macOS, no admin rights needed.
    const out = await run("/usr/sbin/ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"]);
    const values = [...(out ?? "").matchAll(/"Device Utilization %"=(\d+)/g)].map((m) => Number(m[1]));
    return values.length ? Math.max(...values) / 100 : null;
  }
  const out = await run("nvidia-smi", ["--query-gpu=utilization.gpu", "--format=csv,noheader,nounits"]);
  const values = (out ?? "").split("\n").map((line) => Number.parseFloat(line)).filter(Number.isFinite);
  return values.length ? Math.max(...values) / 100 : null;
}

/** @returns {() => Promise<{cpu:number, gpu:number|null}>} a reader that measures at most once a second */
export function createActivityReader() {
  let last = cpuTimes();
  let cpu = 0;
  let cached = null;
  let at = 0;
  // Keep a rolling one-second CPU measurement while the server runs.
  setInterval(() => {
    const next = cpuTimes();
    const total = next.total - last.total;
    if (total > 0) cpu = 1 - (next.idle - last.idle) / total;
    last = next;
  }, 1000).unref();
  return async function read() {
    if (cached && Date.now() - at < 1000) return cached;
    at = Date.now();
    cached = { cpu: Math.min(1, Math.max(0, cpu)), gpu: await gpuLoad() };
    return cached;
  };
}

/**
 * GET handler (Request -> Response). `authorize(request)` returns true for callers allowed to see this computer's load.
 * @param {{authorize?: (request: Request) => boolean | Promise<boolean>}} [options]
 */
export function createActivityHandler({ authorize } = {}) {
  const read = createActivityReader();
  return async function activityHandler(request) {
    const headers = { "Content-Type": "application/json", "Cache-Control": "private, no-store" };
    if (authorize && !(await authorize(request))) return new Response('{"error":"not_signed_in"}', { status: 401, headers });
    return new Response(JSON.stringify(await read()), { headers });
  };
}
