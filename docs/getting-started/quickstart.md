---
type: Guide
title: Quickstart
description: Install Rulebook and run your first init, sync, and audit across Claude Code, Codex, and Antigravity.
status: stable
tags: [quickstart, install, init, sync]
generated:
  by: plugin-forge/0.4.0
  at: "2026-12-10T21:15:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Quickstart

## Install

```bash
/plugin install rulebook --marketplace ryanhelms/marketplace
```

## Initialize a Repository

```bash
node scripts/rulebook.mjs init --embed-sync
```

`--embed-sync` copies a standalone zero-dependency `.rules/sync.mjs` into the repository so CI runners can verify `node .rules/sync.mjs --check` without installing the plugin globally.

## Subscribe to a Shared Hub

```bash
node scripts/rulebook.mjs hub subscribe plugin-rulebook-hub --packs plugin-full
node scripts/rulebook.mjs hub sync
```

## Verify Projections & Budgets

```bash
node .rules/sync.mjs --check
node scripts/rulebook.mjs audit
```

See [Centralized Hubs & Packs](../workflows/hub-and-packs.md) and [CLI & MCP Reference](../reference/cli-and-mcp.md).
