---
name: rulebook-optimize
description: Interactive optimization wizard across canonical rules, storage, centralized hubs, and executable policies — automatically discovers machine hubs and workspaces, eliminates cross-scope/cross-hub duplication, fixes broken hub subscriptions and dead globs, prunes stale backups/caches, graduates prose guardrails to policies, and tightens bloated rules.
---

# Optimize Rulebook Ecosystem (`rulebook-optimize`)

Guide the user through an interactive, safe, backup-first optimization of their Rulebook installation, centralized hubs, canonical rules, storage, and executable security policies.

## Target Selection (Intelligent Defaults)

- **Default (no paths specified):** Call `optimize()` with no arguments. Rulebook automatically inspects the current workspace/hub, global `~/.config/rulebook/`, and every hub and subscriber tracked in the non-project machine registry (`~/.config/rulebook/registry.json`).
- **Named or Multi-Repo (`--repo`):** Pass `repos: ["repo-a", "~/GitHub/org/repo-b"]` (accepts filesystem paths or logical workspace/hub names from `registry.json`).
- **Recursive Directory Fleet (`--directory`):** Pass `directories: ["~/GitHub/my-org"]` to recursively discover all projects and centralized hubs under one or more directories and unlock cross-repo rule-to-hub promotion recommendations.
- **Focused Domain Checks:** Use `optimize_rules`, `optimize_rule_storage`, `optimize_hubs`, or `optimize_policies` when the user asks to optimize a single area.

## Wizard Workflow

### Step 1: Run Holistic Analysis & Present the Scorecard

1. Call `optimize` (with `repos` / `directories` / `scope` if requested).
2. Present a concise **Rulebook Health Scorecard**:
   - **Overall Score & Grade** (`scorecard.overallScore` / `scorecard.grade`) + per-domain scores (`rules`, `storage`, `hubs`, `policies`).
   - **Reclaimable Footprint:** `summary.totalEstimatedTokensSaved` always-on tokens, `summary.totalEstimatedBytesSaved` bytes, and `summary.semanticTokensAtStake` semantic review tokens.
   - **3 Action Tiers:**
     - **Tier 1 — Quick Wins (`wizard.quickWins`):** Low-risk, mechanical auto-fixes (e.g., pack name mistakenly placed in `include[]`, cross-scope/intra-scope exact duplicates, outdated embedded `.rules/sync.mjs`, `.rules/.gitignore` repair, orphaned hub caches, old backup retention pruning, projection drift).
     - **Tier 2 — Structural & Hub Choices (`wizard.structuralChoices`):** Cross-hub rule duplication needing `hub_extend` inheritance, multi-repo local rules ready for `hub_store` promotion, dead/over-broad globs, or newly detected harnesses from `harness-discovery@1`.
     - **Tier 3 — Semantic Rule & Policy Polish (`wizard.semanticPolish`):** Pre-filtered `semanticPackets` for near-duplicate rule consolidation, cross-scope duplicated `# Heading` sections, oversized `always` rules (>90 lines / >5 KB) to split into `mode: glob` / `mode: on-demand` or Skills, and imperative CLI prohibitions in Markdown to graduate into `policies/*.json`.

### Step 2: Confirm User Preferences Before Mutating

Ask the user how they want to proceed:
1. **Apply all Tier 1 Quick Wins** in one backed-up batch (`optimize_apply(safe_only: true)`).
2. **Select specific Tier 1 / Tier 2 actions** by category or ID (`optimize_apply(action_ids: [...])`).
3. **Walk through Tier 3 Semantic Polish** (drafting diffs for user approval).

Never delete or rewrite non-trivial user prose without confirmation. Every `optimize_apply` run automatically snapshots touched files via `createBackupSnapshot` (restorable anytime with `rules_restore`).

### Step 3: Execute Approved Structural & Semantic Improvements

For each approved Tier 2 / Tier 3 item, read only the `candidateFiles` listed in its `semanticPacket` (consult `docs_matrix` when changing `mode` or globs):
- **Cross-scope or near-duplicate rules:** Merge or remove the redundant copy via `rules_upsert` / `rules_remove` (or `hub_store` when updating a hub rule).
- **Cross-hub duplication:** Configure inheritance via `hub_extend(action: "add", hub_name, parent_name)` and remove duplicated child-hub rules.
- **Multi-repo shared local rules:** Promote to a hub via `hub_store(from_repo_rule, link_local: true, pack)`.
- **Prose CLI prohibitions:** Enforce deterministically via `policy_manage(action: "upsert", ...)` and keep the Markdown rule concise.
- **Oversized `always` rules:** Split path-specific sections into `mode: glob` rules (`paths: [...]`), domain reference material into `mode: on-demand`, and multi-step procedures into a Skill.

### Step 4: Verify & Report Before/After Savings

1. Re-run `rules_audit` and `optimize` across the target scope.
2. Report the before → after health score, backup snapshot ID(s), and exact tokens, bytes, and files saved.
