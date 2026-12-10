import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeClaudePaths,
  expandBraces,
  fromCommaGlobs,
  toAntigravityGlobs,
  validateGlobSyntax,
} from '../lib/globs.mjs';

test('expandBraces expands nested and sequential brace groups', () => {
  const res = expandBraces('src/{api,web}/**/*.{ts,tsx}');
  assert.equal(res.exceededBudget, false);
  assert.equal(res.hasBraces, true);
  assert.deepEqual(res.patterns, [
    'src/api/**/*.ts',
    'src/api/**/*.tsx',
    'src/web/**/*.ts',
    'src/web/**/*.tsx',
  ]);
});

test('analyzeClaudePaths enforces Claude 1,000-pattern combined brace expansion budget', () => {
  const overBudget = analyzeClaudePaths(['{a,b,c,d,e,f,g,h,i,j}/{a,b,c,d,e,f,g,h,i,j}/{a,b,c,d,e,f,g,h,i,j,k}/*.ts']);
  assert.equal(overBudget.exceededBudget, true);
  assert.ok(overBudget.errors.some((e) => e.includes('1000 patterns')));

  const ok = analyzeClaudePaths(['src/**/*.{ts,tsx}', 'lib/**/*.mjs']);
  assert.equal(ok.exceededBudget, false);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.braceExpandedPatterns, 2);
});

test('validateGlobSyntax flags unclosed bracket classes and allows escaped literal brackets', () => {
  const bad = validateGlobSyntax('photos [2024/**');
  assert.ok(bad.errors.some((e) => e.includes("Unclosed '['")));

  const escaped = validateGlobSyntax('photos \\[2024/**');
  assert.deepEqual(escaped.errors, []);
});

test('toAntigravityGlobs expands braces, prefixes workspace-relative dirs with **/, and keeps bare filenames', () => {
  const res = toAntigravityGlobs(['src/api/**/*.{ts,tsx}', '*.py', '**/already/**/*.go', '/*.md']);
  assert.deepEqual(res.errors, []);
  assert.equal(
    res.globsString,
    '**/src/api/**/*.ts, **/src/api/**/*.tsx, *.py, **/already/**/*.go, **/*.md',
  );
  assert.ok(res.warnings.some((w) => w.includes('Root-anchored Claude glob')));
});

test('fromCommaGlobs parses comma strings, preserves brace groups, and strips leading **/ on multi-segment paths', () => {
  const paths = fromCommaGlobs('**/src/api/**/*.{ts,tsx}, *.py', {
    stripLeadingGlobstar: true,
  });
  assert.deepEqual(paths, ['src/api/**/*.{ts,tsx}', '*.py']);
});
