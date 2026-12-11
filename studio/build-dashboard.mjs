#!/usr/bin/env node
// Bundles studio/main.ts + Atomic Design layers + @modelcontextprotocol/ext-apps + studio/styles.css
// into a single self-contained CSP-safe HTML file at assets/dashboard.html.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function resolveEsbuild() {
  const candidates = [
    ROOT,
    path.join(ROOT, 'studio'),
    path.join(ROOT, 'site'),
    '/Users/ryan/GitHub/ryanhelms/harness-spi',
    '/Users/ryan/GitHub/ryanhelms/worktrees',
  ];
  for (const base of candidates) {
    try {
      const resolved = require.resolve('esbuild', { paths: [base] });
      return { esbuildPath: resolved, nodePaths: [path.join(base, 'node_modules')] };
    } catch {
      // continue
    }
  }
  throw new Error('esbuild not found. Install esbuild + @modelcontextprotocol/ext-apps in studio/node_modules.');
}

export async function buildRulebookDashboard() {
  const { esbuildPath, nodePaths } = resolveEsbuild();
  const esbuild = await import(esbuildPath);
  const css = fs.readFileSync(path.join(ROOT, 'studio', 'styles.css'), 'utf8');

  const bundled = await esbuild.build({
    entryPoints: [path.join(ROOT, 'studio', 'main.ts')],
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    platform: 'browser',
    target: ['es2022'],
    nodePaths,
  });

  const js = bundled.outputFiles[0]?.text ?? '';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Rulebook Network Dashboard</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${js.replace(/<\/script>/gi, '<\\/script>')}</script>
</body>
</html>
`;

  const outPath = path.join(ROOT, 'assets', 'dashboard.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  return {
    ok: true,
    outPath,
    bytes: Buffer.byteLength(html, 'utf8'),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = await buildRulebookDashboard();
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
}
