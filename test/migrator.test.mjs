import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrateRepo } from '../lib/migrator.mjs';
import { auditRepo } from '../lib/auditor.mjs';

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-migrator-'));
  fs.mkdirSync(path.join(dir, '.git'));
  return dir;
}

test('migrateRepo previews and imports Claude, Antigravity, Codex, and Cursor rules while preserving execpolicy', () => {
  const repo = makeTempRepo();
  try {
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# Repo Core\n\nRun npm test.\n');
    fs.mkdirSync(path.join(repo, '.claude', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.claude', 'rules', 'api.md'),
      '---\npaths:\n  - "src/api/**/*.ts"\n---\n# API\nValidate DTOs.\n',
    );
    fs.mkdirSync(path.join(repo, '.agents', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.agents', 'rules', 'db.md'),
      '---\ntrigger: model_decision\ndescription: "SQL migrations"\n---\n# DB\nExpand and contract.\n',
    );
    fs.mkdirSync(path.join(repo, '.cursor', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.cursor', 'rules', 'ui.mdc'),
      '---\nglobs: "**/web/**/*.tsx"\ndescription: "UI components"\n---\n# UI\nUse design tokens.\n',
    );
    fs.mkdirSync(path.join(repo, '.codex', 'rules'), { recursive: true });
    const execPolicy = 'prefix_rule(pattern=["git", "status"], decision="allow")\n';
    fs.writeFileSync(path.join(repo, '.codex', 'rules', 'default.rules'), execPolicy);
    fs.writeFileSync(path.join(repo, 'CLAUDE.local.md'), '# My personal notes\n');

    // Dry-run preview writes nothing
    const preview = migrateRepo(repo, { dryRun: true });
    assert.equal(preview.ok, true);
    assert.equal(preview.planned.length, 4);
    assert.equal(preview.preserved.length, 2);
    assert.equal(fs.existsSync(path.join(repo, '.rules')), false);

    // Apply migration
    const applied = migrateRepo(repo, { dryRun: false });
    assert.equal(applied.ok, true);
    assert.equal(applied.migrated.length, 4);

    // .codex/rules/default.rules and CLAUDE.local.md are untouched
    assert.equal(fs.readFileSync(path.join(repo, '.codex', 'rules', 'default.rules'), 'utf8'), execPolicy);
    assert.equal(fs.readFileSync(path.join(repo, 'CLAUDE.local.md'), 'utf8'), '# My personal notes\n');

    // Audit passes with zero errors and in-sync projections
    const audit = auditRepo(repo);
    assert.equal(audit.ok, true, JSON.stringify(audit.findings, null, 2));
    assert.equal(audit.inSync, true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
