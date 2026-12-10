---
type: Reference
title: CLI & MCP Reference
description: Complete matrix of Rulebook's 19 zero-dependency stdio MCP tools and CLI subcommands across docs, rules, and hub management.
status: stable
tags: [reference, cli, mcp, tools]
generated:
  by: plugin-forge/0.4.0
  at: "2026-12-10T21:15:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# CLI & MCP Reference

## Provider Reference Tools

| MCP Tool | Purpose |
| :--- | :--- |
| `docs_list` | List bundled Claude Code, Codex, and Antigravity reference documents |
| `docs_read` | Read a provider reference file by provider + doc key |
| `docs_search` | Search bundled provider docs for exact harness behavior |
| `docs_matrix` | Return the cross-harness compatibility matrix |

## Rule Management Tools

| MCP Tool | CLI Command | Purpose |
| :--- | :--- | :--- |
| `rules_status` | `status` | Inspect scope, hub subscription, drift, and harness budgets |
| `rules_init` | `init` | Initialize `.rules/` (project) or `~/.config/rulebook/` (global) |
| `rules_list` | `list` | List canonical rules with mode, scope, and source |
| `rules_read` | `read <id>` | Read a canonical rule's frontmatter and body |
| `rules_upsert` | `upsert` | Create or update a canonical rule and sync projections |
| `rules_remove` | `remove <id>` | Delete a canonical rule and prune stale projections |
| `rules_sync` | `sync [--check]` | Compile projections or verify zero drift in CI |
| `rules_audit` | `audit` | Audit frontmatter, brace budgets, bloat, and contradictions |
| `rules_migrate` | `migrate` | Import existing `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`, etc. |

## Hub Tools

| MCP Tool | CLI Command | Purpose |
| :--- | :--- | :--- |
| `hub_init` | `hub init` | Initialize a centralized hub repository |
| `hub_register` | `hub register` | Register an existing hub repo in `~/.config/rulebook/config.json` |
| `hub_browse` | `hub browse` | Browse packs and rules inside a registered hub |
| `hub_store` | `hub store` | Store or promote a rule into a hub (auto-commits locally) |
| `hub_subscribe` | `hub subscribe` | Subscribe a project or global scope to hub packs/rules |
| `hub_sync` | `hub sync` | Pull hub updates, refresh `hub-lock.json`, and re-project |

See [Rulebook Overview](../getting-started/overview.md) and [Quickstart](../getting-started/quickstart.md).
