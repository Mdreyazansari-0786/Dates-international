// npm run deploy:rules — deploys the Firestore security rules and indexes. Works on the free Spark plan.
//
// The one Firestore setting Spark refuses is a TTL policy (automatic deletion of expired documents needs
// billing). backend/firestore.indexes.json has one, on rateLimits.expiresAt, to clean up old rate-limit counters.
// This script deploys everything else; a full `firebase deploy` on the Blaze plan includes the TTL policy too.
// Without it nothing breaks: expired counters are simply left in the database (each is a few bytes).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const pi = args.indexOf('--project');
const projectArgs = pi >= 0 && args[pi + 1] ? ['--project', args[pi + 1]] : [];
if (projectArgs.length && !/^[a-z0-9-]{4,40}$/.test(projectArgs[1])) { console.error(`"${projectArgs[1]}" is not a valid Firebase project id.`); process.exit(1); }
const withTtl = args.includes('--with-ttl'); // Blaze plan: deploy the TTL policy as well

const tmpConfig = 'firebase.firestore-deploy.tmp.json';
let configArgs = [];
if (!withTtl) {
  const indexes = JSON.parse(readFileSync(path.join(root, 'backend/firestore.indexes.json'), 'utf8'));
  const ttl = (indexes.fieldOverrides ?? []).filter((f) => f.ttl);
  indexes.fieldOverrides = (indexes.fieldOverrides ?? []).filter((f) => !f.ttl);
  mkdirSync(path.join(root, '.firebase'), { recursive: true });
  writeFileSync(path.join(root, '.firebase/firestore.indexes.no-ttl.json'), JSON.stringify(indexes, null, 2));
  writeFileSync(path.join(root, tmpConfig), JSON.stringify({
    firestore: { rules: 'backend/firestore.rules', indexes: '.firebase/firestore.indexes.no-ttl.json' },
  }, null, 2));
  configArgs = ['--config', tmpConfig];
  if (ttl.length) console.log(`Skipping the TTL clean-up on ${ttl.map((f) => `${f.collectionGroup}.${f.fieldPath}`).join(', ')} (needs the Blaze plan; nothing depends on it).\n`);
}

// Windows needs a shell to start npx; give it one command string (fixed words and a validated project id) so Node
// does not warn about unescaped arguments (DEP0190).
const argv = ['firebase', 'deploy', '--only', 'firestore', ...configArgs, ...projectArgs];
const child = process.platform === 'win32'
  ? spawn(['npx', ...argv].join(' '), { cwd: root, stdio: 'inherit', shell: true })
  : spawn('npx', argv, { cwd: root, stdio: 'inherit' });
const code = await new Promise((resolve) => child.on('exit', (c) => resolve(c ?? 1)));
rmSync(path.join(root, tmpConfig), { force: true });
process.exit(code);
