---
type: Reference
title: CLI & MCP Reference
description: Complete catalog of Rulebook's 27 zero-dependency stdio MCP tools, 16 bundled provider reference resources, CLI commands, and environment variables.
status: stable
tags: [reference, cli, mcp, tools, resources, env, spi, policies]
generated:
  by: rulebook/0.4.0
  at: "2026-12-11T10:48:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# CLI & MCP Reference

Rulebook exposes both a **CLI** (`node scripts/rulebook.mjs <command>`) and a zero-dependency **stdio JSON-RPC 2.0 MCP server** (`node scripts/rulebook.mjs mcp`, supporting MCP protocol versions `2025-11-25`, `2025-06-18`, `2025-03-26`, and `2024-11-05`, with a 2 MiB max frame size).

All `rules_*` and `hub_subscribe` / `hub_sync` tools accept `scope: "project" | "global"` (default `"project"`) and optional `repo_path` (CLI equivalents: `--global` or `--repo <dir>`).

## Provider Reference Tools (4)

| MCP Tool | CLI Command | Key Arguments & Behavior |
| :--- | :--- | :--- |
| `docs_list` | `docs list [--provider <p>]` | List bundled official provider reference docs; optional `provider` filter (`claude`, `codex`, `antigravity`, `cross-provider`) |
| `docs_read` | `docs read [--uri <u> \| --provider <p> --topic <t>]` | Read one bundled reference doc in full (with official source URLs) by `uri` or `provider` + `topic` |
| `docs_search` | `docs search <query> [--provider <p>] [--limit <n>]` | Keyword/tag search across all 16 bundled docs (`limit` default `6`, max `20`) |
| `docs_matrix` | `docs matrix [<topic>]` | Return targeted cross-provider authoring guidance for `always`, `glob`, `on-demand`, `manual`, `monorepo`, `symlinks`, `budgets`, `execpolicy`, `plugins`, `global`, `hub`, or `all` (default) |

## Bundled MCP Resources (16)

Served via `resources/list` and `resources/read` (`mimeType: text/markdown`) from `references/`:

- **Cross-provider (1):** `rulebook://docs/index`
- **Claude Code (5):** `rulebook://docs/claude/{rules-discovery,modular-rules,imports-and-symlinks,budgets-and-auditing,plugins}`
- **OpenAI Codex (5):** `rulebook://docs/codex/{agents-md,modular-and-skills,execpolicy-rules,budgets-and-limits,plugins}`
- **Google Antigravity (5):** `rulebook://docs/antigravity/{rules-discovery,modular-rules,manifests-and-includes,budgets-and-limits,plugins}`

## Rule, Provenance, Bootstrap, Policy & Migration Tools (16)

| MCP Tool | CLI Command | Key Arguments & Behavior |
| :--- | :--- | :--- |
| `rules_bootstrap` | `bootstrap [--global \| --repo <dir>] [--auto] [--dry-run]` | Idempotently initialize/absorb global & project rules using any Harness SPI `harness-discovery@1` provider (or built-in fallback), register neutral contract subscriptions + `policy-guard@1`, and enforce `autoInit` safety guardrails |
| `rules_adopt` | `adopt [--global \| --repo <dir>] [--apply]` | Idempotently discover, backup, deduplicate, and consolidate unmanaged native harness instructions, modular rules, and `.codex/rules/*.rules` policies |
| `rules_absorb` | `absorb [--global \| --repo <dir>] [--from-spi-event] [--dry-run]` | Auto-absorb direct native harness edits back into canonical rules/policies, notify the user, re-project all active harnesses, and refuse tampered `locked: true` hub rules |
| `rules_restore` | `restore [<backup-id>] [--global \| --repo <dir>]` | List timestamped pre-adoption/pre-absorption backup snapshots or restore a snapshot back to its original native paths |
| `policy_manage` | `policy <list\|upsert\|remove\|import\|check> [--global \| --repo <dir>]` | Manage canonical executable security policies (`.rules/policies/*.json`), import Starlark `.rules`, compile across Codex/Claude/hooks, and evaluate commands or URLs |
| `rules_status` | `status [--repo <dir>]` | Inspect `pluginVersion`, `pluginRoot`, project + global initialization/sync/multi-hub state, `budgetByOrigin`, and registered hubs |
| `rules_init` | `init [--global \| --repo <dir>] [--harnesses ...] [--agents-md-mode generated\|managed-section] [--embed-sync] [--dry-run] [--force]` | Initialize `.rules/` (project, v3) or `~/.config/rulebook/` (global, v3), write starter `core.md` if empty, optionally embed `.rules/sync.mjs`, and compile projections |
| `rules_list` | `list [--global \| --repo <dir>]` | List all canonical rules (local + pulled hub) with `mode`, `description`, `paths`, `overrides`, `harnesses`, `priority`, metrics, and projected targets |
| `rules_read` | `read <name> [--global \| --repo <dir>]` | Read one canonical rule (by name or relative path, e.g. `api`, `frontend/react.md`, `hub/<hub>/<rel>`) plus exact compiled projection previews |
| `rules_upsert` | `upsert <name> --mode <mode> [--description ...] [--path <glob>...] [--overrides <hub/rel>] [--locked] [--harness <h>...] [--priority <n>] [--id <slug>] [--body <text> \| --body-stdin] [--no-sync] [--force]` | Validate frontmatter & Claude brace budgets, write canonical rule, auto-sync projections, and return current `budgets` + `auditFindings` (MCP) |
| `rules_remove` | `remove <name> [--global \| --repo <dir>] [--no-sync]` | Delete a canonical rule and prune its generated harness projections |
| `rules_sync` | `sync [--global \| --repo <dir>] [--check] [--force]` (alias: `check`) | Compile projections from canonical rules or verify zero drift (`check: true`), enforcing hub layer order and strict `locked: true` policy locks |
| `rules_audit` | `audit [--global \| --repo <dir>]` | Run deterministic cross-harness validation (budgets + `budgetByOrigin`, frontmatter, globs/braces, drift, v3 config migration, policy lock violations, hub DAG cycles/ref conflicts/freshness/absolute-path leaks, `CLAUDE.local.md`, `.codex/rules/*.md`, unmanaged `.agents/rules/`, symlinks) |
| `rules_explain` | `explain [--global \| --repo <dir>] [--rule <filter>]` | Inspect effective rules, resolved multi-hub inheritance DAG & topological layer order, override provenance chain, policy lock violations, and per-origin `budgetByOrigin` breakdown |
| `rules_migrate_config` | `config migrate [--global \| --repo <dir>] [--apply]` | Preview (`dry_run: true`, default) or migrate legacy v1/v2 `config.json` (singular `hub` -> `hubs[]`), `.rules/local.json` (`hubLocalPath` -> `hubLocalPaths`), and `hub-lock.json` (v1 -> v2) to v3 |
| `rules_migrate` | `migrate [--repo <dir>] [--apply] [--remove-legacy] [--harnesses ...]` | Preview (`dry_run: true`, default) or import `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `GEMINI.md`, `.claude/rules/`, `.agents/rules/`, and `.cursor/rules/*.mdc` into `.rules/` while preserving `CLAUDE.local.md` and `.codex/rules/*.rules` |

## Centralized Hub Tools (7)

| MCP Tool | CLI Command | Key Arguments & Behavior |
| :--- | :--- | :--- |
| `hub_init` | `hub init <dir> [--name <n>] [--description <d>] [--remote <url>] [--default-branch <b>] [--extends <hub[:packs]>...] [--required-packs <a,b>] [--no-git-init] [--no-commit] [--no-register] [--set-default]` | Scaffold `rulebook-hub.json` v2 (with optional `extends` & `requiredPacks`), `rules/{global,stacks,workflows}/`, `packs/base.json`, and `README.md`, auto-commit locally by default, and register globally |
| `hub_extend` | `hub extend [--hub <n> \| --hub-path <dir>] --parent <p> [--remote <url>] [--parent-path <rel>] [--ref <ref>] [--packs <a,b>] [--include <r>...] [--exclude <r>...] [--remove] [--required-packs <a,b>] [--no-commit]` | MCP `action: "add" \| "remove" \| "set-required-packs"` to manage hub-to-hub `extends` inheritance and `requiredPacks` in `rulebook-hub.json`, refresh hub `README.md`, and auto-commit locally |
| `hub_register` | `hub list` / `hub register [--name <n>] [--hub-path <dir>] [--remote <url>] [--set-default]` / `hub unregister <name>` | MCP `action: "list" \| "register" \| "unregister"` to manage registered hubs in `~/.config/rulebook/config.json` |
| `hub_browse` | `hub browse` / `hub search <query>` / `hub read <rule-path>` (each accepts `[--hub <n>] [--hub-path <dir>] [--fetch]`) | MCP `action: "catalog" \| "search" \| "read"` to inspect hub packs (including inherited parent hubs & `requiredPacks`), search rules, or read one hub rule with SHA-256 |
| `hub_store` | `hub store [<name>] [--hub <n>] [--from-repo-rule <rel>] [--mode <m>] [--description <d>] [--path <g>...] [--overrides <parent/rel>] [--locked] [--pack <p>] [--pack-extends <p>...] [--link-local] [--no-commit] [--commit-message <m>] [--dry-run]` | Store a new rule or promote a project rule into the hub (supporting `locked: true`, child-hub `overrides`, and cross-hub `pack_extends` like `<parent>:<pack>`), update `packs/<pack>.json` and hub `README.md`, auto-commit locally (`commit: true` default; never pushes), and optionally link locally (`link_local`) |
| `hub_subscribe` | `hub subscribe [--global \| --repo <dir>] [--hub <n>] [--hub-path <dir>] [--remote <url>] [--packs a,b] [--include <r>...] [--exclude <r>...] [--ref <ref>] [--replace] [--before <h> \| --after <h> \| --position <n>] [--no-pull] [--force] [--fetch]` / `hub unsubscribe <name>` / `hub reorder <h1,h2,...>` | MCP `action: "subscribe" \| "unsubscribe" \| "reorder"` to manage 1-to-many ordered hub subscriptions in `.rules/config.json` v3 (or global `global.hubs[]`), materialize rules into `hub/<origin-hub>/`, write `hub-lock.json` v2, and sync projections |
| `hub_sync` | `hub sync\|check [--global \| --repo <dir>] [--check] [--fetch] [--force]` | Resolve the full multi-hub + inheritance DAG, enforce policy locks & SHA-256 tamper protection, materialize rules into `hub/<origin-hub>/`, refresh `hub-lock.json` v2, and re-compile projections (or check freshness read-only with `check: true`) |

## Standalone Embedded Script & Dev Scripts

- **Embedded CI sync:** `node .rules/sync.mjs [--check] [--force]` (written by `init --embed-sync`; zero dependencies, Node 18+).
- **Zero-install local dev:** `npm run dev:check`, `npm run dev:claude`, `npm run dev:codex`, `npm run dev:antigravity` (implemented in `tools/dev.mjs`). See [Local Development & Zero-Install Testing](../workflows/local-development.md).

## Environment Variables

| Variable | Purpose |
| :--- | :--- |
| `RULEBOOK_HOME` | Override global rulebook home directory (takes precedence over `XDG_CONFIG_HOME/rulebook` and `~/.config/rulebook`) |
| `XDG_CONFIG_HOME` | Base config directory when `RULEBOOK_HOME` is unset (`$XDG_CONFIG_HOME/rulebook`) |
| `RULEBOOK_PLUGIN_ROOT` | Explicit absolute path to the Rulebook plugin root used by `.mcp.json`'s inline launcher |
| `CLAUDE_CONFIG_DIR` | Override Claude Code global directory (default `~/.claude`) |
| `CODEX_HOME` | Override OpenAI Codex global directory (default `~/.codex`) |
| `GEMINI_CONFIG_DIR` | Override Google Antigravity global directory (default `~/.gemini/config`) |

## Related Documentation

- [Rulebook Overview](../getting-started/overview.md) — Architecture and projection matrix
- [Quickstart](../getting-started/quickstart.md) — Step-by-step installation and usage examples
- [Canonical Schema & Frontmatter](canonical-schema.md) — Complete frontmatter and JSON config schemas
- [Centralized Hubs & Packs](../workflows/hub-and-packs.md) — Hub workflows, pack inheritance, and overrides
- [Projections, Budgets & CI](../workflows/projections-and-ci.md) — Budget limits and static audit hazard codes
- [Global Scope & Brownfield Migration](../workflows/global-and-migration.md) — Global projections and legacy import mapping
- [Local Development & Zero-Install Testing](../workflows/local-development.md) — Live dev harness and pre-commit checks
