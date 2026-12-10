// Repository config, canonical `.rules/` discovery, and safe path utilities.

import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, VALID_HARNESSES } from './frontmatter.mjs';

export const RULES_DIR_NAME = '.rules';
export const CONFIG_FILE_NAME = 'config.json';
export const MANIFEST_FILE_NAME = '.manifest.json';

export const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  harnesses: ['claude', 'codex', 'antigravity'],
  agentsMdMode: 'generated', // 'generated' | 'managed-section'
  claudeOnDemand: 'skill', // 'skill' | 'index-only'
  claudeManual: 'skill', // 'skill' | 'index-only'
  codexIndex: true,
  budgets: {
    agentsMdMaxBytes: 24000,
    codexCombinedMaxBytes: 32768,
    claudeRecommendedLines: 200,
    antigravityRuleMaxBytes: 24000,
    antigravityAlwaysMaxTokens: 20000,
  },
});

export function toPosix(filePath) {
  return filePath.split(path.sep).join('/');
}

/**
 * Resolve a relative path safely inside a base root (prevents path traversal).
 */
export function resolveInside(baseDir, relPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Path "${relPath}" escapes root "${resolvedBase}"`);
  }
  return resolvedTarget;
}

/**
 * Find the repository root from a starting directory (nearest ancestor with `.rules` or `.git`, else startDir).
 */
export function resolveRepoRoot(startDir = process.cwd()) {
  const absStart = path.resolve(startDir);
  let cur = absStart;
  for (;;) {
    if (fs.existsSync(path.join(cur, RULES_DIR_NAME, CONFIG_FILE_NAME))) return cur;
    if (fs.existsSync(path.join(cur, '.git'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return absStart;
    cur = parent;
  }
}

export function rulesDir(repoRoot) {
  return path.join(path.resolve(repoRoot), RULES_DIR_NAME);
}

export function configPath(repoRoot) {
  return path.join(rulesDir(repoRoot), CONFIG_FILE_NAME);
}

export function manifestPath(repoRoot) {
  return path.join(rulesDir(repoRoot), MANIFEST_FILE_NAME);
}

export function isInitialized(repoRoot) {
  return fs.existsSync(configPath(repoRoot));
}

export function normalizeConfig(raw = {}) {
  const merged = {
    ...DEFAULT_CONFIG,
    ...raw,
    budgets: {
      ...DEFAULT_CONFIG.budgets,
      ...(raw.budgets && typeof raw.budgets === 'object' ? raw.budgets : {}),
    },
  };
  return merged;
}

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') {
    return ['Config must be a JSON object'];
  }
  if (cfg.version !== 1) {
    errors.push(`Unsupported config version "${cfg.version}" (expected 1)`);
  }
  if (!Array.isArray(cfg.harnesses) || cfg.harnesses.length === 0) {
    errors.push(`"harnesses" must be a non-empty array of: ${VALID_HARNESSES.join(', ')}`);
  } else {
    for (const h of cfg.harnesses) {
      if (!VALID_HARNESSES.includes(h)) {
        errors.push(`Unsupported harness "${h}" in config.json`);
      }
    }
  }
  if (!['generated', 'managed-section'].includes(cfg.agentsMdMode)) {
    errors.push(`Invalid agentsMdMode "${cfg.agentsMdMode}" (expected "generated" or "managed-section")`);
  }
  if (!['skill', 'index-only'].includes(cfg.claudeOnDemand)) {
    errors.push(`Invalid claudeOnDemand "${cfg.claudeOnDemand}" (expected "skill" or "index-only")`);
  }
  if (!['skill', 'index-only'].includes(cfg.claudeManual)) {
    errors.push(`Invalid claudeManual "${cfg.claudeManual}" (expected "skill" or "index-only")`);
  }
  if (typeof cfg.codexIndex !== 'boolean') {
    errors.push('"codexIndex" must be a boolean');
  }
  return errors;
}

export function loadConfig(repoRoot) {
  const file = configPath(repoRoot);
  if (!fs.existsSync(file)) {
    return { exists: false, config: normalizeConfig({}), errors: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const config = normalizeConfig(parsed);
    const errors = validateConfig(config);
    return { exists: true, config, errors };
  } catch (err) {
    return {
      exists: true,
      config: normalizeConfig({}),
      errors: [`Failed to parse ${RULES_DIR_NAME}/${CONFIG_FILE_NAME}: ${err.message}`],
    };
  }
}

/**
 * Convert a canonical relative path (e.g. "frontend/react.md") to a flat, collision-free slug
 * ("frontend--react") safe for Antigravity flat `.agents/rules/<slug>.md` and Claude skills.
 */
export function slugFromRelPath(relPath) {
  const posix = toPosix(relPath).replace(/\.md$/i, '');
  const parts = posix
    .split('/')
    .filter(Boolean)
    .map((seg) =>
      seg
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .filter(Boolean);
  return parts.join('--');
}

/**
 * Normalize a user-provided rule name or relative path into a safe `.rules/`-relative `.md` path.
 */
export function normalizeRuleRelPath(nameOrPath) {
  if (typeof nameOrPath !== 'string' || !nameOrPath.trim()) {
    throw new Error('Rule name must be a non-empty string');
  }
  let cleaned = toPosix(nameOrPath.trim()).replace(/^\/+/, '');
  if (cleaned.startsWith(`${RULES_DIR_NAME}/`)) {
    cleaned = cleaned.slice(RULES_DIR_NAME.length + 1);
  }
  if (!cleaned.endsWith('.md')) cleaned += '.md';

  const segments = cleaned.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) {
      throw new Error(`Invalid rule path segment "${seg}" in "${nameOrPath}"`);
    }
  }
  if (cleaned.toLowerCase() === 'readme.md') {
    throw new Error('Rule path cannot be README.md');
  }
  return cleaned;
}

function walkMarkdownFiles(baseDir, currentDir = baseDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(baseDir, full, acc);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      if (currentDir === baseDir && entry.name.toLowerCase() === 'readme.md') continue;
      acc.push(toPosix(path.relative(baseDir, full)));
    }
  }
  return acc;
}

// Discover and parse all canonical rule files under `<repoRoot>/.rules/**/*.md`.
export function loadCanonicalRules(repoRoot) {
  const base = rulesDir(repoRoot);
  const relPaths = walkMarkdownFiles(base);
  return relPaths.map((relPath) => {
    const absPath = path.join(base, relPath);
    const raw = fs.readFileSync(absPath, 'utf8');
    const parsed = parseFrontmatter(raw);
    const slug = parsed.data.id || slugFromRelPath(relPath);
    return {
      relPath,
      sourcePath: `${RULES_DIR_NAME}/${relPath}`,
      absPath,
      slug,
      raw,
      bytes: Buffer.byteLength(raw, 'utf8'),
      lines: raw.split(/\r?\n/).length,
      hasFrontmatter: parsed.hasFrontmatter,
      hadBom: parsed.hadBom,
      parseErrors: parsed.errors,
      frontmatter: parsed.data,
      body: parsed.body.trim(),
    };
  });
}

export function readManifest(repoRoot) {
  const file = manifestPath(repoRoot);
  if (!fs.existsSync(file)) return { version: 1, files: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      version: parsed.version ?? 1,
      files: Array.isArray(parsed.files) ? parsed.files.map(toPosix) : [],
    };
  } catch {
    return { version: 1, files: [] };
  }
}
