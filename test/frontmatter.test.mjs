import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFrontmatter,
  quoteYamlString,
  serializeFrontmatter,
  validateRuleFrontmatter,
} from '../lib/frontmatter.mjs';

test('parseFrontmatter parses scalars, quoted strings, block lists, inline lists, and body', () => {
  const doc = [
    '---',
    'description: "API rules: validation & errors"',
    'mode: glob',
    'priority: 20',
    'harnesses: [claude, codex, antigravity]',
    'paths:',
    '  - "src/api/**/*.ts"',
    '  - "src/api/**/*.tsx"',
    '---',
    '',
    '# API Standards',
    '',
    'Always validate inputs.',
  ].join('\n');

  const parsed = parseFrontmatter(doc);
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.hadBom, false);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.data.description, 'API rules: validation & errors');
  assert.equal(parsed.data.mode, 'glob');
  assert.equal(parsed.data.priority, 20);
  assert.deepEqual(parsed.data.harnesses, ['claude', 'codex', 'antigravity']);
  assert.deepEqual(parsed.data.paths, ['src/api/**/*.ts', 'src/api/**/*.tsx']);
  assert.equal(parsed.body, '# API Standards\n\nAlways validate inputs.');
});

test('parseFrontmatter flags unquoted leading asterisk and detects UTF-8 BOM', () => {
  const doc = '\uFEFF---\nmode: glob\nglobs: *.ts\n---\nBody\n';
  const parsed = parseFrontmatter(doc);
  assert.equal(parsed.hadBom, true);
  assert.ok(parsed.errors.some((e) => e.includes("starting with '*'")));
});

test('serializeFrontmatter quotes colons, asterisks, and braces safely and round-trips', () => {
  const fm = serializeFrontmatter(
    {
      description: 'Rule: handle * and {braces}',
      mode: 'glob',
      paths: ['*.ts', 'src/**/*.{ts,tsx}'],
    },
    { keyOrder: ['description', 'mode', 'paths'], alwaysQuoteKeys: new Set(['description', 'paths']) },
  );
  const parsed = parseFrontmatter(`${fm}\nBody text\n`);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.data.description, 'Rule: handle * and {braces}');
  assert.deepEqual(parsed.data.paths, ['*.ts', 'src/**/*.{ts,tsx}']);
  assert.equal(quoteYamlString('*.ts'), '"*.ts"');
});

test('validateRuleFrontmatter enforces required fields per mode and rejects unknown keys', () => {
  const badGlob = validateRuleFrontmatter({ mode: 'glob' }, '.rules/a.md');
  assert.ok(badGlob.errors.some((e) => e.includes('requires a non-empty "paths" list')));

  const badOnDemand = validateRuleFrontmatter({ mode: 'on-demand' }, '.rules/b.md');
  assert.ok(badOnDemand.errors.some((e) => e.includes('requires a non-empty "description"')));

  const unknownKey = validateRuleFrontmatter({ mode: 'always', trigger: 'always_on' }, '.rules/c.md');
  assert.ok(unknownKey.errors.some((e) => e.includes('unknown frontmatter key "trigger"')));

  const valid = validateRuleFrontmatter(
    { mode: 'glob', description: 'API', paths: ['src/**/*.ts'], harnesses: ['claude', 'antigravity'] },
    '.rules/d.md',
  );
  assert.deepEqual(valid.errors, []);
  assert.deepEqual(valid.warnings, []);
});
