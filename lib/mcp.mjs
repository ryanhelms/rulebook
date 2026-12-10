// Zero-dependency stdio JSON-RPC 2.0 MCP server for rulebook.
// Exposes per-provider reference docs (tools + resources) and deterministic canonical rule tools.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applySync,
  initRepo,
  planProjections,
  removeRule,
  upsertRule,
} from './compiler.mjs';
import { auditRepo } from './auditor.mjs';
import { migrateRepo } from './migrator.mjs';
import {
  MATRIX_TOPICS,
  VALID_PROVIDERS,
  getCrossProviderMatrix,
  listDocs,
  loadReferenceDocs,
  readDoc,
  searchDocs,
} from './docs.mjs';
import {
  loadCanonicalRules,
  normalizeRuleRelPath,
  resolveRepoRoot,
} from './config.mjs';
import { VALID_HARNESSES, VALID_MODES } from './frontmatter.mjs';

const LIB_DIR = fileURLToPath(new URL('.', import.meta.url));
const PLUGIN_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || '0.1.0';
  } catch {
    return '0.1.0';
  }
})();

const MAX_FRAME_BYTES = 2 * 1024 * 1024;
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

function validateArgs(schema, args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error('Tool arguments must be an object');
  }
  const props = schema.properties ?? {};
  const required = schema.required ?? [];
  for (const key of required) {
    if (args[key] === undefined) {
      throw new Error(`Missing required argument "${key}"`);
    }
  }
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(args)) {
      if (!Object.prototype.hasOwnProperty.call(props, key)) {
        throw new Error(`Unknown argument "${key}"`);
      }
    }
  }
  for (const [key, val] of Object.entries(args)) {
    if (val === undefined) continue;
    const def = props[key];
    if (!def) continue;
    if (def.type === 'string') {
      if (typeof val !== 'string') throw new Error(`Argument "${key}" must be a string`);
      if (def.enum && !def.enum.includes(val)) {
        throw new Error(`Argument "${key}" must be one of: ${def.enum.join(', ')}`);
      }
    } else if (def.type === 'boolean') {
      if (typeof val !== 'boolean') throw new Error(`Argument "${key}" must be a boolean`);
    } else if (def.type === 'integer') {
      if (typeof val !== 'number' || !Number.isInteger(val)) {
        throw new Error(`Argument "${key}" must be an integer`);
      }
    } else if (def.type === 'array') {
      if (!Array.isArray(val)) throw new Error(`Argument "${key}" must be an array`);
      if (def.items?.type === 'string') {
        for (const item of val) {
          if (typeof item !== 'string') throw new Error(`Every item in "${key}" must be a string`);
          if (def.items.enum && !def.items.enum.includes(item)) {
            throw new Error(`Invalid item "${item}" in "${key}" (allowed: ${def.items.enum.join(', ')})`);
          }
        }
      }
    }
  }
}

function resolveTargetRepo(args, defaultCwd) {
  if (args.repo_path) return path.resolve(args.repo_path);
  return resolveRepoRoot(defaultCwd);
}

function buildToolDefinitions(defaultCwd = process.cwd()) {
  const repoPathProp = {
    type: 'string',
    description: 'Absolute or relative path to the target repository (defaults to current workspace root).',
  };

  return [
    {
      name: 'docs_list',
      description:
        'List bundled official provider reference docs for Claude Code, OpenAI Codex, and Google Antigravity (rules discovery, frontmatter, globs, budgets, execpolicy, plugins).',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          provider: {
            type: 'string',
            enum: VALID_PROVIDERS,
            description: 'Optional provider filter.',
          },
        },
      },
      handler: (a) => ({
        ok: true,
        docs: listDocs({ provider: a.provider }),
      }),
    },
    {
      name: 'docs_read',
      description:
        'Read one bundled provider reference doc in full (including official source URLs) to ground cross-provider rule authoring and updates.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          uri: {
            type: 'string',
            description: 'Resource URI such as "rulebook://docs/claude/modular-rules" or "rulebook://docs/index".',
          },
          provider: {
            type: 'string',
            enum: VALID_PROVIDERS,
            description: 'Provider folder ("claude", "codex", "antigravity", or "cross-provider").',
          },
          topic: {
            type: 'string',
            description: 'Topic filename stem (e.g. "modular-rules", "execpolicy-rules", "plugins", "index").',
          },
        },
      },
      handler: (a) => {
        const doc = readDoc({ uri: a.uri, provider: a.provider, topic: a.topic });
        if (!doc) {
          throw new Error('Reference document not found. Call docs_list to see available URIs and topics.');
        }
        return { ok: true, doc };
      },
    },
    {
      name: 'docs_search',
      description:
        'Search across all bundled Claude Code, Codex, and Antigravity rules and plugin documentation by keyword or tag.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['query'],
        properties: {
          query: {
            type: 'string',
            description: 'Search keywords (e.g. "brace expansion", "32 KiB", "execpolicy", "CLAUDE.local.md", "trigger").',
          },
          provider: {
            type: 'string',
            enum: VALID_PROVIDERS,
            description: 'Optional provider scope.',
          },
          limit: {
            type: 'integer',
            description: 'Maximum results to return (default 6, max 20).',
          },
        },
      },
      handler: (a) => ({
        ok: true,
        query: a.query,
        results: searchDocs(a.query, { provider: a.provider, limit: a.limit ?? 6 }),
      }),
    },
    {
      name: 'docs_matrix',
      description:
        'Return targeted cross-provider authoring guidance and per-harness constraints for a rule mode or concern before creating or updating a rule.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          topic: {
            type: 'string',
            enum: [...MATRIX_TOPICS, 'all'],
            description: 'Rule mode or cross-provider topic (defaults to "all").',
          },
        },
      },
      handler: (a) => {
        const result = getCrossProviderMatrix(a.topic ?? 'all');
        if (!result) {
          throw new Error(`Unknown matrix topic "${a.topic}". Valid topics: ${MATRIX_TOPICS.join(', ')}`);
        }
        return { ok: true, ...result };
      },
    },
    {
      name: 'rules_init',
      description:
        'Initialize a canonical .rules/ setup in a repository and generate cross-harness projections (AGENTS.md, CLAUDE.md, .claude/rules/, .agents/rules/).',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          repo_path: repoPathProp,
          harnesses: {
            type: 'array',
            items: { type: 'string', enum: VALID_HARNESSES },
            description: 'Enabled harnesses (defaults to ["claude", "codex", "antigravity"]).',
          },
          agents_md_mode: {
            type: 'string',
            enum: ['generated', 'managed-section'],
            description: 'Whether rulebook owns AGENTS.md fully ("generated") or only updates markers ("managed-section").',
          },
          claude_on_demand: {
            type: 'string',
            enum: ['skill', 'index-only'],
            description: 'How Claude Code receives mode: on-demand rules (default "skill").',
          },
          claude_manual: {
            type: 'string',
            enum: ['skill', 'index-only'],
            description: 'How Claude Code receives mode: manual rules (default "skill").',
          },
          codex_index: {
            type: 'boolean',
            description: 'Include compact Modular Rules Index in AGENTS.md for Codex (default true).',
          },
          embed_sync: {
            type: 'boolean',
            description: 'Write a standalone zero-dep .rules/sync.mjs into the repo for CI or teammates without the plugin (default false).',
          },
          force: {
            type: 'boolean',
            description: 'Overwrite existing unmanaged config or projection files (default false).',
          },
          dry_run: {
            type: 'boolean',
            description: 'Preview initialization without writing files (default false).',
          },
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        return initRepo(repoRoot, {
          harnesses: a.harnesses,
          agentsMdMode: a.agents_md_mode,
          claudeOnDemand: a.claude_on_demand,
          claudeManual: a.claude_manual,
          codexIndex: a.codex_index,
          embedSync: Boolean(a.embed_sync),
          force: Boolean(a.force),
          dryRun: Boolean(a.dry_run),
          libDir: LIB_DIR,
        });
      },
    },
    {
      name: 'rules_list',
      description:
        'List all canonical rules under .rules/ with their mode, paths, description, target harnesses, byte/line counts, and projected files.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          repo_path: repoPathProp,
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        const plan = planProjections(repoRoot);
        return {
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
            harnesses: r.frontmatter.harnesses ?? plan.config.harnesses,
            priority: r.frontmatter.priority ?? 50,
            bytes: r.bytes,
            lines: r.lines,
            projections: plan.ruleProjections.get(r.relPath) ?? [],
            parseErrors: r.parseErrors,
          })),
        };
      },
    },
    {
      name: 'rules_read',
      description:
        'Read one canonical rule from .rules/ along with its parsed metadata and exact compiled projection preview for each harness.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['name'],
        properties: {
          repo_path: repoPathProp,
          name: {
            type: 'string',
            description: 'Rule name or .rules/-relative path (e.g. "api" or "frontend/react.md").',
          },
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        const relPath = normalizeRuleRelPath(a.name);
        const rules = loadCanonicalRules(repoRoot);
        const rule = rules.find((r) => r.relPath === relPath);
        if (!rule) {
          throw new Error(`Canonical rule ".rules/${relPath}" not found`);
        }
        const plan = planProjections(repoRoot);
        const projPaths = plan.ruleProjections.get(relPath) ?? [];
        const previews = {};
        for (const p of projPaths) {
          if (plan.projections.has(p)) {
            previews[p] = plan.projections.get(p).content;
          }
        }
        return {
          ok: true,
          repoRoot,
          rule: {
            relPath: rule.relPath,
            sourcePath: rule.sourcePath,
            slug: rule.slug,
            frontmatter: rule.frontmatter,
            body: rule.body,
            bytes: rule.bytes,
            lines: rule.lines,
            projections: projPaths,
          },
          previews,
        };
      },
    },
    {
      name: 'rules_upsert',
      description:
        'Create or update a canonical rule in .rules/<name>.md with validated cross-harness frontmatter, automatically sync projections, and return budget & lint diagnostics.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'mode', 'body'],
        properties: {
          repo_path: repoPathProp,
          name: {
            type: 'string',
            description: 'Rule name or subdirectory path inside .rules/ (e.g. "api", "frontend/react").',
          },
          mode: {
            type: 'string',
            enum: VALID_MODES,
            description: 'Activation mode: always | glob | on-demand | manual.',
          },
          description: {
            type: 'string',
            description: 'Concise trigger summary (required for on-demand and manual; strongly recommended for all modes).',
          },
          paths: {
            type: 'array',
            items: { type: 'string' },
            description: 'Repo-relative glob patterns (required for mode: "glob").',
          },
          harnesses: {
            type: 'array',
            items: { type: 'string', enum: VALID_HARNESSES },
            description: 'Optional subset of harnesses; defaults to all enabled in .rules/config.json.',
          },
          priority: {
            type: 'integer',
            description: 'Optional sort priority for mode: "always" rules inside AGENTS.md (lower loads earlier, default 50).',
          },
          id: {
            type: 'string',
            description: 'Optional explicit lowercase slug override.',
          },
          body: {
            type: 'string',
            description: 'Markdown rule body (without YAML frontmatter).',
          },
          sync: {
            type: 'boolean',
            description: 'Immediately compile projections after writing (default true).',
          },
          force: {
            type: 'boolean',
            description: 'Overwrite conflicting unmanaged projection files during sync (default false).',
          },
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        const result = upsertRule(repoRoot, {
          name: a.name,
          mode: a.mode,
          description: a.description,
          paths: a.paths,
          harnesses: a.harnesses,
          priority: a.priority,
          id: a.id,
          body: a.body,
          sync: a.sync ?? true,
          force: Boolean(a.force),
        });
        if (!result.ok) {
          return {
            ...result,
            guidance: getCrossProviderMatrix(a.mode),
          };
        }
        const audit = auditRepo(repoRoot);
        return {
          ...result,
          budgets: audit.budgets,
          auditFindings: audit.findings,
        };
      },
    },
    {
      name: 'rules_remove',
      description: 'Delete a canonical rule from .rules/ and prune its generated harness projections.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['name'],
        properties: {
          repo_path: repoPathProp,
          name: {
            type: 'string',
            description: 'Rule name or .rules/-relative path to remove.',
          },
          sync: {
            type: 'boolean',
            description: 'Immediately run sync to prune generated projections (default true).',
          },
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        return removeRule(repoRoot, a.name, { sync: a.sync ?? true });
      },
    },
    {
      name: 'rules_sync',
      description:
        'Compile canonical .rules/ files into AGENTS.md, CLAUDE.md, .claude/rules/, .claude/skills/, and .agents/rules/ (or verify zero drift with check: true).',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          repo_path: repoPathProp,
          check: {
            type: 'boolean',
            description: 'Read-only drift verification (no disk writes; default false).',
          },
          force: {
            type: 'boolean',
            description: 'Overwrite conflicting unmanaged projection files (default false).',
          },
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        return applySync(repoRoot, { check: Boolean(a.check), force: Boolean(a.force) });
      },
    },
    {
      name: 'rules_audit',
      description:
        'Run deterministic cross-harness validation (budgets, frontmatter, globs, brace limits, drift, CLAUDE.local.md traps, stray .codex/rules/*.md, symlinks), citing exact provider docs for every finding.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          repo_path: repoPathProp,
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        return auditRepo(repoRoot);
      },
    },
    {
      name: 'rules_migrate',
      description:
        'Discover existing AGENTS.md, CLAUDE.md, GEMINI.md, .claude/rules/, .agents/rules/, and .cursor/rules/ files and preview (dry_run: true) or import them into canonical .rules/ (preserving .codex/rules/*.rules untouched).',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          repo_path: repoPathProp,
          dry_run: {
            type: 'boolean',
            description: 'Preview discovered files and planned canonical mappings without writing (default true).',
          },
          harnesses: {
            type: 'array',
            items: { type: 'string', enum: VALID_HARNESSES },
            description: 'Harnesses to enable if creating .rules/config.json.',
          },
          remove_legacy: {
            type: 'boolean',
            description: 'Also remove legacy .cursor/rules/ or GEMINI.md after importing (default false).',
          },
        },
      },
      handler: (a) => {
        const repoRoot = resolveTargetRepo(a, defaultCwd);
        return migrateRepo(repoRoot, {
          dryRun: a.dry_run ?? true,
          harnesses: a.harnesses,
          removeLegacy: Boolean(a.remove_legacy),
        });
      },
    },
  ];
}

export async function handleRpc(request, { defaultCwd = process.cwd() } = {}) {
  const { method, id, params = {} } = request ?? {};
  if (id === undefined) return null; // notification

  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  if (request.jsonrpc !== '2.0') return err(-32600, 'Invalid JSON-RPC request');

  if (method === 'initialize') {
    const version = PROTOCOL_VERSIONS.includes(params.protocolVersion)
      ? params.protocolVersion
      : PROTOCOL_VERSIONS[0];
    return ok({
      protocolVersion: version,
      capabilities: {
        tools: {},
        resources: {},
      },
      serverInfo: {
        name: 'rulebook',
        version: PLUGIN_VERSION,
      },
    });
  }

  if (method === 'ping') return ok({});

  if (method === 'resources/list') {
    const docs = loadReferenceDocs();
    return ok({
      resources: docs.map((d) => ({
        uri: d.uri,
        name: d.title,
        description: d.summary,
        mimeType: 'text/markdown',
      })),
    });
  }

  if (method === 'resources/templates/list') {
    return ok({ resourceTemplates: [] });
  }

  if (method === 'resources/read') {
    const doc = readDoc({ uri: params.uri });
    if (!doc) return err(-32002, `Unknown rulebook resource: ${params.uri}`);
    const header = [
      `# ${doc.title}`,
      '',
      `> Provider: \`${doc.provider}\` | Verified: \`${doc.verified}\` | URI: \`${doc.uri}\``,
      doc.sources.length > 0 ? `> Sources: ${doc.sources.join(', ')}` : null,
      '',
    ]
      .filter((line) => line !== null)
      .join('\n');
    return ok({
      contents: [
        {
          uri: doc.uri,
          mimeType: 'text/markdown',
          text: `${header}${doc.content}\n`,
        },
      ],
    });
  }

  const tools = buildToolDefinitions(defaultCwd);

  if (method === 'tools/list') {
    return ok({
      tools: tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    });
  }

  if (method !== 'tools/call') {
    return err(-32601, `Unknown MCP method: ${method}`);
  }

  const descriptor = tools.find((t) => t.name === params.name);
  if (!descriptor) return err(-32602, `Unknown tool: ${params.name}`);

  const toolArgs = params.arguments ?? {};
  try {
    validateArgs(descriptor.inputSchema, toolArgs);
  } catch (e) {
    return err(-32602, e.message);
  }

  try {
    const value = await descriptor.handler(toolArgs);
    return ok({
      content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      isError: false,
    });
  } catch (e) {
    return ok({
      content: [{ type: 'text', text: JSON.stringify({ ok: false, error: e.message }, null, 2) }],
      isError: true,
    });
  }
}

export async function serveMcp(stream = process.stdin, output = process.stdout, { defaultCwd = process.cwd() } = {}) {
  const write = (msg) => output.write(`${JSON.stringify(msg)}\n`);
  let buffer = Buffer.alloc(0);

  for await (const chunk of stream) {
    const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
    buffer = Buffer.concat([buffer, piece]);
    for (;;) {
      const nl = buffer.indexOf(0x0a);
      if (nl < 0) break;
      if (nl > MAX_FRAME_BYTES) throw new Error('MCP frame exceeds size limit');
      const line = buffer.subarray(0, nl).toString('utf8').trim();
      buffer = buffer.subarray(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } });
        continue;
      }
      const reply = await handleRpc(msg, { defaultCwd });
      if (reply) write(reply);
    }
    if (buffer.length > MAX_FRAME_BYTES) throw new Error('MCP frame exceeds size limit');
  }
}
