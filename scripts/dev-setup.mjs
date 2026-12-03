// One-time local setup: creates git-ignored local config files from their committed examples.
// Never overwrites an existing file. The values created here are emulator-only test values.
import { copyFileSync, existsSync } from 'node:fs';

const pairs = [
  ['functions/secret.local.example', 'functions/.secret.local'],
  ['web/.env.example', 'web/.env.local'],
];
for (const [from, to] of pairs) {
  if (!existsSync(from)) continue;
  if (existsSync(to)) { console.log(`keep    ${to}`); continue; }
  copyFileSync(from, to);
  console.log(`created ${to} (from ${from})`);
}
