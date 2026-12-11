import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applySync, initRepo, upsertRule } from '../lib/compiler.mjs';
import { initGlobal, syncGlobal, upsertGlobalRule } from '../lib/global.mjs';
import {
  detectActiveHarnesses,
  registerDiscoverySubscription,
  registerPolicyGuardProvider,
} from '../lib/spi-port.mjs';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('6-harness project adapters compile cleanly for claude, codex, antigravity, cursor, copilot, windsurf and offline sync.mjs', () => {
  const repo = makeTmpDir('rb-adapters-proj-');
  try {
    const init = initRepo(repo, {
      harnesses: ['claude', 'codex', 'antigravity', 'cursor', 'copilot', 'windsurf'],
      embedSync: true,
      libDir: path.resolve('lib'),
    });
    assert.equal(init.ok, true, `initRepo failed: ${JSON.stringify(init)}`);

    const up = upsertRule(repo, {
      name: 'api-standards',
      mode: 'glob',
      description: 'API DTO validation',
      paths: ['src/api/**/*.{ts,tsx}'],
      body: '# API Standards\n\nValidate every request payload.',
    });
    assert.equal(up.ok, true);

    assert.ok(fs.existsSync(path.join(repo, 'AGENTS.md')));
    assert.ok(fs.existsSync(path.join(repo, 'CLAUDE.md')));
    assert.ok(fs.existsSync(path.join(repo, '.claude/rules/api-standards.md')));
    assert.ok(fs.existsSync(path.join(repo, '.agents/rules/api-standards.md')));
    assert.ok(fs.existsSync(path.join(repo, '.cursor/rules/rulebook-api-standards.mdc')));
    assert.ok(fs.existsSync(path.join(repo, '.github/copilot-instructions.md')));
    assert.ok(fs.existsSync(path.join(repo, '.github/instructions/rulebook-api-standards.instructions.md')));
    assert.ok(fs.existsSync(path.join(repo, '.windsurf/rules/rulebook-api-standards.md')));

    const cursorMdc = fs.readFileSync(path.join(repo, '.cursor/rules/rulebook-api-standards.mdc'), 'utf8');
    assert.ok(cursorMdc.includes('globs: "src/api/**/*.{ts,tsx}"'));
    const copilotInst = fs.readFileSync(path.join(repo, '.github/instructions/rulebook-api-standards.instructions.md'), 'utf8');
    assert.ok(copilotInst.includes('applyTo: "src/api/**/*.{ts,tsx}"'));
    const windsurfMd = fs.readFileSync(path.join(repo, '.windsurf/rules/rulebook-api-standards.md'), 'utf8');
    assert.ok(windsurfMd.includes('trigger: glob'));

    // Offline standalone .rules/sync.mjs --check must pass with all 6 adapters bundled!
    const out = execFileSync(process.execPath, [path.join(repo, '.rules', 'sync.mjs'), '--check'], {
      cwd: repo,
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(out).inSync, true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('Harness SPI harness-discovery@1 drives global harnesses="auto" dynamically and registers neutral SPI subscription + policy-guard@1', () => {
  const tmp = makeTmpDir('rb-spi-port-');
  try {
    const home = path.join(tmp, 'home');
    const spiHome = path.join(tmp, 'spi-home');
    const rbHome = path.join(tmp, 'rb-home');
    const stateFile = path.join(tmp, 'state-registry.json');
    fs.mkdirSync(home, { recursive: true });
    fs.mkdirSync(spiHome, { recursive: true });

    // Register a neutral harness-discovery@1 state provider in ~/.config/harness-spi/
    fs.writeFileSync(
      stateFile,
      JSON.stringify({
        updatedAt: new Date().toISOString(),
        detectedIds: ['claude', 'codex', 'cursor', 'windsurf'],
        harnesses: {
          claude: { id: 'claude', configDir: path.join(home, '.claude'), adapter: 'claude' },
          codex: { id: 'codex', configDir: path.join(home, '.codex'), adapter: 'codex' },
          cursor: { id: 'cursor', configDir: path.join(home, '.cursor'), adapter: 'cursor' },
          windsurf: { id: 'windsurf', configDir: path.join(home, '.codeium', 'windsurf'), adapter: 'windsurf' },
        },
      }),
    );
    const provDir = path.join(spiHome, 'contracts', 'harness-discovery@1', 'providers');
    fs.mkdirSync(provDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(
      path.join(provDir, 'custom-state-detector.json'),
      JSON.stringify({
        spiVersion: '0.1',
        contract: 'harness-discovery@1',
        id: 'custom-state-detector',
        priority: 100,
        features: ['detect', 'resolve-homes'],
        transport: 'state',
        state: { registryFile: stateFile },
      }),
      { mode: 0o600 },
    );

    const env = {
      HOME: home,
      USERPROFILE: home,
      HARNESS_SPI_HOME: spiHome,
      RULEBOOK_HOME: rbHome,
    };

    const det = detectActiveHarnesses({ scope: 'global', env });
    assert.equal(det.providerAvailable, true);
    assert.equal(det.provider, 'custom-state-detector');
    assert.equal(det.transport, 'state');
    assert.deepEqual(det.harnesses, ['claude', 'codex', 'cursor', 'windsurf']);

    const init = initGlobal({ harnesses: 'auto', env });
    assert.equal(init.ok, true);
    const up = upsertGlobalRule({
      name: 'personal-style',
      mode: 'always',
      description: 'Personal global style',
      body: '# Global Style\n\nPrefer clarity over cleverness.',
      env,
    });
    assert.equal(up.ok, true);

    assert.ok(fs.existsSync(path.join(home, '.claude', 'CLAUDE.md')));
    assert.ok(fs.existsSync(path.join(home, '.codex', 'AGENTS.md')));
    assert.ok(fs.existsSync(path.join(home, '.cursor', 'rules', 'rulebook-personal-style.mdc')));
    assert.ok(fs.existsSync(path.join(home, '.codeium', 'windsurf', 'memories', 'global_rules.md')));
    assert.equal(syncGlobal({ check: true, env }).inSync, true);

    const sub = registerDiscoverySubscription({ env });
    assert.equal(sub.ok, true);
    assert.ok(fs.existsSync(path.join(spiHome, 'contracts', 'harness-discovery@1', 'subscriptions', 'rulebook.json')));

    const guard = registerPolicyGuardProvider({ env });
    assert.equal(guard.ok, true);
    assert.ok(fs.existsSync(path.join(spiHome, 'contracts', 'policy-guard@1', 'providers', 'rulebook-execpolicy.json')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
