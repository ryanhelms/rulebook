---
name: rulebook-sync
description: Compile canonical .rules/ files into Claude Code, Codex, and Antigravity projections, check for drift without writing (--check), prune stale generated files, and report harness budgets.
---

# Sync Canonical Rules (`rulebook-sync`)

Project `.rules/**/*.md` deterministically into `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.claude/skills/`, and `.agents/rules/`, or verify zero drift.

## Procedure

1. **Choose write vs read-only check**:
   - For CI or drift verification: call `rules_sync` with `{"check": true}` (CLI fallback: `node <plugin>/scripts/rulebook.mjs check`).
   - To compile and prune stale projections: call `rules_sync` with `{"check": false}` (CLI fallback: `node <plugin>/scripts/rulebook.mjs sync`).

2. **Handle conflicts safely**:
   - If `rules_sync` reports `conflicts` (hand-authored files in `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, or `.agents/rules/` lacking the rulebook sentinel), **never pass `force: true` blindly**.
   - Show the conflicting paths to the user and recommend running `rulebook-migrate` (or switching `agentsMdMode` to `"managed-section"`) so no hand-written instructions are lost.

3. **Report summary & budgets**:
   - Call `rules_audit` to include the current budget summary (`AGENTS.md` bytes vs 24 KB Antigravity cap, combined `AGENTS.md` bytes vs 32 KiB Codex cap, line count vs Claude 200-line target).
   - Summarize `created`, `updated`, `pruned`, and `unchanged` projection files concisely.
