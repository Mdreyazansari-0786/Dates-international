// After `web` is built, copy its index.html into the functions bundle so the seoProduct /
// sitemap functions can server-render meta tags into the real SPA shell.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const src = 'web/dist/index.html';
if (!existsSync(src)) {
  console.error(`copy-shell: ${src} not found — build the web app first.`);
  process.exit(1);
}
mkdirSync('functions/lib', { recursive: true });
copyFileSync(src, 'functions/lib/shell.html');
console.log('copy-shell: web/dist/index.html → functions/lib/shell.html');
