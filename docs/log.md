# Documentation Log

## 2026-12-10

- Migrated repository rulebook hub subscription from `plugin-rulebook-hub` to `ryanhelms/plugin-site-rulebook-hub` (`packs: ["plugin-full"]`) and installed tracked `.githooks/pre-commit` docs-sync, OKF 0.2, version parity, and rulebook drift checks.
- Completed deep code-to-docs audit across `lib/`, `scripts/rulebook.mjs`, `tools/dev.mjs`, `skills/`, `references/`, and `site/plugin.site.json`, fixing CLI syntax (`--hub`), `hub` config field names (`include`/`exclude`), `docs_read` parameters (`uri`/`provider`/`topic`), and updating all hub examples to `plugin-site-rulebook-hub`.
- Added three new OKF 0.2 concepts — [Canonical Schema & Frontmatter](reference/canonical-schema.md), [Global Scope & Brownfield Migration](workflows/global-and-migration.md), and [Local Development & Zero-Install Testing](workflows/local-development.md) — with bidirectional relative cross-links across all 8 concepts.
- Initialized canonical OKF 0.2 documentation bundle under `docs/`, mounted runtime `references/` (`markdown-tree`) and `skills/` (`plugin-components`) read-only into `rulebook.helms.ai/docs`, and upgraded `site/` to `@ryanhelms/ui@0.16.0` and `@ryanhelms/docs@0.2.1`.
