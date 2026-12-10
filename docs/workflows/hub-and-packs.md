---
type: Guide
title: Centralized Hubs & Packs
description: Share canonical rules and composable packs across repositories using a git-backed rulebook hub with SHA-256 lockfiles, auto-commit storage, and local overrides.
status: stable
tags: [hub, packs, overrides, lockfile, git]
generated:
  by: rulebook/0.2.0
  at: "2026-12-10T22:35:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Centralized Hubs & Packs

Rulebook works standalone per project without any hub. For multi-repo organizations or shared personal standards, you can connect any project (or global scope) to a git-backed **centralized rulebook hub repository** — such as `ryanhelms/plugin-site-rulebook-hub`.

## Hub Repository Layout

Initializing a hub with `hub_init` (or `node scripts/rulebook.mjs hub init <dir>`) scaffolds `rulebook-hub.json`, `rules/{global,stacks,workflows}/`, `packs/base.json`, and an auto-maintained `README.md` catalog, auto-commits locally (never auto-pushes), and registers the hub in `~/.config/rulebook/config.json`.

A real multi-pack hub such as `ryanhelms/plugin-site-rulebook-hub` looks like:

```text
plugin-site-rulebook-hub/
├── rulebook-hub.json
├── README.md
├── packs/
│   ├── base.json
│   ├── git-workflow.json
│   ├── plugin-core.json
│   ├── plugin-site.json
│   ├── plugin-website.json
│   ├── plugin-site-full.json
│   └── plugin-full.json
└── rules/
    ├── global/
    │   ├── core.md
    │   ├── docs-code-parity.md
    │   ├── documentation-standard.md
    │   └── security-no-secrets.md
    ├── stacks/
    │   ├── helms-console-ui.md
    │   ├── plugin-authoring.md
    │   └── react-vite-plugin-site.md
    └── workflows/
        ├── cloudflare-static-deploy.md
        ├── git-branching.md
        ├── marketplace-vendoring.md
        ├── okf-documentation.md
        ├── pre-commit-docs-sync.md
        ├── release-and-versioning.md
        └── rulebook-sync-ci.md
```

### Composable Pack Inheritance

Each `packs/<name>.json` declares `name`, `description`, `extends` (array of parent pack names), and `rules` (paths relative to `rules/`). `resolvePackRules()` flattens parent packs recursively in declaration order, deduplicates rule paths, and fails fast if circular inheritance is detected.

## Hub Resolution Order

When `hub_browse`, `hub_store`, `hub_subscribe`, or `hub_sync` resolves a hub directory (`resolveHub` in `lib/hub.mjs`), it checks sources in strict priority order:

1. **Explicit `hub_path`** passed to the tool or `--hub-path` CLI flag.
2. **Machine-local project binding** in gitignored `.rules/local.json` (`hubLocalPath`).
3. **Global hub registry** in `~/.config/rulebook/config.json` under `hubs.<name>.path` (honoring `RULEBOOK_HOME` / `XDG_CONFIG_HOME`).
4. **Relative `hub.path`** in `.rules/config.json` (only non-absolute paths).
5. **Remote git cache** cloned/fetched from `hub_remote` / `hub.remote` / registry `remote` into `~/.config/rulebook/cache/<hub>` (supporting branch, tag, or commit SHA `ref`).

## Portable Subscription & SHA-256 Lockfile

- Committed `.rules/config.json` stores only portable hub subscription fields (`enabled`, `name`, optional `remote`, optional relative `path`, optional `ref`, `packs`, `include`, `exclude`) — **never** machine-specific absolute or `~/` paths. When you pass `--hub-path` / `hub_path`, `hub_subscribe` automatically registers that local checkout in `~/.config/rulebook/config.json` and records `hubLocalPath` in gitignored `.rules/local.json`.
- `rules_audit` reports an error (`hub_absolute_path_in_config`) if an absolute, `~/`, or Windows drive path is ever committed into `.rules/config.json`.
- `hub_sync` (and `hub_subscribe` with default `pull: true`) materializes subscribed rules into `.rules/hub/<hub>/...` (or `~/.config/rulebook/rules/hub/<hub>/...` for global scope), records exact SHA-256 digests and hub commit SHA in `hub-lock.json`, and immediately compiles all harness projections.
- Because subscribed rules are materialized and compiled directly into the repository, Claude Cloud, Antigravity Remote Agents, Codex PR review, and Windows checkouts work identically without external symlinks or `@` imports.

## Storing & Promoting Rules (`hub_store`)

You can write new hub rules directly or promote an existing project rule from `.rules/`:

```bash
# Promote a local project rule into the hub, add to a pack, and link locally
node scripts/rulebook.mjs hub store \
  --hub plugin-site-rulebook-hub \
  --from-repo-rule stacks/react-vite-plugin-site.md \
  --pack plugin-site \
  --link-local
```

`hub_store` validates frontmatter and Claude brace budgets, strips project-only `overrides` metadata during promotion, adds the rule to `packs/<pack>.json` (creating the pack file if needed), regenerates hub `README.md`, and **auto-commits locally by default** (`commit: true`, never auto-pushes). Passing `--link-local` (`link_local: true`) deletes the promoted local file, adds the rule to `hub.include`, and pulls it back via `.rules/hub/<hub>/`.

## Safe Local Overrides & Conflict Protection

**Never edit materialized files under `.rules/hub/<hub>/` directly.** If a pulled file's SHA-256 differs from `hub-lock.json`, `hub_sync` refuses to overwrite or delete it unless `--force` (`force: true`) is passed, and `rules_audit` flags `hub_local_modification`.

Instead, customize a hub rule cleanly for one repository by creating a local canonical rule under `.rules/` that either:

1. Declares `overrides: "hub/<hub>/<relPath>"` in frontmatter, or
2. Uses the same `id` / slug as the hub rule.

During compilation (`resolveValidRulesWithOverrides`), the local rule replaces the pulled hub rule cleanly across every harness, while `hub_sync` continues tracking upstream updates without conflict.

## Related Documentation

- [Canonical Schema & Frontmatter](../reference/canonical-schema.md) — Exact `hub` subscription object, `hub-lock.json`, and `overrides` frontmatter specification
- [Projections, Budgets & CI](projections-and-ci.md) — Hub freshness checks inside `rules_audit` and CI drift gates
- [Global Scope & Brownfield Migration](global-and-migration.md) — Subscribing `~/.config/rulebook/` global scope to a centralized hub
- [Quickstart](../getting-started/quickstart.md) — End-to-end subscribe, pull, and audit walkthrough
- [CLI & MCP Reference](../reference/cli-and-mcp.md) — Full parameters for `hub_init`, `hub_register`, `hub_browse`, `hub_store`, `hub_subscribe`, and `hub_sync`
