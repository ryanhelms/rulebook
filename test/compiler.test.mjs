import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  applySync,
  initRepo,
  removeRule,
  upsertRule,
} from '../lib/compiler.mjs';

const LIB_DIR = fileURLToPath(new URL('../lib', import.meta.url));

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-compiler-'));
  fs.mkdirSync(path.join(dir, '.git'));
  return dir;
}

test('init, upsert all 4 modes, sync, zero double-loading, drift check, and orphan pruning', () => {
  const repo = makeTempRepo();
  try {
    const initRes = initRepo(repo, { embedSync: true, libDir: LIB_DIR });
    assert.equal(initRes.ok, true);
    assert.equal(fs.existsSync(path.join(repo, '.rules', 'config.json')), true);
    assert.equal(fs.existsSync(path.join(repo, '.rules', 'core.md')), true);
    assert.equal(fs.existsSync(path.join(repo, '.rules', 'sync.mjs')), true);
    assert.equal(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');

    // Add glob (nested subdir!), on-demand, and manual rules
    const globRes = upsertRule(repo, {
      name: 'frontend/react',
      mode: 'glob',
      description: 'React component standards',
      paths: ['src/web/**/*.{ts,tsx}'],
      body: '# React Rules\n\nUse semantic HTML.',
    });
    assert.equal(globRes.ok, true);

    const onDemandRes = upsertRule(repo, {
      name: 'migrations',
      mode: 'on-demand',
      description: 'Apply when writing SQL migrations or schema changes',
      body: '# Migration Rules\n\nUse expand-and-contract migrations.',
    });
    assert.equal(onDemandRes.ok, true);

    const manualRes = upsertRule(repo, {
      name: 'release-checklist',
      mode: 'manual',
      description: 'Pre-release verification rubric',
      body: '# Release Checklist\n\nRun full test suite.',
    });
    assert.equal(manualRes.ok, true);

    // 1. Always rule is in AGENTS.md ONLY — never duplicated into .claude/rules/ or .agents/rules/
    const agentsMd = fs.readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /# Project Rules/);
    assert.match(agentsMd, /## Modular Rules Index/);
    assert.match(agentsMd, /\.rules\/frontend\/react\.md/);
    assert.equal(fs.existsSync(path.join(repo, '.claude', 'rules', 'core.md')), false);
    assert.equal(fs.existsSync(path.join(repo, '.agents', 'rules', 'core.md')), false);

    // 2. Claude Code projections
    const claudeGlob = fs.readFileSync(path.join(repo, '.claude', 'rules', 'frontend', 'react.md'), 'utf8');
    assert.match(claudeGlob, /paths:\n  - "src\/web\/\*\*\/\*\.\{ts,tsx\}"/);
    const claudeOnDemand = fs.readFileSync(path.join(repo, '.claude', 'skills', 'rule-migrations', 'SKILL.md'), 'utf8');
    assert.match(claudeOnDemand, /user-invocable: false/);
    const claudeManual = fs.readFileSync(path.join(repo, '.claude', 'skills', 'rule-release-checklist', 'SKILL.md'), 'utf8');
    assert.match(claudeManual, /disable-model-invocation: true/);

    // 3. Antigravity projections (flat 1-level, braces expanded, **/ prefixed, comma-string)
    const agGlob = fs.readFileSync(path.join(repo, '.agents', 'rules', 'frontend--react.md'), 'utf8');
    assert.match(agGlob, /trigger: glob/);
    assert.match(agGlob, /globs: "\*\*\/src\/web\/\*\*\/\*\.ts, \*\*\/src\/web\/\*\*\/\*\.tsx"/);
    const agOnDemand = fs.readFileSync(path.join(repo, '.agents', 'rules', 'migrations.md'), 'utf8');
    assert.match(agOnDemand, /trigger: model_decision/);
    const agManual = fs.readFileSync(path.join(repo, '.agents', 'rules', 'release-checklist.md'), 'utf8');
    assert.match(agManual, /trigger: manual/);

    // 4. Standalone embedded .rules/sync.mjs --check passes!
    const embedOut = execFileSync(process.execPath, [path.join(repo, '.rules', 'sync.mjs'), '--check'], {
      cwd: repo,
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(embedOut).inSync, true);

    // 4b. CLI upsert with brace-containing --path succeeds without splitting inside braces
    const cliScript = fileURLToPath(new URL('../scripts/rulebook.mjs', import.meta.url));
    const cliOut = execFileSync(
      process.execPath,
      [
        cliScript,
        'upsert',
        'api-cli',
        '--repo',
        repo,
        '--mode',
        'glob',
        '--description',
        'CLI brace test',
        '--path',
        'src/api/**/*.{ts,tsx}',
        '--body',
        '# CLI API',
      ],
      { encoding: 'utf8' },
    );
    assert.equal(JSON.parse(cliOut).ok, true);
    assert.match(
      fs.readFileSync(path.join(repo, '.agents', 'rules', 'api-cli.md'), 'utf8'),
      /globs: "\*\*\/src\/api\/\*\*\/\*\.ts, \*\*\/src\/api\/\*\*\/\*\.tsx"/,
    );
    assert.equal(removeRule(repo, 'api-cli').ok, true);

    // 5. Drift detection catches manual edits to generated files
    fs.appendFileSync(path.join(repo, '.agents', 'rules', 'migrations.md'), '\nStale edit\n');
    const drift = applySync(repo, { check: true });
    assert.equal(drift.ok, false);
    assert.equal(drift.inSync, false);
    assert.deepEqual(drift.updated, ['.agents/rules/migrations.md']);

    // Re-sync restores clean state
    assert.equal(applySync(repo).ok, true);

    // 6. Removing a rule prunes its projections without leaving stale files or touching unmanaged files
    fs.writeFileSync(path.join(repo, '.claude', 'rules', 'hand-written.md'), '# Keep me\n');
    const rem = removeRule(repo, 'frontend/react');
    assert.equal(rem.ok, true);
    assert.equal(fs.existsSync(path.join(repo, '.claude', 'rules', 'frontend', 'react.md')), false);
    assert.equal(fs.existsSync(path.join(repo, '.agents', 'rules', 'frontend--react.md')), false);
    assert.equal(fs.existsSync(path.join(repo, '.claude', 'rules', 'hand-written.md')), true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('managed-section mode preserves hand-written prose in AGENTS.md and protects unmanaged CLAUDE.md', () => {
  const repo = makeTempRepo();
  try {
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# Hand-written intro\n\nKeep this prose.\n');
    fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '# Custom Claude file\n');

    // Without force, unmanaged CLAUDE.md triggers a safe conflict rather than overwriting
    const conflictInit = initRepo(repo, { agentsMdMode: 'managed-section' });
    assert.equal(conflictInit.ok, false);
    assert.ok(conflictInit.sync.conflicts.some((c) => c.startsWith('CLAUDE.md:')));
    assert.equal(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), '# Custom Claude file\n');

    // With force, managed-section still preserves the hand-written AGENTS.md prose
    const okSync = applySync(repo, { force: true });
    assert.equal(okSync.ok, true);
    const agents = fs.readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    assert.match(agents, /# Hand-written intro/);
    assert.match(agents, /<!-- rulebook:begin -->/);
    assert.match(agents, /<!-- rulebook:end -->/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
