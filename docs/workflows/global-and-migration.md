---
type: Guide
title: Global Scope & Brownfield Migration
description: Manage user-level cross-harness rules under ~/.config/rulebook/ and safely import legacy AGENTS.md, CLAUDE.md, GEMINI.md, .claude/rules/, .agents/rules/, and .cursor/rules/ files.
status: stable
tags: [global, migration, brownfield, cursor, execpolicy]
generated:
  by: rulebook/0.2.0
  at: "2026-12-10T22:35:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Global Scope & Brownfield Migration

Rulebook supports both **user-level global rules** applied across every repository on your machine and **brownfield migration** from legacy per-harness rule files into canonical `.rules/`.

## Global Scope (`~/.config/rulebook/`)

Global canonical rules live in `~/.config/rulebook/rules/` (relocatable via `RULEBOOK_HOME`, or `$XDG_CONFIG_HOME/rulebook`) and store state in `~/.config/rulebook/config.json`, `.manifest.json`, and `hub-lock.json`.

### Global Projection Targets

Rulebook respects each harness's environment override (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CONFIG_DIR`) and isolates generated modular rules from your unmanaged personal files:

| Harness | Global Root File (`always`) | Global Modular Rules (`glob`, `on-demand`, `manual`) |
| :--- | :--- | :--- |
| **Claude Code** | `~/.claude/CLAUDE.md` | `~/.claude/rules/rulebook/<relPath>` (`glob`); `~/.claude/skills/rule-<slug>/SKILL.md` (`on-demand` / `manual`) |
| **OpenAI Codex** | `~/.codex/AGENTS.md` (with `## Modular Rules Index`) | Indexed rows pointing to `~/.config/rulebook/rules/<relPath>` (never writes `.md` to `~/.codex/rules/`) |
| **Google Antigravity** | `~/.gemini/config/AGENTS.md` | Flat `~/.gemini/config/rules/rulebook--<slug>.md` (`trigger: glob \| model_decision \| manual`) |

### Global Safety Defaults

- **Default `rootFileMode: "managed-section"`:** Global root files are updated only inside `<!-- rulebook:begin -->` … `<!-- rulebook:end -->` so existing personal notes in `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, or `~/.gemini/config/AGENTS.md` are never clobbered.
- **Root files are never pruned:** Even if all global rules are removed, `syncGlobal` never deletes global root instruction files.
- **Keep global `always` rules concise:** Antigravity shares its 20,000-token aggregate always-on budget between global and project rules.

### Global CLI & MCP Commands

Every rule and hub sync command accepts `--global` (CLI) or `scope: "global"` (MCP):

```bash
node scripts/rulebook.mjs init --global
node scripts/rulebook.mjs upsert personal-style --global --mode always --body "# Personal Defaults\n\nPrefer concise diffs."
node scripts/rulebook.mjs hub subscribe --global --hub personal --packs base
node scripts/rulebook.mjs sync --global --check
node scripts/rulebook.mjs audit --global
```

`auditGlobal` validates global budgets, drift, unmanaged `~/.gemini/config/rules/*.md` missing valid `trigger:`, and stray `.md` files placed inside `~/.codex/rules/`.

## Brownfield Migration (`rules_migrate`)

When adopting Rulebook in an existing repository, always **preview first** (`dry_run: true`, default in both CLI and MCP) before writing:

```bash
# Dry-run preview (read-only)
node scripts/rulebook.mjs migrate --repo .

# Execute migration, compile projections, and optionally remove legacy files
node scripts/rulebook.mjs migrate --repo . --apply
node scripts/rulebook.mjs migrate --repo . --apply --remove-legacy
```

### Source Mapping Rules

`scanLegacyRules` in `lib/migrator.mjs` discovers and converts legacy rule files without clobbering existing `.rules/*.md` targets:

| Legacy Source | Mapped Canonical Mode | Target & Notes |
| :--- | :--- | :--- |
| `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `GEMINI.md` | `always` | First root file becomes `.rules/core.md` (`priority: 10`), additional root files map to `claude-core.md` / `gemini-core.md` (`priority: 20/25/30`); skips symlinks, `@AGENTS.md` shims, and already-managed files |
| `.claude/rules/**/*.md` | `glob` (if `paths:` present) else `always` | Preserves relative subpath under `.rules/`; removes superseded unmanaged source file on apply |
| `.agents/rules/**/*.md` | `glob` (`trigger: glob`), `on-demand` (`model_decision`), `manual` (`manual`), else `always` | Converts comma-separated `globs:` (stripping redundant leading `**/` on multi-segment paths); removes superseded source file on apply |
| `.cursor/rules/**/*.mdc` | `always` (`alwaysApply: true`), `glob` (if `globs:` present), `on-demand` (if `description:` present), else `manual` | Converted to `.rules/<slug>.md`; original `.mdc` removed only if `--remove-legacy` / `remove_legacy: true` is passed |

### Files Explicitly Preserved Untouched

`rules_migrate` **never** converts or deletes:

- `CLAUDE.local.md` — Personal gitignored Claude Code instructions.
- `.codex/rules/*.rules` — Codex Starlark execution policy files (`prefix_rule`, `network_rule`, `host_executable`), which are deterministic security policy rather than Markdown prompt rules.

## Related Documentation

- [Quickstart](../getting-started/quickstart.md) — Installing Rulebook and running your first init or migrate
- [Rulebook Overview](../getting-started/overview.md) — Project-scope projection matrix and architecture
- [Canonical Schema & Frontmatter](../reference/canonical-schema.md) — Global config JSON structure and frontmatter fields
- [Centralized Hubs & Packs](hub-and-packs.md) — Connecting global or project scope to a shared hub
- [Projections, Budgets & CI](projections-and-ci.md) — `managed-section` blocks, budgets, and static audit checks
- [CLI & MCP Reference](../reference/cli-and-mcp.md) — `rules_init`, `rules_migrate`, `rules_audit`, and environment variables
