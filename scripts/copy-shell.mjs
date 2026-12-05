// After the frontend is built, copy its index.html into the backend functions bundle so the seoProduct /
// sitemap functions can server-render meta tags into the real SPA shell.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const src = 'frontend/dist/index.html';
if (!existsSync(src)) {
  console.error(`copy-shell: ${src} not found — build the frontend first.`);
  process.exit(1);
}
mkdirSync('backend/functions/lib', { recursive: true });
copyFileSync(src, 'backend/functions/lib/shell.html');
console.log('copy-shell: frontend/dist/index.html → backend/functions/lib/shell.html');
