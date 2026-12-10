---
type: Specification
title: Canonical Schema & Frontmatter
description: Authoritative specification for .rules/*.md YAML frontmatter, .rules/config.json v2, global ~/.config/rulebook/config.json, slug flattening, and cross-harness glob normalization.
status: stable
tags: [schema, frontmatter, config, globs, specification]
generated:
  by: rulebook/0.2.0
  at: "2026-12-10T22:35:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Canonical Schema & Frontmatter

Every canonical rule is a UTF-8 Markdown file (without BOM) stored under `.rules/**/*.md` (project scope) or `~/.config/rulebook/rules/**/*.md` (global scope). Root `README.md` and dotfiles/dot-directories inside `.rules/` are ignored during rule discovery.

## Canonical Rule Frontmatter (`lib/frontmatter.mjs`)

Rulebook enforces a strict allowlist of 7 YAML frontmatter keys (`ALLOWED_RULE_KEYS`). Unknown keys fail validation and block `sync`.

| Key | Type | Required | Constraints & Behavior |
| :--- | :--- | :--- | :--- |
| `mode` | `string` | **Yes** | One of `"always"`, `"glob"`, `"on-demand"`, `"manual"` |
| `description` | `string` | Required for `on-demand` & `manual`; recommended for `glob` | Used in Antigravity `description:`, Claude skill `description:`, and Codex `## Modular Rules Index` |
| `paths` | `string[]` | **Required for `mode: glob`** | Non-empty list of repo-relative glob patterns (ignored with a warning on other modes) |
| `id` | `string` | Optional | Matches `/^[a-z0-9][a-z0-9._-]*$/`; overrides the path-derived flat slug |
| `harnesses` | `string[]` | Optional | Non-empty subset of `["claude", "codex", "antigravity"]`; defaults to all enabled harnesses in config |
| `priority` | `integer` | Optional | Sort order for `mode: always` rules in `AGENTS.md` (default `50`, ascending; tie-broken alphabetically by `relPath`) |
| `overrides` | `string` | Optional | Relative path to a pulled hub rule (e.g. `"hub/plugin-site-rulebook-hub/global/core.md"`) that this local rule replaces |

### Example Canonical Rule

```markdown
---
id: frontend-react
description: "React component authoring and accessibility standards"
mode: glob
paths:
  - "src/web/**/*.{ts,tsx}"
harnesses:
  - claude
  - codex
  - antigravity
---

# React Components

Use semantic landmarks and design-system tokens instead of hardcoded colors.
```

### Slug Flattening (`slugFromRelPath`)

Because Antigravity scans `.agents/rules/` only 1 level deep (and Claude skills require flat directory names), nested canonical paths are flattened deterministically with `--` separators when `id` is omitted:

- `.rules/frontend/react.md` -> slug `frontend--react` -> `.agents/rules/frontend--react.md` and `.claude/skills/rule-frontend--react/SKILL.md`
- `.rules/hub/plugin-site-rulebook-hub/stacks/plugin-authoring.md` -> slug `hub--plugin-site-rulebook-hub--stacks--plugin-authoring`

Duplicate slugs within local rules (or within non-overridden hub rules) are rejected during planning.

## Glob Validation & Antigravity Normalization (`lib/globs.mjs`)

Write standard repo-relative globs in `paths:` (e.g. `src/api/**/*.{ts,tsx}`):

- **Syntax validation:** Unclosed `[` brackets and unmatched `{` / `}` braces produce errors (escape literal `[` as `\[`); leading `./` and Windows backslashes produce warnings.
- **Claude Code brace budget:** All `{a,b}` brace groups across a rule's `paths:` share a hard limit of **`1,000` expanded patterns** and **`4 MiB`** (`4,194,304` bytes). Exceeding this limit fails `upsert` / `sync` / `audit` because Claude leaves over-budget braces literal.
- **Antigravity translation (`toAntigravityGlobs`):** Automatically expands `{a,b}` brace groups into separate comma-separated entries, strips leading `./`, prefixes workspace-relative paths containing `/` with `**/` (Antigravity matches against absolute paths and bare filenames), warns when normalizing root-anchored `/...` Claude globs, and deduplicates preserving order into a single double-quoted `globs: "..."` string.

## Project Configuration (`.rules/config.json` v2)

```json
{
  "version": 2,
  "initialized": true,
  "scope": "project",
  "harnesses": ["claude", "codex", "antigravity"],
  "agentsMdMode": "generated",
  "claudeOnDemand": "skill",
  "claudeManual": "skill",
  "codexIndex": true,
  "budgets": {
    "agentsMdMaxBytes": 24000,
    "codexCombinedMaxBytes": 32768,
    "claudeRecommendedLines": 200,
    "antigravityRuleMaxBytes": 24000,
    "antigravityAlwaysMaxTokens": 20000
  },
  "hub": {
    "enabled": true,
    "name": "plugin-site-rulebook-hub",
    "remote": "https://github.com/ryanhelms/plugin-site-rulebook-hub.git",
    "packs": ["plugin-full"],
    "include": [],
    "exclude": []
  }
}
```

### Supporting Files Under `.rules/`

| File | Committed? | Purpose |
| :--- | :--- | :--- |
| `.rules/config.json` | Yes | Portable project v2 config (validates `version` `1` or `2`; optional `hub` subscription object with `enabled`, `name`, `remote`, relative `path`, `ref`, `packs`, `include`, `exclude`) |
| `.rules/.manifest.json` | Yes | Deterministic list of rulebook-owned projection paths used for safe orphan pruning |
| `.rules/hub-lock.json` | Yes (when using a hub) | Locked `hub` name, `remote`, `ref`, `commit`, `pulledAt`, and per-file `source` + `sha256` map |
| `.rules/sync.mjs` | Optional (`--embed-sync`) | Self-contained zero-dependency Node 18+ sync/check script bundled from `frontmatter.mjs`, `globs.mjs`, `config.mjs`, and `compiler.mjs` |
| `.rules/.gitignore` | Yes | Ensures `local.json` is never committed |
| `.rules/local.json` | **No (gitignored)** | Machine-local overrides such as `hubLocalPath` |

## Global Configuration (`~/.config/rulebook/config.json` v2)

```json
{
  "version": 2,
  "initialized": true,
  "defaultHarnesses": ["claude", "codex", "antigravity"],
  "global": {
    "installed": true,
    "harnesses": ["claude", "codex", "antigravity"],
    "rootFileMode": "managed-section",
    "claudeOnDemand": "skill",
    "claudeManual": "skill",
    "codexIndex": true,
    "budgets": {
      "agentsMdMaxBytes": 24000,
      "codexCombinedMaxBytes": 32768,
      "claudeRecommendedLines": 200,
      "antigravityRuleMaxBytes": 24000,
      "antigravityAlwaysMaxTokens": 20000
    }
  },
  "hubs": {
    "plugin-site-rulebook-hub": {
      "path": "/Users/you/GitHub/ryanhelms/plugin-site-rulebook-hub",
      "remote": "https://github.com/ryanhelms/plugin-site-rulebook-hub.git",
      "defaultBranch": "main"
    }
  },
  "defaultHub": "plugin-site-rulebook-hub"
}
```

## Related Documentation

- [Rulebook Overview](../getting-started/overview.md) — How canonical modes project into each harness
- [Quickstart](../getting-started/quickstart.md) — Authoring and syncing your first rule
- [Centralized Hubs & Packs](../workflows/hub-and-packs.md) — Hub layout, pack inheritance, lockfiles, and `overrides`
- [Projections, Budgets & CI](../workflows/projections-and-ci.md) — Budget thresholds and audit finding codes
- [Global Scope & Brownfield Migration](../workflows/global-and-migration.md) — Global paths and legacy frontmatter migration
- [Local Development & Zero-Install Testing](../workflows/local-development.md) — Testing schema changes locally
- [CLI & MCP Reference](cli-and-mcp.md) — Every CLI flag and MCP tool schema
