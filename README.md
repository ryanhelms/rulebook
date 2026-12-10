# rulebook

A zero-dependency cross-harness rules manager and provider reference MCP server for **Claude Code**, **OpenAI Codex**, and **Google Antigravity**.

Author repository rules once in `.rules/`, keep every harness projection deterministic and drift-free, and ground rule authoring in bundled per-provider official rules and plugin reference documentation.

## Why `.rules/` + Compiled Projections?

| Harness | Root File | Modular Folder | Key Constraints |
| :--- | :--- | :--- | :--- |
| **Claude Code** | `CLAUDE.md` (`@AGENTS.md`) | `.claude/rules/**/*.md` (`paths:` array) | Ignores `trigger`/`globs` (missing `paths:` = always-on); 1,000-pattern brace budget; `CLAUDE.local.md` suppresses bare `AGENTS.md` |
| **OpenAI Codex** | `AGENTS.md` | **None** (`.codex/rules/*.rules` is Starlark execpolicy only) | 32 KiB combined `project_doc_max_bytes` cap; raw verbatim injection (no frontmatter stripping, no `@` includes) |
| **Google Antigravity** | `AGENTS.md` | `.agents/rules/*.md` (flat 1-level) | Mandatory `trigger:` (`always_on` \| `model_decision` \| `glob` \| `manual`); `globs:` comma-string with no braces and `**/` prefix; 24 KB per-file cap; 20k-token aggregate always-on cap |

Because no harness auto-scans `.rules/`, rulebook projects each canonical mode cleanly with **zero double-loading**:

- `mode: always` -> compiled into `AGENTS.md` (loaded natively by Codex & Antigravity, and via 1-line `CLAUDE.md` `@AGENTS.md` shim by Claude Code).
- `mode: glob` -> `.claude/rules/<relPath>` (`paths:` YAML list) + flat `.agents/rules/<slug>.md` (`trigger: glob`, braces expanded, `**/` prefixed) + compact Codex index row in `AGENTS.md`.
- `mode: on-demand` -> flat `.agents/rules/<slug>.md` (`trigger: model_decision`) + `.claude/skills/rule-<slug>/SKILL.md` (`user-invocable: false`) + compact Codex index row in `AGENTS.md`.
- `mode: manual` -> flat `.agents/rules/<slug>.md` (`trigger: manual`) + `.claude/skills/rule-<slug>/SKILL.md` (`disable-model-invocation: true`) + compact Codex index row in `AGENTS.md`.

## Install

### Claude Code

```bash
/plugin install rulebook --marketplace ryanhelms/marketplace
```

Or via the CLI:

```bash
claude plugin marketplace add ryanhelms/marketplace
claude plugin install rulebook@ryanhelms
```

### OpenAI Codex

```bash
codex plugin marketplace add https://github.com/ryanhelms/marketplace
# Then enable rulebook@ryanhelms via /plugins
```

### Google Antigravity

Copy or link `plugins/rulebook` into `~/.gemini/config/plugins/rulebook` (or register it via `.agents/plugins.json`). Native `.antigravity-plugin/plugin.json` and `mcp_config.json` are included at the plugin root.

## Skills

- **`rulebook-init`** — Initialize `.rules/` in a repository (brownfield-aware, optional standalone `.rules/sync.mjs` via `--embed-sync`).
- **`rulebook-manage`** — Create, update, re-scope, or delete canonical rules grounded in provider docs and auto-sync projections.
- **`rulebook-sync`** — Compile projections, run read-only drift checks (`--check`), prune stale files, and inspect budgets.
- **`rulebook-audit`** — Static lint/budget/hazard audit + semantic contradiction/bloat review.
- **`rulebook-migrate`** — Preview and import existing `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/rules/`, `.agents/rules/`, and `.cursor/rules/` into `.rules/` (leaving `.codex/rules/*.rules` untouched).

## MCP Server (`rulebook`)

Zero external dependencies, launched over stdio (`node scripts/rulebook.mjs mcp`):

- **Resources (`16`)**: `rulebook://docs/index` and `rulebook://docs/{claude,codex,antigravity}/<topic>` backed by `references/`.
- **Reference tools**: `docs_list`, `docs_read`, `docs_search`, `docs_matrix`.
- **Rule management tools**: `rules_init`, `rules_list`, `rules_read`, `rules_upsert`, `rules_remove`, `rules_sync`, `rules_audit`, `rules_migrate`.

## CLI Usage

```bash
node scripts/rulebook.mjs init --embed-sync
node scripts/rulebook.mjs sync --check
node scripts/rulebook.mjs audit
node scripts/rulebook.mjs docs matrix glob
```
