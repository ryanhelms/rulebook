---
type: Architecture
title: Projections, Budgets & CI
description: How Rulebook honors Claude Code, Codex, and Antigravity size caps, brace limits, managed-section AGENTS.md preservation, and CI drift gates.
status: stable
tags: [architecture, projections, budgets, ci]
generated:
  by: plugin-forge/0.4.0
  at: "2026-12-10T21:15:00Z"
stale_after: "2027-06-10T00:00:00Z"
---

# Projections, Budgets & CI

Each harness enforces strict limits that Rulebook checks during `sync` and `audit`:

- **Claude Code:** Missing `paths:` makes a rule always-on; 1,000-pattern glob brace budget; `CLAUDE.md` uses `@AGENTS.md` to avoid duplicating always-on content.
- **OpenAI Codex:** 32 KiB combined `project_doc_max_bytes` cap with raw verbatim injection.
- **Google Antigravity:** Mandatory `trigger:` frontmatter (`always_on | model_decision | glob | manual`), comma-separated `globs:` without braces and with `**/` prefix, 24 KB per-file cap, and 20k-token aggregate always-on cap.

## Preserving Hand-Authored `AGENTS.md`

For repositories that already maintain bespoke instructions in `AGENTS.md`, set `"agentsMdMode": "managed-section"` in `.rules/config.json`. Rulebook injects only its delimited managed block while preserving surrounding hand-authored text verbatim.

## Zero-Drift CI Check

```bash
node .rules/sync.mjs --check
```

Exits non-zero if any projected file under `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.claude/skills/`, or `.agents/rules/` has drifted from `.rules/`.

See [Rulebook Overview](../getting-started/overview.md) and [Centralized Hubs & Packs](hub-and-packs.md).
