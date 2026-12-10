---
name: rulebook-manage
description: Create, update, re-scope, or delete canonical repository rules in .rules/, grounded in bundled Claude Code, Codex, and Antigravity reference docs, and automatically sync all harness projections.
---

# Manage Canonical Rules (`rulebook-manage`)

Author, edit, re-scope, or delete rules in `.rules/` and keep every harness projection synchronized.

## Procedure

1. **Choose the right mechanism before writing a rule**:
   - **Always-on invariant** (`mode: always`): repo-wide build/test commands, architectural boundaries, non-negotiable conventions needed on every turn. Keep combined `AGENTS.md` under 200 lines and under 24,000 bytes.
   - **File / package constraint** (`mode: glob`): rules tied to specific file types, layers, or monorepo packages (`paths: ["src/api/**/*.{ts,tsx}"]`).
   - **Topic-triggered domain guide** (`mode: on-demand`): domain rules matched by `description` when no clean glob fits (e.g., database migrations, auth architecture).
   - **Explicit checklist / rubric** (`mode: manual`): checklists invoked on explicit request (release checks, security reviews).
   - **Not a rule**:
     - Multi-step interactive workflows -> put in a **Skill**, not a rule.
     - Hard security / shell blocks -> put in deterministic **Hooks**, permissions, or Codex **`.codex/rules/*.rules`** execpolicy (call `docs_read(provider: "codex", topic: "execpolicy-rules")` or `docs_matrix(topic: "execpolicy")`).

2. **Consult bundled provider reference docs**:
   - Call `docs_matrix` for the chosen `mode` (or `monorepo` / `budgets` / `symlinks` when relevant) so the rule obeys Claude Code, Codex, and Antigravity limits.
   - Use `docs_search` or `docs_read` whenever checking a subtle provider rule (brace-expansion budget, Antigravity `**/` glob normalization, 24 KB / 32 KiB caps).

3. **Inspect existing rules to avoid overlap or contradictions**:
   - Call `rules_list` (and `rules_read` on related rules) before adding or editing.
   - Ensure the repo is initialized (if `.rules/config.json` is missing, guide the user through `rulebook-init` first).

4. **Write via MCP & auto-sync**:
   - To add or update: call `rules_upsert` with `name`, `mode`, crisp `description`, `paths` (if `glob`), optional `harnesses` / `priority`, and concise, verifiable Markdown `body`. (CLI fallback: `node <plugin>/scripts/rulebook.mjs upsert ...`.)
   - To delete: call `rules_remove` with `name` (automatically prunes stale generated projections).

5. **Review diagnostics**:
   - Inspect `auditFindings` and `budgets` returned by `rules_upsert`. Fix any warnings (oversized files, brace budget, missing descriptions) immediately.
   - Report the canonical `.rules/` path changed, every projected harness file updated/pruned, and current `AGENTS.md` byte/line usage.
