#!/usr/bin/env node
// Rulebook CLI and stdio MCP server entrypoint (zero external dependencies).

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  applySync,
  initRepo,
  planProjections,
  removeRule,
  upsertRule,
} from '../lib/compiler.mjs';
import { auditRepo } from '../lib/auditor.mjs';
import { migrateRepo } from '../lib/migrator.mjs';
import {
  getCrossProviderMatrix,
  listDocs,
  readDoc,
  searchDocs,
} from '../lib/docs.mjs';
import {
  loadCanonicalRules,
  normalizeRuleRelPath,
  resolveRepoRoot,
} from '../lib/config.mjs';
import { serveMcp } from '../lib/mcp.mjs';

const LIB_DIR = fileURLToPath(new URL('../lib', import.meta.url));

function parseFlags(argv) {
  const positionals = [];
  const flags = {};
  const multi = new Set(['path', 'harness']);
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    let key;
    let val;
    if (eq !== -1) {
      key = token.slice(2, eq);
      val = token.slice(eq + 1);
    } else {
      key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        val = true;
      } else {
        val = next;
        i += 1;
      }
    }
    if (multi.has(key)) {
      if (!Array.isArray(flags[key])) flags[key] = [];
      flags[key].push(val);
    } else {
      flags[key] = val;
    }
  }
  return { positionals, flags };
}

function splitCsv(val) {
  if (!val) return undefined;
  if (Array.isArray(val)) return val.flatMap((v) => String(v).split(',')).map((s) => s.trim()).filter(Boolean);
  return String(val).split(',').map((s) => s.trim()).filter(Boolean);
}

function printJson(value, ok = true) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  if (!ok) process.exitCode = 1;
}

function usage() {
  process.stdout.write(
    [
      'rulebook — canonical cross-harness rules manager (Claude Code, Codex, Antigravity)',
      '',
      'Usage:',
      '  rulebook mcp',
      '  rulebook init [--repo <dir>] [--harnesses claude,codex,antigravity] [--agents-md-mode generated|managed-section] [--embed-sync] [--dry-run] [--force]',
      '  rulebook sync [--repo <dir>] [--check] [--force]',
      '  rulebook check [--repo <dir>]',
      '  rulebook audit [--repo <dir>]',
      '  rulebook list [--repo <dir>]',
      '  rulebook read <name> [--repo <dir>]',
      '  rulebook upsert <name> --mode <always|glob|on-demand|manual> [--description <text>] [--path <glob>...] [--harness <name>...] [--priority <n>] [--body <text> | --body-stdin] [--repo <dir>]',
      '  rulebook remove <name> [--repo <dir>]',
      '  rulebook migrate [--repo <dir>] [--apply] [--remove-legacy] [--harnesses ...]',
      '  rulebook docs list [--provider <claude|codex|antigravity|cross-provider>]',
      '  rulebook docs read [--uri <uri> | --provider <p> --topic <t>]',
      '  rulebook docs search <query> [--provider <p>] [--limit <n>]',
      '  rulebook docs matrix [topic]',
      '',
    ].join('\n'),
  );
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    usage();
    return;
  }

  if (cmd === 'mcp') {
    await serveMcp();
    return;
  }

  const { positionals, flags } = parseFlags(rest);
  const repoRoot = flags.repo ? resolveRepoRoot(flags.repo) : resolveRepoRoot(process.cwd());

  if (cmd === 'init') {
    const res = initRepo(repoRoot, {
      harnesses: splitCsv(flags.harnesses),
      agentsMdMode: flags['agents-md-mode'],
      claudeOnDemand: flags['claude-on-demand'],
      claudeManual: flags['claude-manual'],
      codexIndex: flags['no-codex-index'] ? false : undefined,
      embedSync: Boolean(flags['embed-sync']),
      force: Boolean(flags.force),
      dryRun: Boolean(flags['dry-run']),
      libDir: LIB_DIR,
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'sync' || cmd === 'check') {
    const check = cmd === 'check' || Boolean(flags.check);
    const res = applySync(repoRoot, { check, force: Boolean(flags.force) });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'audit') {
    const res = auditRepo(repoRoot);
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'list') {
    const plan = planProjections(repoRoot);
    printJson(
      {
        ok: true,
        repoRoot,
        initialized: plan.configExists,
        config: plan.config,
        rules: plan.rules.map((r) => ({
          relPath: r.relPath,
          sourcePath: r.sourcePath,
          slug: r.slug,
          mode: r.frontmatter.mode ?? null,
          description: r.frontmatter.description ?? '',
          paths: r.frontmatter.paths ?? [],
          projections: plan.ruleProjections.get(r.relPath) ?? [],
          bytes: r.bytes,
          lines: r.lines,
        })),
      },
      true,
    );
    return;
  }

  if (cmd === 'read') {
    const name = positionals[0];
    if (!name) throw new Error('Usage: rulebook read <name> [--repo <dir>]');
    const relPath = normalizeRuleRelPath(name);
    const rule = loadCanonicalRules(repoRoot).find((r) => r.relPath === relPath);
    if (!rule) throw new Error(`Canonical rule ".rules/${relPath}" not found`);
    const plan = planProjections(repoRoot);
    const projPaths = plan.ruleProjections.get(relPath) ?? [];
    const previews = {};
    for (const p of projPaths) {
      if (plan.projections.has(p)) previews[p] = plan.projections.get(p).content;
    }
    printJson({ ok: true, rule: { ...rule, projections: projPaths }, previews }, true);
    return;
  }

  if (cmd === 'upsert') {
    const name = positionals[0];
    if (!name || !flags.mode) {
      throw new Error('Usage: rulebook upsert <name> --mode <mode> [--body <text> | --body-stdin]');
    }
    let body = typeof flags.body === 'string' ? flags.body : '';
    if (flags['body-stdin']) {
      body = fs.readFileSync(0, 'utf8');
    }
    const res = upsertRule(repoRoot, {
      name,
      mode: flags.mode,
      description: flags.description,
      paths: flags.path ? flags.path.map((p) => String(p).trim()).filter(Boolean) : undefined,
      harnesses: splitCsv(flags.harness),
      priority: flags.priority !== undefined ? Number.parseInt(String(flags.priority), 10) : undefined,
      id: flags.id,
      body,
      sync: !flags['no-sync'],
      force: Boolean(flags.force),
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'remove') {
    const name = positionals[0];
    if (!name) throw new Error('Usage: rulebook remove <name> [--repo <dir>]');
    const res = removeRule(repoRoot, name, { sync: !flags['no-sync'] });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'migrate') {
    const res = migrateRepo(repoRoot, {
      dryRun: !flags.apply,
      harnesses: splitCsv(flags.harnesses),
      removeLegacy: Boolean(flags['remove-legacy']),
    });
    printJson(res, res.ok);
    return;
  }

  if (cmd === 'docs') {
    const sub = positionals[0];
    if (sub === 'list') {
      printJson({ ok: true, docs: listDocs({ provider: flags.provider }) }, true);
      return;
    }
    if (sub === 'read') {
      const doc = readDoc({ uri: flags.uri, provider: flags.provider, topic: flags.topic });
      if (!doc) throw new Error('Reference document not found');
      printJson({ ok: true, doc }, true);
      return;
    }
    if (sub === 'search') {
      const query = positionals.slice(1).join(' ');
      if (!query) throw new Error('Usage: rulebook docs search <query> [--provider <p>]');
      const limit = flags.limit ? Number.parseInt(String(flags.limit), 10) : 6;
      printJson({ ok: true, query, results: searchDocs(query, { provider: flags.provider, limit }) }, true);
      return;
    }
    if (sub === 'matrix') {
      const topic = positionals[1] || 'all';
      const result = getCrossProviderMatrix(topic);
      if (!result) throw new Error(`Unknown matrix topic "${topic}"`);
      printJson({ ok: true, ...result }, true);
      return;
    }
    throw new Error('Usage: rulebook docs <list|read|search|matrix>');
  }

  throw new Error(`Unknown command "${cmd}". Run "rulebook --help" for usage.`);
}

main().catch((err) => {
  printJson({ ok: false, error: err.message }, false);
});
