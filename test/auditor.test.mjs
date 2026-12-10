import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditRepo } from '../lib/auditor.mjs';
import { initRepo, upsertRule } from '../lib/compiler.mjs';
import { readDoc } from '../lib/docs.mjs';

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-auditor-'));
  fs.mkdirSync(path.join(dir, '.git'));
  return dir;
}

test('auditRepo detects cross-harness hazards and every finding cites a valid bundled doc URI', () => {
  const repo = makeTempRepo();
  try {
    assert.equal(initRepo(repo).ok, true);

    // 1. Stray Markdown inside .codex/rules/
    fs.mkdirSync(path.join(repo, '.codex', 'rules'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.codex', 'rules', 'wrong.md'), '# Ignored by Codex\n');

    // 2. Unmanaged Antigravity rule missing trigger + nested subdir without rules.json
    fs.mkdirSync(path.join(repo, '.agents', 'rules', 'nested'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.agents', 'rules', 'bad.md'), '# Missing frontmatter\n');

    // 3. CLAUDE.local.md without CLAUDE.md
    fs.unlinkSync(path.join(repo, 'CLAUDE.md'));
    fs.writeFileSync(path.join(repo, 'CLAUDE.local.md'), '# Local overrides\n');

    const report = auditRepo(repo);
    assert.equal(report.ok, false);
    const codes = new Set(report.findings.map((f) => f.code));
    assert.ok(codes.has('codex_rules_markdown_ignored'));
    assert.ok(codes.has('antigravity_missing_trigger'));
    assert.ok(codes.has('antigravity_nested_rules_ignored'));
    assert.ok(codes.has('claude_local_shadows_agents_md'));

    // Every single finding must link to a real bundled reference doc
    for (const finding of report.findings) {
      assert.ok(finding.docUri, `Finding ${finding.code} missing docUri`);
      const doc = readDoc({ uri: finding.docUri });
      assert.ok(doc, `Finding ${finding.code} references unknown docUri ${finding.docUri}`);
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('auditRepo flags oversized AGENTS.md exceeding Antigravity 24 KB and Codex 32 KiB caps', () => {
  const repo = makeTempRepo();
  try {
    assert.equal(initRepo(repo).ok, true);
    const bigLine = 'Always validate every contract boundary thoroughly.\n';
    const bigBody = bigLine.repeat(700); // > 35 KB and > 200 lines
    upsertRule(repo, {
      name: 'huge',
      mode: 'always',
      description: 'Oversized rule',
      body: bigBody,
    });

    const report = auditRepo(repo);
    const codes = new Set(report.findings.map((f) => f.code));
    assert.ok(codes.has('antigravity_agents_md_cap'));
    assert.ok(codes.has('codex_combined_agents_md_cap'));
    assert.ok(codes.has('claude_agents_md_lines'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
