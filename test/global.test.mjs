import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  auditGlobal,
  initGlobal,
  removeGlobalRule,
  syncGlobal,
  upsertGlobalRule,
} from '../lib/global.mjs';

function makeIsolatedEnv() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-global-'));
  const env = {
    ...process.env,
    RULEBOOK_HOME: path.join(base, 'rulebook-home'),
    CLAUDE_CONFIG_DIR: path.join(base, 'claude'),
    CODEX_HOME: path.join(base, 'codex'),
    GEMINI_CONFIG_DIR: path.join(base, 'gemini-config'),
  };
  return { base, env };
}

test('global init, upsert, sync, and prune preserve personal harness notes & rules safely', () => {
  const { base, env } = makeIsolatedEnv();
  try {
    // Pre-populate personal hand-written files across all 3 harnesses
    fs.mkdirSync(path.join(env.CLAUDE_CONFIG_DIR, 'rules'), { recursive: true });
    fs.writeFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'CLAUDE.md'), '# My Personal Claude Notes\n\nKeep me intact.\n');
    fs.writeFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'rules', 'personal.md'), '# Personal rule\n');

    fs.mkdirSync(path.join(env.CODEX_HOME, 'rules'), { recursive: true });
    fs.writeFileSync(path.join(env.CODEX_HOME, 'AGENTS.md'), '# My Personal Codex Notes\n');
    const execPolicy = 'prefix_rule(pattern=["git", "status"], decision="allow")\n';
    fs.writeFileSync(path.join(env.CODEX_HOME, 'rules', 'default.rules'), execPolicy);

    fs.mkdirSync(path.join(env.GEMINI_CONFIG_DIR, 'rules'), { recursive: true });
    fs.writeFileSync(path.join(env.GEMINI_CONFIG_DIR, 'AGENTS.md'), '# My Personal Antigravity Notes\n');
    fs.writeFileSync(
      path.join(env.GEMINI_CONFIG_DIR, 'rules', 'personal.md'),
      '---\ntrigger: manual\ndescription: "Personal checklist"\n---\n# Keep me\n',
    );

    // Initialize global scope (defaults to managed-section)
    const init = initGlobal({ env });
    assert.equal(init.ok, true);
    assert.equal(init.config.initialized, true);
    assert.equal(init.config.global.installed, true);
    assert.equal(init.config.global.rootFileMode, 'managed-section');

    // Add a global glob rule and an on-demand rule
    const gGlob = upsertGlobalRule({
      name: 'stacks/ts',
      mode: 'glob',
      description: 'TypeScript conventions',
      paths: ['**/*.{ts,tsx}'],
      body: '# TS Rules\n\nAvoid any.',
      env,
    });
    assert.equal(gGlob.ok, true);

    const gDemand = upsertGlobalRule({
      name: 'security-review',
      mode: 'on-demand',
      description: 'Apply when reviewing auth or cryptography',
      body: '# Security\n\nUse constant-time comparison.',
      env,
    });
    assert.equal(gDemand.ok, true);

    // Personal prose is preserved alongside managed blocks in all 3 root files
    const claudeMd = fs.readFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'CLAUDE.md'), 'utf8');
    assert.match(claudeMd, /# My Personal Claude Notes/);
    assert.match(claudeMd, /<!-- rulebook:begin -->/);
    assert.match(claudeMd, /# Global Rules/);

    const codexMd = fs.readFileSync(path.join(env.CODEX_HOME, 'AGENTS.md'), 'utf8');
    assert.match(codexMd, /# My Personal Codex Notes/);
    assert.match(codexMd, /## Modular Rules Index/);
    assert.equal(fs.readFileSync(path.join(env.CODEX_HOME, 'rules', 'default.rules'), 'utf8'), execPolicy);

    const agMd = fs.readFileSync(path.join(env.GEMINI_CONFIG_DIR, 'AGENTS.md'), 'utf8');
    assert.match(agMd, /# My Personal Antigravity Notes/);
    assert.match(agMd, /<!-- rulebook:begin -->/);

    // Isolated modular projections exist without disturbing personal rules
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'rules', 'rulebook', 'stacks', 'ts.md')), true);
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'rules', 'personal.md')), true);
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'skills', 'rule-security-review', 'SKILL.md')), true);
    assert.equal(fs.existsSync(path.join(env.GEMINI_CONFIG_DIR, 'rules', 'rulebook--stacks--ts.md')), true);
    assert.equal(fs.existsSync(path.join(env.GEMINI_CONFIG_DIR, 'rules', 'rulebook--security-review.md')), true);
    assert.equal(fs.existsSync(path.join(env.GEMINI_CONFIG_DIR, 'rules', 'personal.md')), true);

    // Drift check passes cleanly
    const check = syncGlobal({ check: true, env });
    assert.equal(check.ok, true);
    assert.equal(check.inSync, true);

    // Audit passes with zero errors
    const audit = auditGlobal(env);
    assert.equal(audit.ok, true, JSON.stringify(audit.findings, null, 2));

    // Removing a rule prunes its projections without touching personal files
    assert.equal(removeGlobalRule('stacks/ts', { env }).ok, true);
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'rules', 'rulebook', 'stacks', 'ts.md')), false);
    assert.equal(fs.existsSync(path.join(env.GEMINI_CONFIG_DIR, 'rules', 'rulebook--stacks--ts.md')), false);
    assert.equal(fs.existsSync(path.join(env.CLAUDE_CONFIG_DIR, 'rules', 'personal.md')), true);
    assert.equal(fs.existsSync(path.join(env.GEMINI_CONFIG_DIR, 'rules', 'personal.md')), true);

    // Audit detects stray markdown in ~/.codex/rules/
    fs.writeFileSync(path.join(env.CODEX_HOME, 'rules', 'wrong.md'), '# Ignored\n');
    const badAudit = auditGlobal(env);
    assert.equal(badAudit.ok, false);
    assert.ok(badAudit.findings.some((f) => f.code === 'codex_global_rules_markdown_ignored'));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
