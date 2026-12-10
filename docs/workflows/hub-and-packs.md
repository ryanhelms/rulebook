---
type: Guide
title: Centralized Hubs & Packs
description: Share canonical rules and composable packs across multiple repositories using a git-backed rulebook hub with SHA-256 locking.
status: stable
tags: [hub, packs, overrides, lockfile]
generated:
  by: plugin-forge/0.4.0
  at: "2026-12-10T21:15:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Centralized Hubs & Packs

Rulebook works standalone per project or connected to a centralized git hub repository (such as `ryanhelms/plugin-rulebook-hub`).

## Hub Layout

```text
plugin-rulebook-hub/
├── rulebook-hub.json
├── packs/
│   ├── base.json
│   ├── git-workflow.json
│   ├── plugin-core.json
│   ├── plugin-website.json
│   └── plugin-full.json
└── rules/
    ├── global/
    ├── stacks/
    └── workflows/
```

## Portable Subscription & Locking

- `.rules/config.json` stores only portable hub metadata (`name`, `remote`, `packs`, `rules`) — never machine-specific absolute paths.
- `hub sync` materializes subscribed rules under `.rules/hub/<hub>/` and records exact SHA-256 hashes in `.rules/hub-lock.json`.
- To customize a hub rule locally without editing the hub copy, create a local canonical rule with `overrides: "hub/<hub>/<relPath>"`.

See [Projections, Budgets & CI](projections-and-ci.md) and [CLI & MCP Reference](../reference/cli-and-mcp.md).
