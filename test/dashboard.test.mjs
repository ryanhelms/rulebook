import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

import {
  MCP_APP_MIME,
  RULEBOOK_DASHBOARD_URI,
  buildRulebookDashboardSnapshot,
  startDashboardServer,
} from '../lib/dashboard.mjs';
import { handleRpc } from '../lib/mcp.mjs';
import { initRepo } from '../lib/compiler.mjs';
import { initGlobal } from '../lib/global.mjs';
import {
  configureHubInheritance,
  initHub,
  storeHubPolicy,
  storeHubRule,
  subscribeToHub,
} from '../lib/hub.mjs';

function makeSandbox() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rulebook-dashboard-test-'));
  const home = path.join(base, 'home');
  fs.mkdirSync(home, { recursive: true });
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    RULEBOOK_HOME: path.join(home, '.config', 'rulebook'),
    CLAUDE_CONFIG_DIR: path.join(home, '.claude'),
    CODEX_HOME: path.join(home, '.codex'),
    GEMINI_CONFIG_DIR: path.join(home, '.gemini', 'config'),
    HARNESS_SPI_HOME: path.join(home, '.config', 'harness-spi'),
    GIT_AUTHOR_NAME: 'Rulebook Dashboard Test',
    GIT_AUTHOR_EMAIL: 'dashboard@example.com',
    GIT_COMMITTER_NAME: 'Rulebook Dashboard Test',
    GIT_COMMITTER_EMAIL: 'dashboard@example.com',
  };
  return { base, home, env };
}

test('Rulebook Network Dashboard builds full DAG, serves SEP-1865 MCP App resource + structuredContent, and runs local HTTP server', async () => {
  const { base, env } = makeSandbox();
  try {
    // 1. Seed parent hub + child extending hub + rule override + executable policy + global + project workspace
    const baseHubDir = path.join(base, 'base-hub');
    const orgHubDir = path.join(base, 'org-hub');
    assert.equal(initHub(baseHubDir, { name: 'global-core', env }).ok, true);
    assert.equal(
      storeHubRule(baseHubDir, {
        name: 'global/typing.md',
        mode: 'always',
        locked: true,
        description: 'Strict static typing',
        body: 'Never use any.',
        pack: 'base',
        env,
      }).ok,
      true,
    );
    assert.equal(
      storeHubPolicy(baseHubDir, {
        id: 'guardrails',
        description: 'Deny --no-verify',
        pack: 'base',
        rules: [{ kind: 'command', pattern: ['git', 'commit', '--no-verify'], decision: 'forbidden' }],
        env,
      }).ok,
      true,
    );

    assert.equal(initHub(orgHubDir, { name: 'org-hub', env }).ok, true);
    assert.equal(
      configureHubInheritance(orgHubDir, {
        action: 'add',
        parentName: 'global-core',
        packs: ['base'],
        env,
      }).ok,
      true,
    );

    assert.equal(initGlobal({ harnesses: ['claude', 'codex', 'antigravity'], env }).ok, true);
    assert.equal(
      subscribeToHub({
        scope: 'global',
        hubName: 'global-core',
        packs: ['base'],
        pull: true,
        env,
      }).ok,
      true,
    );

    const repoDir = path.join(base, 'sample-service');
    fs.mkdirSync(repoDir, { recursive: true });
    execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, env, stdio: 'ignore' });
    assert.equal(initRepo(repoDir, { harnesses: ['claude', 'codex', 'antigravity'] }).ok, true);
    assert.equal(
      subscribeToHub({
        scope: 'project',
        repoRoot: repoDir,
        hubName: 'org-hub',
        packs: ['base'],
        pull: true,
        env,
      }).ok,
      true,
    );

    // 2. Verify graph snapshot contains hub, pack, rule, policy, scope, and harness nodes + inheritance/subscription edges
    const snap = buildRulebookDashboardSnapshot({ defaultCwd: repoDir, env });
    assert.equal(snap.ok, true);
    assert.equal(snap.metrics.hubCount, 2);
    assert.ok(snap.metrics.ruleCount >= 2);
    assert.equal(snap.metrics.policyCount, 1);
    assert.equal(snap.metrics.workspaceCount, 2); // global + sample-service
    assert.ok(snap.graph.edges.some((e) => e.kind === 'hub-extends' && e.from === 'hub:global-core' && e.to === 'hub:org-hub'));
    assert.ok(snap.graph.edges.some((e) => e.kind === 'subscribes' && e.to === 'scope:global'));
    assert.ok(snap.graph.edges.some((e) => e.kind === 'projects-to' && e.to === 'harness:antigravity'));

    // 3. Verify SEP-1865 MCP App resource (`ui://rulebook/dashboard.html`) and `rulebook_open_dashboard` tool metadata/result
    const listRes = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'resources/list' }, { defaultCwd: repoDir, env });
    const appRes = listRes.result.resources.find((r) => r.uri === RULEBOOK_DASHBOARD_URI);
    assert.ok(appRes);
    assert.equal(appRes.mimeType, MCP_APP_MIME);
    const fontOrigins = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
    assert.equal(appRes._meta.ui.prefersBorder, false);
    assert.deepEqual(appRes._meta.ui.csp.resourceDomains, fontOrigins);

    const readRes = await handleRpc(
      { jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: RULEBOOK_DASHBOARD_URI } },
      { defaultCwd: repoDir, env },
    );
    assert.equal(readRes.result.contents[0].mimeType, MCP_APP_MIME);
    assert.ok(readRes.result.contents[0].text.includes('Rulebook Network Dashboard'));
    assert.equal(readRes.result.contents[0]._meta.ui.prefersBorder, false);
    assert.deepEqual(readRes.result.contents[0]._meta.ui.csp.resourceDomains, fontOrigins);

    const toolsRes = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, { defaultCwd: repoDir, env });
    const dashTool = toolsRes.result.tools.find((t) => t.name === 'rulebook_open_dashboard');
    assert.ok(dashTool);
    assert.equal(dashTool._meta.ui.resourceUri, RULEBOOK_DASHBOARD_URI);
    assert.equal(dashTool._meta['com.google.antigravity/ui'].entrypoints.length, 2);

    const callRes = await handleRpc(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'rulebook_open_dashboard', arguments: {} } },
      { defaultCwd: repoDir, env },
    );
    assert.equal(callRes.result.isError, false);
    assert.ok(callRes.result.structuredContent);
    assert.equal(callRes.result.structuredContent.metrics.hubCount, 2);

    // 4. Verify standalone local HTTP browser server (`/`, `/api/dashboard`, `POST /api/action`)
    const srv = await startDashboardServer({ defaultCwd: repoDir, openBrowser: false, env });
    try {
      const htmlResp = await fetch(srv.url);
      assert.equal(htmlResp.status, 200);
      assert.ok((await htmlResp.text()).includes('<!doctype html>'));

      const apiResp = await fetch(`${srv.url}/api/dashboard`);
      assert.equal(apiResp.status, 200);
      const apiJson = await apiResp.json();
      assert.equal(apiJson.metrics.hubCount, 2);

      const actResp = await fetch(`${srv.url}/api/action`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      assert.equal(actResp.status, 200);
      const actJson = await actResp.json();
      assert.equal(actJson.ok, true);
    } finally {
      await srv.close();
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
