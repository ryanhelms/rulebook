import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initRepo, upsertRule } from '../lib/compiler.mjs';
import { initGlobal, upsertGlobalRule } from '../lib/global.mjs';
import { initHub, storeHubRule, subscribeToHub } from '../lib/hub.mjs';
import { upsertPolicy } from '../lib/policy.mjs';
import { applyOptimizations, optimizeAll } from '../lib/optimizer.mjs';
import { loadMachineRegistry, recordWorkspace, resolveOptimizationTargets } from '../lib/registry.mjs';
import { evaluateLifecycleNudge, inspectDirtyRuleSurfaces } from '../lib/nudges.mjs';
import { listBackupSnapshots } from '../lib/adopt.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const LIB_DIR = path.join(PLUGIN_ROOT, 'lib');
const CLI = path.join(PLUGIN_ROOT, 'scripts', 'rulebook.mjs');
const HOOK = path.join(PLUGIN_ROOT, 'scripts', 'hook.mjs');

function makeSandbox(prefix = 'rb-opt-') {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const env = {
    ...process.env,
    RULEBOOK_NO_AUTO_BOOTSTRAP: '1',
    RULEBOOK_HOME: path.join(base, 'rulebook-home'),
    HARNESS_SPI_HOME: path.join(base, 'spi-home'),
    CLAUDE_CONFIG_DIR: path.join(base, 'claude'),
    CODEX_HOME: path.join(base, 'codex'),
    GEMINI_CONFIG_DIR: path.join(base, 'gemini-config'),
    CURSOR_CONFIG_DIR: path.join(base, 'cursor'),
    COPILOT_CONFIG_DIR: path.join(base, 'copilot'),
    WINDSURF_CONFIG_DIR: path.join(base, 'windsurf'),
    GIT_AUTHOR_NAME: 'Test User',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test User',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  return { base, env };
}

function initGitRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
}

test('machine registry & intelligent target resolver track hubs/workspaces and support cwd, --repo by name, and recursive --directory', () => {
  const { base, env } = makeSandbox('rb-opt-reg-');
  try {
    const fleetDir = path.join(base, 'fleet');
    const repoA = path.join(fleetDir, 'service-a');
    const repoB = path.join(fleetDir, 'nested', 'service-b');
    const hubDir = path.join(fleetDir, 'org-hub');

    initGitRepo(repoA);
    initGitRepo(repoB);
    initRepo(repoA, { libDir: LIB_DIR });
    initRepo(repoB, { libDir: LIB_DIR });
    initHub(hubDir, { name: 'org-hub', env });
    subscribeToHub({ repoRoot: repoA, scope: 'project', hubName: 'org-hub', packs: ['base'], env });
    recordWorkspace(repoB, { env });

    const reg = loadMachineRegistry(env);
    assert.ok(reg.hubs['org-hub']);
    assert.ok(reg.hubs['org-hub'].subscribers.includes(fs.realpathSync(repoA)));
    assert.equal(Object.keys(reg.workspaces).length, 2);

    // 1. Default cwd inside repoA finds repoA + machine-tracked org-hub without scanning
    const cwdTargets = resolveOptimizationTargets({ cwd: repoA, env });
    assert.equal(cwdTargets.mode, 'default-cwd');
    assert.deepEqual(cwdTargets.projects, [fs.realpathSync(repoA)]);
    assert.ok(cwdTargets.hubs.some((h) => h.name === 'org-hub' && h.existsLocally));

    // 2. --repo by logical name resolves from anywhere on the machine
    const namedTargets = resolveOptimizationTargets({
      cwd: base,
      repos: ['service-b', 'org-hub'],
      env,
    });
    assert.deepEqual(namedTargets.projects, [fs.realpathSync(repoB)]);
    assert.equal(namedTargets.primaryHub, fs.realpathSync(hubDir));

    // 3. Recursive --directory discovers nested projects and hubs
    const dirTargets = resolveOptimizationTargets({
      cwd: base,
      directories: [fleetDir],
      env,
    });
    assert.equal(dirTargets.projects.length, 2);
    assert.ok(dirTargets.hubs.some((h) => h.name === 'org-hub'));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('optimize_rules, optimize_rule_storage, optimize_hubs, optimize_policies, and backup-first optimize_apply fix real ecosystem issues end-to-end', () => {
  const { base, env } = makeSandbox('rb-opt-e2e-');
  try {
    initGlobal({ env });
    const repoA = path.join(base, 'repo-a');
    const repoB = path.join(base, 'repo-b');
    const hubA = path.join(base, 'hub-a');
    const hubB = path.join(base, 'hub-b');
    initGitRepo(repoA);
    initGitRepo(repoB);
    fs.mkdirSync(path.join(repoA, 'src'), { recursive: true });
    fs.writeFileSync(path.join(repoA, 'src', 'index.ts'), 'export const x = 1;\n');

    initRepo(repoA, { embedSync: true, libDir: LIB_DIR });
    initRepo(repoB, { libDir: LIB_DIR });
    recordWorkspace(repoA, { env });
    recordWorkspace(repoB, { env });

    // 1. Cross-scope duplicate rule (global + repoA) + dead glob + BOM formatting + prose CLI prohibition
    const sharedBody = '# Strict Typing\n\nEnable maximum static compiler strictness everywhere.';
    upsertGlobalRule({ name: 'strict-typing', mode: 'always', description: 'Strict typing', body: sharedBody, env });
    upsertRule(repoA, { name: 'strict-typing-copy', mode: 'always', description: 'Duplicate copy', body: sharedBody });
    upsertRule(repoA, {
      name: 'dead-rust',
      mode: 'glob',
      description: 'Rust rules in a TS-only repo',
      paths: ['crates/**/*.rs'],
      body: '# Rust\n\nUse strong newtypes.',
    });
    upsertRule(repoA, {
      name: 'git-hygiene',
      mode: 'always',
      description: 'Commit rules',
      body: '# Git Commits\n\nNever bypass pre-commit checks with `git commit --no-verify`.',
    });
    // Inject UTF-8 BOM & CRLF into a local rule
    const bomPath = path.join(repoA, '.rules', 'git-hygiene.md');
    fs.writeFileSync(bomPath, `\uFEFF${fs.readFileSync(bomPath, 'utf8').replace(/\n/g, '\r\n')}`, 'utf8');

    // 2. Shared local rule across repoA & repoB -> hub promotion candidate
    const sharedMultiRepoBody = '# API Error Envelope\n\nReturn structured RFC 9457 problem JSON.';
    upsertRule(repoA, { name: 'api-errors', mode: 'on-demand', description: 'API RFC 9457 problem JSON envelope rules', body: sharedMultiRepoBody });
    upsertRule(repoB, { name: 'api-errors', mode: 'on-demand', description: 'API RFC 9457 problem JSON envelope rules', body: sharedMultiRepoBody });

    // 3. Hubs: cross-hub overlap without extends + pack-in-include bug in global config
    initHub(hubA, { name: 'hub-a', env });
    initHub(hubB, { name: 'hub-b', env });
    const hubSharedBody = '# Vault Hygiene\n\nNever commit plaintext cloud tokens.';
    storeHubRule(hubA, { name: 'global/vault.md', mode: 'always', description: 'Vault', body: hubSharedBody, pack: 'plugin-full', env });
    storeHubRule(hubB, { name: 'global/vault.md', mode: 'always', description: 'Vault', body: hubSharedBody, pack: 'plugin-full', env });

    const gCfgFile = path.join(env.RULEBOOK_HOME, 'config.json');
    const gCfg = JSON.parse(fs.readFileSync(gCfgFile, 'utf8'));
    gCfg.global.hubs = [
      {
        enabled: true,
        name: 'hub-a',
        packs: [],
        include: ['plugin-full'], // Intentional bug: pack name inside include[]!
        exclude: [],
      },
    ];
    fs.writeFileSync(gCfgFile, `${JSON.stringify(gCfg, null, 2)}\n`, 'utf8');

    // 4. Storage: stale sync.mjs, excess backups, orphaned cache clone, orphaned .rules/hub/ file
    fs.writeFileSync(path.join(repoA, '.rules', 'sync.mjs'), '#!/usr/bin/env node\n// legacy 0.2.0\n');
    const orphanCache = path.join(env.RULEBOOK_HOME, 'cache', 'deleted-hub');
    fs.mkdirSync(orphanCache, { recursive: true });
    fs.writeFileSync(path.join(orphanCache, 'README.md'), 'old cache');

    const gBackups = path.join(env.RULEBOOK_HOME, 'backups');
    for (let i = 0; i < 4; i += 1) {
      const snapDir = path.join(gBackups, `2026-01-0${i + 1}-adopt-000${i}`);
      fs.mkdirSync(snapDir, { recursive: true });
      fs.writeFileSync(
        path.join(snapDir, 'manifest.json'),
        JSON.stringify({ backupId: `snap-${i}`, createdAt: `2026-01-0${i + 1}T00:00:00Z`, files: [] }),
      );
    }

    const orphanHubRule = path.join(repoA, '.rules', 'hub', 'ghost-hub', 'stale.md');
    fs.mkdirSync(path.dirname(orphanHubRule), { recursive: true });
    fs.writeFileSync(orphanHubRule, '---\nmode: always\n---\nGhost');

    // 5. Policies: duplicate rule entries + shadowed narrower rule
    upsertPolicy({
      scope: 'project',
      repoRoot: repoA,
      id: 'ops',
      description: 'Ops policy',
      rules: [
        { kind: 'command', pattern: ['git', 'push'], decision: 'forbidden', justification: 'Block all pushes' },
        { kind: 'command', pattern: ['git', 'push'], decision: 'forbidden', justification: 'Block all pushes' },
        { kind: 'command', pattern: ['git', 'push', '--tags'], decision: 'prompt', justification: 'Shadowed by git push deny' },
      ],
      env,
    });

    // Run holistic `optimizeAll`
    const report = optimizeAll({
      cwd: repoA,
      keepBackups: 2,
      env,
    });

    const codes = new Set(report.actions.map((a) => a.code));
    assert.ok(codes.has('cross_scope_duplicate_rule'), 'should detect cross-scope duplicate rule');
    assert.ok(codes.has('local_dead_glob'), 'should detect dead glob matching 0 files');
    assert.ok(codes.has('unnormalized_rule_formatting'), 'should detect BOM/CRLF');
    assert.ok(codes.has('hub_pack_in_include'), 'should detect pack name placed in include[]');
    assert.ok(codes.has('cross_hub_duplicate_rules'), 'should detect cross-hub duplication without extends');
    assert.ok(codes.has('multi_repo_hub_promotion_candidate'), 'should detect multi-repo shared local rule via registry');
    assert.ok(codes.has('stale_embedded_sync_script'), 'should detect outdated .rules/sync.mjs');
    assert.ok(codes.has('orphaned_hub_cache'), 'should detect orphaned remote hub cache');
    assert.ok(codes.has('backup_retention_bloat'), 'should detect excess backup snapshots');
    assert.ok(codes.has('orphaned_materialized_hub_files'), 'should detect untracked .rules/hub/ file');
    assert.ok(codes.has('duplicate_policy_rule'), 'should detect duplicate policy entries');
    assert.ok(codes.has('shadowed_policy_rule'), 'should detect shadowed narrower policy rule');
    assert.ok(
      report.semanticPackets.some((p) => p.kind === 'graduate_prose_to_policy'),
      'should detect `git commit --no-verify` prose prohibition for policy graduation',
    );

    // Apply all low-risk Quick Wins (`safeOnly: true`) and verify backup creation + fixes!
    const applyRes = applyOptimizations({
      cwd: repoA,
      safeOnly: true,
      keepBackups: 2,
      env,
    });
    assert.equal(applyRes.ok, true);
    assert.ok(applyRes.appliedCount >= 7);
    assert.ok(applyRes.backups.length >= 1, 'must snapshot touched files before mutating');
    assert.ok(applyRes.delta.afterScore > applyRes.delta.beforeScore);

    // Verify mutations landed cleanly
    assert.equal(fs.existsSync(path.join(repoA, '.rules', 'strict-typing-copy.md')), false);
    assert.equal(fs.existsSync(orphanCache), false);
    assert.equal(fs.existsSync(orphanHubRule), false);
    assert.match(fs.readFileSync(path.join(repoA, '.rules', 'sync.mjs'), 'utf8'), /rulebook-sync-version:/);

    const fixedGlobalCfg = JSON.parse(fs.readFileSync(gCfgFile, 'utf8'));
    assert.deepEqual(fixedGlobalCfg.global.hubs[0].packs, ['plugin-full']);
    assert.deepEqual(fixedGlobalCfg.global.hubs[0].include, []);

    const projBackups = listBackupSnapshots({ scope: 'project', repoRoot: repoA, env });
    assert.ok(projBackups.some((b) => b.reason === 'optimize'));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('intelligent lifecycle nudges detect dirty/staged git rule surfaces, suppress unchanged repeats, and fire on edit & git hooks', () => {
  const { base, env } = makeSandbox('rb-opt-nudge-');
  try {
    initGlobal({ env });
    const repo = path.join(base, 'repo');
    initGitRepo(repo);
    initRepo(repo, { libDir: LIB_DIR });
    execFileSync('git', ['add', '.'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'chore: init'], { cwd: repo, env });

    // Clean repo -> no dirty surfaces
    assert.equal(inspectDirtyRuleSurfaces(repo, env).hasDirtyRules, false);

    // Introduce a duplicate rule & stage it
    const body = '# Global Invariant\n\nAlways verify tests before completion.';
    upsertGlobalRule({ name: 'inv', mode: 'always', description: 'Global invariant', body, env });
    upsertRule(repo, { name: 'inv-dup', mode: 'always', description: 'Duplicate invariant', body });
    execFileSync('git', ['add', '.rules/inv-dup.md'], { cwd: repo });

    const dirty = inspectDirtyRuleSurfaces(repo, env);
    assert.equal(dirty.hasDirtyRules, true);
    assert.ok(dirty.staged.includes('.rules/inv-dup.md'));

    // First session-start nudge emits
    const first = evaluateLifecycleNudge({ point: 'session-start', repoRoot: repo, env });
    assert.equal(first.shouldNudge, true);
    assert.match(first.text, /staged/);
    assert.match(first.text, /Duplicate rule/);

    // Immediate repeat with identical fingerprint is suppressed (zero spam!)
    const second = evaluateLifecycleNudge({ point: 'session-start', repoRoot: repo, env });
    assert.equal(second.shouldNudge, false);

    // Live hook execution on PostToolUse git command emits advisory JSON for Claude
    // Modify another rule so fingerprint changes!
    upsertRule(repo, {
      name: 'dead-path',
      mode: 'glob',
      description: 'Unmatched path',
      paths: ['nonexistent/**/*.zig'],
      body: '# Zig\n\nNo zig files here.',
    });
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'src', 'app.mjs'), 'export default 1;\n');

    const hookRes = spawnSync(
      process.execPath,
      [HOOK, 'post-tool', '--harness', 'claude'],
      {
        cwd: repo,
        env,
        input: JSON.stringify({
          cwd: repo,
          tool_name: 'Bash',
          tool_input: { command: 'git status -sb' },
        }),
        encoding: 'utf8',
      },
    );
    assert.equal(hookRes.status, 0);
    const hookJson = JSON.parse(hookRes.stdout.trim());
    assert.equal(hookJson.hookSpecificOutput.hookEventName, 'PostToolUse');
    assert.match(hookJson.hookSpecificOutput.additionalContext, /rulebook optimize/);

    // CLI `optimize --staged` works cleanly
    const cliStaged = spawnSync(process.execPath, [CLI, 'optimize', '--staged', '--json'], {
      cwd: repo,
      env,
      encoding: 'utf8',
    });
    assert.equal(cliStaged.status, 0);
    const stagedOut = JSON.parse(cliStaged.stdout);
    assert.equal(stagedOut.shouldNudge, true);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
