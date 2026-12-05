// One-time local setup: creates git-ignored local config files from their committed examples.
// Never overwrites an existing file. The values created here are emulator-only test values.
//
// It also carries local files over from the old folder layout (web/ and functions/ became frontend/ and
// backend/functions/). git does not move ignored files, so after pulling the new layout your .env.local and
// .secret.local would otherwise stay behind in the old folders.
import { copyFileSync, existsSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';

const moves = [
  ['web/.env.local', 'frontend/.env.local'],
  ['functions/.secret.local', 'backend/functions/.secret.local'],
  ['functions/.env.local', 'backend/functions/.env.local'],
];
for (const [from, to] of moves) {
  if (!existsSync(from)) continue;
  if (existsSync(to)) { console.log(`skip    ${from} (${to} already exists; compare them and delete the old one)`); continue; }
  renameSync(from, to);
  console.log(`moved   ${from} → ${to}`);
}
// Old per-project parameter files (functions/.env.<project-id>)
if (existsSync('functions')) {
  for (const f of readdirSync('functions')) {
    if (!f.startsWith('.env.')) continue;
    const to = path.join('backend/functions', f);
    if (existsSync(to)) continue;
    renameSync(path.join('functions', f), to);
    console.log(`moved   functions/${f} → ${to}`);
  }
}

const pairs = [
  ['backend/functions/secret.local.example', 'backend/functions/.secret.local'],
  ['frontend/.env.example', 'frontend/.env.local'],
];
for (const [from, to] of pairs) {
  if (!existsSync(from)) continue;
  if (existsSync(to)) { console.log(`keep    ${to}`); continue; }
  copyFileSync(from, to);
  console.log(`created ${to} (from ${from})`);
}

// Report what is left in the old folders (they are no longer used once the files above have moved).
for (const dir of ['web', 'functions']) {
  if (!existsSync(dir)) continue;
  const left = readdirSync(dir).filter((f) => !['node_modules', 'dist', 'lib', 'tsconfig.tsbuildinfo'].includes(f));
  if (left.length) console.log(`note    ${dir}/ still holds ${left.join(', ')}; it is no longer used (the code now lives in ${dir === 'web' ? 'frontend/' : 'backend/functions/'})`);
  else console.log(`note    ${dir}/ only holds old build output or packages and can be deleted`);
}
