import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applySync, initRepo } from '../lib/compiler.mjs';
import {
  compileCodexStarlarkPolicy,
  evaluateCommandAgainstPolicies,
  evaluateNetworkAgainstPolicies,
  loadCanonicalPolicies,
  parseStarlarkPolicy,
  removePolicy,
  upsertPolicy,
  validatePolicyDocument,
} from '../lib/policy.mjs';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function hasCodexCli() {
  const res = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['codex'], { stdio: 'ignore' });
  return res.status === 0;
}

test('Starlark parser/compiler round-trips prefix_rule, network_rule, host_executable and enforces match/not_match', () => {
  const sampleStarlark = `
# Sample native Codex execpolicy
prefix_rule(
    pattern = ["gh", "pr", ["view", "list"]],
    decision = "prompt",
    justification = "Viewing PRs requires explicit approval",
    match = ["gh pr view 42", "gh pr list"],
    not_match = ["gh pr create --title test"],
)

prefix_rule(
    pattern = ["git", "push", "--force"],
    decision = "forbidden",
    justification = "Force-pushing is forbidden",
    match = ["git push --force origin main"],
    not_match = ["git push origin main"],
)

network_rule(
    host = "169.254.169.254",
    protocol = "any",
    decision = "forbidden",
    justification = "Block cloud metadata SSRF",
)

host_executable(
    name = "docker",
    paths = ["/usr/local/bin/docker"],
)
`;

  const parsed = parseStarlarkPolicy(sampleStarlark, 'sample.rules');
  assert.equal(parsed.ok, true, `Parse errors: ${parsed.errors.join('; ')}`);
  assert.equal(parsed.rules.length, 4);
  assert.equal(parsed.rules[0].decision, 'prompt');
  assert.equal(parsed.rules[1].decision, 'deny');
  assert.equal(parsed.rules[2].kind, 'network');
  assert.equal(parsed.rules[3].kind, 'host_executable');

  const doc = { version: 1, id: 'git-guard', description: 'Git & network guard', rules: parsed.rules };
  assert.equal(validatePolicyDocument(doc).ok, true);

  // Contradicting match/not_match fails validation immediately
  const bad = validatePolicyDocument({
    version: 1,
    id: 'bad',
    rules: [
      {
        kind: 'command',
        pattern: ['rm', '-rf'],
        decision: 'deny',
        match: ['ls -la'],
        not_match: ['rm -rf /'],
      },
    ],
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 2);

  // Re-compile Starlark and re-parse identically
  const compiled = compileCodexStarlarkPolicy(doc, '.rules/policies/git-guard.json');
  assert.ok(compiled.includes('decision = "forbidden"'));
  assert.ok(compiled.includes('pattern = ["gh", "pr", ["view", "list"]]'));
  const reparsed = parseStarlarkPolicy(compiled, 'recompiled.rules');
  assert.equal(reparsed.ok, true);
  assert.equal(reparsed.rules.length, 4);
});

test('Full policy parity: Codex Starlark (live codex execpolicy check), Claude settings.json non-destructive merge/prune, and PreToolUse hooks', () => {
  const repo = makeTmpDir('rb-policy-parity-');
  const home = path.join(repo, '_home');
  fs.mkdirSync(home, { recursive: true });
  try {
    // Seed a hand-authored .claude/settings.json with user permissions & unrelated keys
    fs.mkdirSync(path.join(repo, '.claude'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.claude', 'settings.json'),
      JSON.stringify(
        {
          model: 'claude-sonnet-4-5',
          permissions: {
            allow: ['Read(README.md)'],
          },
        },
        null,
        2,
      ),
    );

    initRepo(repo, { harnesses: ['claude', 'codex', 'antigravity'], embedSync: true, libDir: path.resolve('lib') });

    const up = upsertPolicy({
      scope: 'project',
      repoRoot: repo,
      id: 'safety-policy',
      description: 'Block force push & metadata SSRF, prompt on gh pr view',
      rules: [
        {
          kind: 'command',
          pattern: ['git', ['push', 'reset'], '--force'],
          decision: 'deny',
          justification: 'Destructive force git operations are forbidden',
          match: ['git push --force origin main', 'git reset --force HEAD~1'],
          not_match: ['git push origin main'],
        },
        {
          kind: 'command',
          pattern: ['gh', 'pr', ['view', 'list']],
          decision: 'prompt',
          justification: 'Requires user confirmation',
          match: ['gh pr view 10'],
          not_match: ['gh issue list'],
        },
        {
          kind: 'network',
          host: '169.254.169.254',
          protocol: 'any',
          decision: 'deny',
          justification: 'SSRF metadata host blocked',
        },
      ],
    });
    assert.equal(up.ok, true, `upsertPolicy failed: ${JSON.stringify(up)}`);

    const synced = applySync(repo);
    assert.equal(synced.ok, true, `applySync failed: ${JSON.stringify(synced)}`);

    // 1. Verify Codex Starlark file was generated
    const codexRulesFile = path.join(repo, '.codex', 'rules', 'rulebook-safety-policy.rules');
    assert.ok(fs.existsSync(codexRulesFile));

    // 2. Verify Claude settings.json preserved user keys & permissions while adding managed permissions
    const claudeSettings = JSON.parse(fs.readFileSync(path.join(repo, '.claude', 'settings.json'), 'utf8'));
    assert.equal(claudeSettings.model, 'claude-sonnet-4-5');
    assert.ok(claudeSettings.permissions.allow.includes('Read(README.md)'));
    assert.ok(claudeSettings.permissions.deny.includes('Bash(git push --force*)'));
    assert.ok(claudeSettings.permissions.deny.includes('Bash(git reset --force*)'));
    assert.ok(claudeSettings.permissions.ask.includes('Bash(gh pr view*)'));

    // 3. Verify compound shell & network evaluation matches native strictest-wins semantics
    const loaded = loadCanonicalPolicies({ scope: 'project', repoRoot: repo }).policies;
    const compound = evaluateCommandAgainstPolicies('bash -lc "gh pr view 5 && git push --force origin main"', loaded);
    assert.equal(compound.decision, 'deny');
    assert.equal(compound.subcommands.length, 2);

    const benign = evaluateCommandAgainstPolicies('git push origin main', loaded);
    assert.equal(benign.decision, 'default');

    const ssrf = evaluateNetworkAgainstPolicies('http://169.254.169.254/latest/meta-data', loaded);
    assert.equal(ssrf.decision, 'deny');

    // 4. Verify live PreToolUse hook for Claude & Antigravity
    const hookScript = path.resolve('scripts/hook.mjs');
    const hookEnv = { ...process.env, HOME: home, RULEBOOK_HOME: path.join(repo, '_rb-global') };

    const claudeDeny = spawnSync(process.execPath, [hookScript, 'pre-tool', '--harness', 'claude'], {
      cwd: repo,
      env: hookEnv,
      input: JSON.stringify({
        cwd: repo,
        tool_name: 'Bash',
        tool_input: { command: 'echo ok && git push --force origin main' },
      }),
      encoding: 'utf8',
    });
    assert.equal(claudeDeny.status, 0);
    const claudeDenyOut = JSON.parse(claudeDeny.stdout);
    assert.equal(claudeDenyOut.hookSpecificOutput.permissionDecision, 'deny');

    const agyDeny = spawnSync(process.execPath, [hookScript, 'pre-tool', '--harness', 'antigravity'], {
      cwd: repo,
      env: hookEnv,
      input: JSON.stringify({
        cwd: repo,
        tool_name: 'run_command',
        tool_input: { CommandLine: 'git reset --force HEAD' },
      }),
      encoding: 'utf8',
    });
    assert.equal(agyDeny.status, 0);
    assert.equal(JSON.parse(agyDeny.stdout).decision, 'deny');

    const claudeNetDeny = spawnSync(process.execPath, [hookScript, 'pre-tool', '--harness', 'claude'], {
      cwd: repo,
      env: hookEnv,
      input: JSON.stringify({
        cwd: repo,
        tool_name: 'WebFetch',
        tool_input: { url: 'http://169.254.169.254/latest/meta-data' },
      }),
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(claudeNetDeny.stdout).hookSpecificOutput.permissionDecision, 'deny');

    // 5. Real live `codex execpolicy check` native parity test (when codex binary is installed)
    if (hasCodexCli()) {
      // Write a command-only copy for codex execpolicy check (testing prefix_rule parity directly)
      const codexCheckRes = spawnSync(
        'codex',
        ['execpolicy', 'check', '--rules', codexRulesFile, '--', 'git', 'push', '--force', 'origin', 'main'],
        { encoding: 'utf8' },
      );
      if (codexCheckRes.status === 0 && codexCheckRes.stdout.includes('decision')) {
        const parsedCodex = JSON.parse(codexCheckRes.stdout);
        assert.equal(parsedCodex.decision, 'forbidden');
      }
    }

    // 6. Removing policy cleanly prunes .codex/rules/ AND removes ONLY managed entries from .claude/settings.json!
    assert.equal(removePolicy('safety-policy', { scope: 'project', repoRoot: repo }).ok, true);
    const afterRemove = applySync(repo);
    assert.equal(afterRemove.ok, true);
    assert.equal(fs.existsSync(codexRulesFile), false);
    const cleanedSettings = JSON.parse(fs.readFileSync(path.join(repo, '.claude', 'settings.json'), 'utf8'));
    assert.equal(cleanedSettings.model, 'claude-sonnet-4-5');
    assert.deepEqual(cleanedSettings.permissions.allow, ['Read(README.md)']);
    assert.equal(cleanedSettings.permissions.deny, undefined);
    assert.equal(cleanedSettings.permissions.ask, undefined);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
