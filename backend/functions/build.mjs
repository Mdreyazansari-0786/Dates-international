// Bundles src/ (and the repo's shared/ folder) into lib/index.js. Runtime packages stay external and are
// installed from backend/functions/package.json on deploy.
import { build } from 'esbuild';
import { existsSync, copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('lib', { recursive: true });
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'lib/index.js',
  packages: 'external',
  sourcemap: true,
  logLevel: 'info',
});
// SPA shell for server-rendered SEO pages (present after `npm --prefix frontend run build`)
if (existsSync('../../frontend/dist/index.html')) copyFileSync('../../frontend/dist/index.html', 'lib/shell.html');
