---
name: rulebook-init
description: Initialize a canonical cross-harness .rules/ setup in the current repository so rules compile cleanly to Claude Code, OpenAI Codex, and Google Antigravity without double-loading or drift.
---

# Initialize Canonical Repo Rules (`rulebook-init`)

Set up `.rules/` as the single canonical rules directory in the active repository and project clean, spec-compliant native files for Claude Code, OpenAI Codex, and Google Antigravity.

## Procedure

1. **Inspect existing rules first (read-only)**:
   - Call the MCP tool `rules_migrate` with `{"dry_run": true}` (CLI fallback: `node <plugin>/scripts/rulebook.mjs migrate`).
   - Also call `rules_list` to check whether `.rules/config.json` already exists.
   - Note any discovered legacy files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/rules/`, `.agents/rules/`, `.cursor/rules/`) and any preserved files (`CLAUDE.local.md`, `.codex/rules/*.rules`).

2. **Confirm setup choices with the user** (in one concise prompt when existing rules exist or choices are unclear):
   - **Target harnesses**: default `["claude", "codex", "antigravity"]`.
   - **`AGENTS.md` ownership**: `"generated"` (recommended for new/migrated repos) vs `"managed-section"` (keeps existing hand-written prose outside `<!-- rulebook:begin -->` / `<!-- rulebook:end -->`).
   - **Existing rules**: import discovered legacy rules into `.rules/` (recommended) or start with a fresh `.rules/core.md`?
   - **Standalone CI sync script**: embed `.rules/sync.mjs` (`embed_sync: true`) so CI (`node .rules/sync.mjs --check`) or teammates without the plugin can verify/sync rules?

3. **Initialize (and migrate if requested)**:
   - Greenfield (or fresh start): call `rules_init` with the confirmed options (`harnesses`, `agents_md_mode`, `embed_sync`).
   - Brownfield import: call `rules_migrate` with `{"dry_run": false, "harnesses": [...]}` (and `rules_init` with `embed_sync: true` if requested).
   - Never touch `.codex/rules/*.rules` — explain that `.codex/rules/` is Codex's Starlark execpolicy, not Markdown prompt rules.

4. **Verify and summarize**:
   - Call `rules_audit` to verify zero errors, zero drift, and healthy byte/line/token budgets across all harnesses.
   - Remind the user that generated projections (`AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.agents/rules/`) should be **committed to git** so Claude Cloud sessions, Antigravity Remote Agents, and Codex PR review read them automatically.
