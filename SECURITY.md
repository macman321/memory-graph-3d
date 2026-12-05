# Security

This component shows private data: the memories of whoever is signed in. These are the rules it is built on,
and what to check in your own setup.

## How it keeps data private

- **The Supermemory API key never reaches the browser.** The browser talks only to your own server route; the
  route talks to Supermemory. The key is read from the server's environment (`SUPERMEMORY_API_KEY`).
- **Your server decides whose memories are shown.** `getNamespaces(request)` is your sign-in check. It returns the
  namespaces this caller may see, or nothing, which answers `401`. The browser can ask for one namespace by name,
  but anything outside the list is refused with `403`. There is no way to turn this check off: the handler throws
  at start-up without it.
- **Errors do not leak.** The browser receives a short code (`not_signed_in`, `rate_limited`, ...). The detail from
  Supermemory goes only to your `onError` log.
- **Memory text is never inserted as HTML.** Titles and memory text are written as plain text, so content stored
  in a memory cannot run script in the page.
- **No tracking, no third-party requests.** The bundle makes no network calls except to the `endpoint` and
  `activity-endpoint` you give it. three.js and d3-force-3d are bundled in, not loaded from a CDN.
- **Settings stay in the browser** (`localStorage`): sizes and switches only, never data.

## Your part

- Put the key in your host's secret store or a git-ignored `.env`. Never in browser code, HTML, a `NEXT_PUBLIC_` or
  `VITE_` variable, or a commit.
- Make `getNamespaces` read your real session. Do not take the namespace from the request on trust.
- Supermemory's graph endpoint needs a full-access key, so the route in front of it is the only thing limiting
  what a visitor can read. Treat it like any route that returns private data: same-site cookies or tokens, and
  HTTPS.
- The activity route (`/api/activity`) reveals how busy a machine is. Pass `authorize` so only signed-in users can
  read it.
- The local demo (`npm run dev`) listens on `127.0.0.1` only and has no sign-in. Do not expose it to a network.
- `cloud/` is a complete private deployment for Cloudflare: Cloudflare Access in front, and the Worker verifies the
  Access token and an email allow-list itself, so it fails closed if Access is misconfigured.

## Reporting a problem

Please report privately through
[GitHub's "Report a vulnerability"](https://github.com/macman321/memory-graph-3d/security/advisories/new),
not a public issue. Do not include real keys or memory content. You will get a reply within a few days.
