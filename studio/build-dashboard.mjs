#!/usr/bin/env node
// Bundles studio/main.ts + Atomic Design layers + @modelcontextprotocol/ext-apps + studio/styles.css
// into a single self-contained HTML file at assets/dashboard.html. The page is dark first
// (data-theme="dark" on <html>). Its only outside request is the Helms font stylesheet, which the
// MCP App resource allows through _meta.ui.csp.resourceDomains (see lib/mcp.mjs).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function resolveEsbuild() {
  const candidates = [
    ...(process.env.STUDIO_DEPS_ROOT ? [process.env.STUDIO_DEPS_ROOT] : []),
    ROOT,
    path.join(ROOT, 'studio'),
    path.join(ROOT, 'site'),
    path.resolve(ROOT, '..', 'harness-spi'),
    path.resolve(ROOT, '..', 'worktrees'),
    path.join(os.homedir(), 'GitHub', 'ryanhelms', 'harness-spi'),
    path.join(os.homedir(), 'GitHub', 'ryanhelms', 'worktrees'),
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
  // The standalone browser tab shows the Rulebook mark. It is inlined so the page stays one file.
  const mark = fs.readFileSync(path.join(ROOT, 'assets', 'logo.svg'), 'utf8').replace(/\s*\n\s*/g, '');
  const icon = `data:image/svg+xml,${encodeURIComponent(mark)}`;
  const html = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark light" />
<title>Rulebook Network Dashboard</title>
<link rel="icon" type="image/svg+xml" href="${icon}" />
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
