---
type: Overview
title: Rulebook Overview
description: Zero-dependency cross-harness rules manager and provider reference MCP server for Claude Code, OpenAI Codex, and Google Antigravity.
status: stable
tags: [overview, rulebook, claude, codex, antigravity]
generated:
  by: plugin-forge/0.4.0
  at: "2026-12-10T21:15:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Rulebook Overview

**Rulebook** lets you author repository and global agent rules once in canonical Markdown (`.rules/` for project scope or `~/.config/rulebook/rules/` for global scope) and compile deterministic, drift-free projections for **Claude Code**, **OpenAI Codex**, and **Google Antigravity** with zero double-loading.

## Harness Projection Matrix

| Canonical Mode | Claude Code | OpenAI Codex | Google Antigravity |
| :--- | :--- | :--- | :--- |
| `mode: always` | `CLAUDE.md` (`@AGENTS.md` shim) | `AGENTS.md` | `AGENTS.md` |
| `mode: glob` | `.claude/rules/<relPath>` (`paths:` YAML list) | Compact index row in `AGENTS.md` | Flat `.agents/rules/<slug>.md` (`trigger: glob`, braces expanded, `**/` prefixed) |
| `mode: on-demand` | `.claude/skills/rule-<slug>/SKILL.md` (`user-invocable: false`) | Compact index row in `AGENTS.md` | Flat `.agents/rules/<slug>.md` (`trigger: model_decision`) |
| `mode: manual` | `.claude/skills/rule-<slug>/SKILL.md` (`disable-model-invocation: true`) | Compact index row in `AGENTS.md` | Flat `.agents/rules/<slug>.md` (`trigger: manual`) |

## Bundled Provider References

Rulebook ships curated provider documentation under `references/` (mounted read-only in the **Plugin References** bundle in this portal) and exposes them through `docs_list`, `docs_read`, `docs_search`, and `docs_matrix` MCP tools.

## Next Steps

- Follow [Quickstart](quickstart.md) to initialize `.rules/`.
- Learn about [Centralized Hubs & Packs](../workflows/hub-and-packs.md) and [Projections & CI Enforcement](../workflows/projections-and-ci.md).
