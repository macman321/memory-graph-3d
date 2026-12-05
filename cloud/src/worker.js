// Memory Map on Cloudflare: the 3D graph as a private site.
//
// Sign-in is Cloudflare Access. The Worker does not trust the edge blindly: it verifies the signed token Access
// attaches (Cf-Access-Jwt-Assertion) against the team's public keys and this application's AUD tag, then checks
// the email against ALLOWED_EMAILS. If any of that is not configured, it fails closed.
// The Supermemory key is a Worker secret and never reaches the browser.

import { createMemoryGraphHandler } from "../../src/server.js";

const HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const list = (value) => String(value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

let keyCache = { at: 0, keys: [] };
const decodePart = (part) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** The signed-in email, or null. */
async function signedInEmail(request, env) {
  const team = String(env.ACCESS_TEAM_DOMAIN ?? "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const aud = env.ACCESS_AUD;
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!team || !aud || !token) return null;
  try {
    const [head, payload, signature] = token.split(".");
    const header = JSON.parse(new TextDecoder().decode(decodePart(head)));
    const claims = JSON.parse(new TextDecoder().decode(decodePart(payload)));
    if (header.alg !== "RS256") return null;
    let jwk = keyCache.keys.find((k) => k.kid === header.kid);
    if (!jwk || Date.now() - keyCache.at > 3600_000) {
      const response = await fetch(`https://${team}/cdn-cgi/access/certs`);
      if (!response.ok) return null;
      keyCache = { at: Date.now(), keys: (await response.json()).keys ?? [] };
      jwk = keyCache.keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodePart(signature), new TextEncoder().encode(`${head}.${payload}`));
    const now = Date.now() / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!valid || !audiences.includes(aud) || claims.iss !== `https://${team}`) return null;
    if (typeof claims.exp !== "number" || claims.exp < now || (typeof claims.nbf === "number" && claims.nbf > now + 60)) return null;
    const email = String(claims.email ?? "").toLowerCase();
    return email && list(env.ALLOWED_EMAILS).map((e) => e.toLowerCase()).includes(email) ? email : null;
  } catch {
    return null;
  }
}

let graph = null;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (url.pathname === "/api/health") return json(200, { ok: true });

    const email = await signedInEmail(request, env);
    if (!email) return json(401, { error: "not_signed_in" });

    if (url.pathname === "/api/memory-graph" && request.method === "POST") {
      // Only our own page may call this (blocks cross-site form posts riding the sign-in cookie).
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) return json(403, { error: "namespace_denied" });

      graph ??= createMemoryGraphHandler({
        apiKey: env.SUPERMEMORY_API_KEY,
        getNamespaces: () => list(env.SUPERMEMORY_NAMESPACES),
        pagesPerRequest: 40, // stays under the Worker's limit on outgoing requests
        cacheSeconds: 0,
        onError: (error) => console.error("memory-graph", error?.code ?? "", error?.message ?? error),
      });

      // Each part of the graph is kept at the edge for 15 minutes, so reopening the page is quick.
      // Refresh in the page skips the stored copy and replaces it.
      const body = await request.clone().json().catch(() => ({}));
      const part = body?.paged === true && typeof body.namespace === "string";
      const cacheKey = part
        ? new Request(`https://cache.memory-map.internal/v2/${encodeURIComponent(body.namespace)}/${encodeURIComponent(body.cursor || "start")}`)
        : null;
      if (cacheKey && body.refresh !== true && list(env.SUPERMEMORY_NAMESPACES).includes(body.namespace)) {
        const hit = await caches.default.match(cacheKey);
        if (hit) return new Response(hit.body, { headers: HEADERS });
      }
      const response = await graph(request);
      if (cacheKey && response.ok) {
        const copy = new Response(response.clone().body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=900" } });
        ctx.waitUntil(caches.default.put(cacheKey, copy));
      }
      return new Response(response.body, { status: response.status, headers: HEADERS });
    }
    return json(404, { error: "not_found" });
  },
};
