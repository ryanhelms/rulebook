import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRulebookStatus } from '../lib/hub.mjs';
import {
  buildClaudeCommand,
  buildCodexCommand,
  manageAntigravityGlobal,
  runCheck,
  stageCodexLocalMarketplace,
} from '../tools/dev.mjs';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

test('getRulebookStatus reports pluginRoot pointing to the live checkout', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-dev-status-'));
  try {
    const env = {
      ...process.env,
      RULEBOOK_HOME: path.join(base, 'rulebook-home'),
      CLAUDE_CONFIG_DIR: path.join(base, 'claude'),
      CODEX_HOME: path.join(base, 'codex'),
      GEMINI_CONFIG_DIR: path.join(base, 'gemini'),
    };
    const status = getRulebookStatus(null, env);
    assert.equal(status.ok, true);
    assert.equal(status.pluginRoot, REPO_ROOT);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('buildClaudeCommand and buildCodexCommand target live repo checkout without installing', () => {
  const claude = buildClaudeCommand(REPO_ROOT, { cwd: '/tmp', debug: true, extraArgs: ['-p', 'hi'] });
  assert.equal(claude.command, 'claude');
  assert.deepEqual(claude.args, ['--plugin-dir', REPO_ROOT, '--debug', '-p', 'hi']);
  assert.equal(claude.env.RULEBOOK_PLUGIN_ROOT, REPO_ROOT);

  const codex = buildCodexCommand(REPO_ROOT, { cwd: '/tmp', extraArgs: ['--no-alt-screen'] });
  assert.equal(codex.command, 'codex');
  assert.ok(codex.args.includes('mcp_servers.rulebook.command="node"'));
  assert.ok(
    codex.args.some((a) =>
      a.includes(`mcp_servers.rulebook.args=[${JSON.stringify(path.join(REPO_ROOT, 'scripts', 'rulebook.mjs'))}, "mcp"]`),
    ),
  );
  assert.equal(codex.args.at(-1), '--no-alt-screen');
  assert.equal(codex.env.RULEBOOK_PLUGIN_ROOT, REPO_ROOT);
});

test('stageCodexLocalMarketplace copies only runtime outputs and excludes .git, .agents, tools, and test', () => {
  const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-codex-stage-'));
  try {
    const staged = stageCodexLocalMarketplace(REPO_ROOT, { stageRoot });
    const pluginDir = path.join(staged.stageDir, 'plugins', 'rulebook');
    assert.equal(fs.existsSync(staged.catalogPath), true);
    assert.equal(fs.existsSync(path.join(pluginDir, '.codex-plugin', 'plugin.json')), true);
    assert.equal(fs.existsSync(path.join(pluginDir, 'scripts', 'rulebook.mjs')), true);
    assert.equal(fs.existsSync(path.join(pluginDir, '.git')), false);
    assert.equal(fs.existsSync(path.join(pluginDir, '.agents')), false);
    assert.equal(fs.existsSync(path.join(pluginDir, 'tools')), false);
    assert.equal(fs.existsSync(path.join(pluginDir, 'test')), false);

    const catalog = JSON.parse(fs.readFileSync(staged.catalogPath, 'utf8'));
    assert.equal(catalog.name, 'rulebook-dev');
    assert.equal(catalog.plugins[0].source.path, './plugins/rulebook');
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
});

test('manageAntigravityGlobal toggles ~/.gemini/config/plugins.json safely and warns on installed shadow', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-agy-dev-'));
  const geminiDir = path.join(base, 'gemini-config');
  fs.mkdirSync(geminiDir, { recursive: true });
  fs.writeFileSync(
    path.join(geminiDir, 'plugins.json'),
    JSON.stringify({ entries: [{ path: '/other/plugin' }] }, null, 2),
  );
  const env = { ...process.env, GEMINI_CONFIG_DIR: geminiDir };

  try {
    const on1 = manageAntigravityGlobal(REPO_ROOT, 'on', env);
    assert.equal(on1.globalLinked, true);
    assert.equal(on1.changed, true);
    assert.equal(on1.warning, null);

    // Idempotent second call preserves existing entries without duplicating
    const on2 = manageAntigravityGlobal(REPO_ROOT, 'on', env);
    assert.equal(on2.changed, false);
    const parsed = JSON.parse(fs.readFileSync(path.join(geminiDir, 'plugins.json'), 'utf8'));
    assert.equal(parsed.entries.length, 2);
    assert.equal(parsed.entries[0].path, '/other/plugin');
    assert.equal(parsed.entries[1].path, REPO_ROOT);

    // Installed copy in plugins/rulebook triggers shadowing warning
    fs.mkdirSync(path.join(geminiDir, 'plugins', 'rulebook'), { recursive: true });
    const statusWithShadow = manageAntigravityGlobal(REPO_ROOT, 'status', env);
    assert.equal(statusWithShadow.installedShadowExists, true);
    assert.match(statusWithShadow.warning, /takes precedence/);

    // Turning off removes only this repo and keeps other entries intact
    const off = manageAntigravityGlobal(REPO_ROOT, 'off', env);
    assert.equal(off.globalLinked, false);
    assert.equal(off.changed, true);
    const afterOff = JSON.parse(fs.readFileSync(path.join(geminiDir, 'plugins.json'), 'utf8'));
    assert.deepEqual(afterOff.entries, [{ path: '/other/plugin' }]);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('runCheck passes manifest parity, workspace auto-load, and live MCP direct + launcher smoke tests', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-check-'));
  try {
    const env = {
      ...process.env,
      RULEBOOK_HOME: path.join(base, 'rulebook-home'),
      CLAUDE_CONFIG_DIR: path.join(base, 'claude'),
      CODEX_HOME: path.join(base, 'codex'),
      GEMINI_CONFIG_DIR: path.join(base, 'gemini'),
    };
    const res = await runCheck(REPO_ROOT, { skipTest: true, env });
    assert.equal(res.ok, true, JSON.stringify(res.checks, null, 2));
    const direct = res.checks.find((c) => c.name === 'mcp-direct:rulebook');
    const launcher = res.checks.find((c) => c.name === 'mcp-launcher:rulebook');
    assert.equal(direct?.pluginRoot, REPO_ROOT);
    assert.equal(launcher?.pluginRoot, REPO_ROOT);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
