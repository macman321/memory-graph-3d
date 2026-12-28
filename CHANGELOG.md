# Changelog

## 0.1.2

- Security: fixes from the skills.sh Snyk audit. The skill helper's cleanup of a half-downloaded viewer folder now
  refuses an empty path, a path with `..`, or anything outside the cache folder (no bare `rm -rf` on a variable).

## 0.1.1

- OpenClaw skill: `openclaw skills install git:macman321/memory-graph-3d`, then ask your agent to show your memory map.
  It runs the viewer on your own machine only and never prints or stores the key.

## 0.1.0

First public release.

- `<memory-graph-3d>` custom element: a Supermemory space in 3D, in one self-contained file.
- One lobe per namespace, with bridges between them, floating names and a namespace checklist.
- Signals that travel along the links; optionally driven by a computer's CPU and GPU load.
- Search that lights up a memory path and dims the rest.
- Settings: node size, connector brightness, how many nodes are shown, a switch per node type, signals, slow rotation.
- Server route helper that keeps the API key private and limits each caller to their own namespaces; loads very
  large graphs in parts.
- Private Cloudflare deployment (`cloud/`), a local demo, and a Claude Code skill that installs it into a project.
