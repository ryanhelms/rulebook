---
name: rulebook-audit
description: Audit repository rules across Claude Code, OpenAI Codex, and Google Antigravity for frontmatter errors, glob/brace hazards, budget caps, projection drift, contradictions, and bloat.
---

# Audit Cross-Harness Rules (`rulebook-audit`)

Run both a deterministic static validation pass and a semantic quality review grounded in bundled provider reference documentation.

## Pass 1: Deterministic Static Audit

1. Call `rules_audit` (CLI fallback: `node <plugin>/scripts/rulebook.mjs audit`).
2. For any finding with a `docUri` that needs deeper explanation or remediation context, call `docs_read(uri: finding.docUri)`.
3. Report all errors and warnings grouped by severity, along with the budget table:
   - `AGENTS.md` bytes vs Antigravity's **24,000 B** per-file cap
   - Combined `AGENTS.md` bytes vs Codex's **32,768 B** `project_doc_max_bytes` cap
   - `AGENTS.md` line count vs Claude Code's **200-line** adherence target
   - Estimated always-on tokens vs Antigravity's **20,000-token** aggregate rules budget

## Pass 2: Semantic Quality Audit

1. Call `rules_list` and read every canonical rule via `rules_read` (also consult `docs_matrix(topic: "budgets")`).
2. Check for:
   - **Contradictions**: conflicting conventions across `always` and `glob` rules (neither Claude, Codex, nor Antigravity has deterministic conflict resolution for contradictory text).
   - **Oversized `always` rules**: area-specific rules that should be demoted from `mode: always` to `mode: glob` or `mode: on-demand`.
   - **Misplaced procedures or security controls**: step-by-step runbooks that belong in a Skill, or hard shell blocks that belong in Hooks / `.codex/rules/*.rules`.
   - **Repo-derivable filler**: directory trees, dependency lists, or generic platitudes that waste always-on context.
   - **Dead references**: file paths, scripts, or commands mentioned in rules that no longer exist in the repository.

## Remediation

Present concrete, prioritized fixes (smallest high-impact changes first). With user approval, apply edits via `rules_upsert` / `rules_remove` and re-run `rules_audit` to confirm a clean pass.
