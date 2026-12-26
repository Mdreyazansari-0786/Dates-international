#!/usr/bin/env node
// Builds the website for Hostinger and packs it into hostinger-site.zip, ready to upload to public_html.
//
//   npm run build:hostinger
//
// The backend (orders, payments, shipping, emails) stays on Firebase (Blaze plan). This package holds the website
// files plus .htaccess (page addresses, HTTPS, security headers, caching) and fn.php, which passes product pages,
// the sitemap, robots.txt and unsubscribe links to the backend.
//
// Before building it checks the settings that must be right for a public site, and stops if one is wrong.
// Options (for testing on this computer only): --allow-test, --backend-url <url>, --skip-build
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
const allowTest = flag('--allow-test');
const outDir = path.join(root, 'hostinger-site');
const zipFile = path.join(root, 'hostinger-site.zip');
const rel = (p) => path.relative(root, p) || '.';

let problems = 0;
const ok = (m) => console.log(`  ✓ ${m}`);
const warn = (m) => console.log(`  ! ${m}`);
const fail = (m) => { problems++; console.log(`  ✗ ${m}`); };

// ---- 1. Settings the browser gets (frontend/.env.production.local, then frontend/.env.local)
console.log('\nChecking the website settings');
const requireFrontend = createRequire(path.join(root, 'frontend/package.json'));
const { loadEnv } = await import(pathToFileURL(requireFrontend.resolve('vite')).href);
const fe = loadEnv('production', path.join(root, 'frontend'), 'VITE_');
const projectId = fe.VITE_FIREBASE_PROJECT_ID ?? '';
const siteUrl = (fe.VITE_SITE_URL ?? '').replace(/\/$/, '');
const region = fe.VITE_FUNCTIONS_REGION || 'asia-south1';

if (fe.VITE_USE_EMULATORS === 'true') (allowTest ? warn : fail)('VITE_USE_EMULATORS is true: the site would use the test emulators. Set VITE_USE_EMULATORS=false.');
else ok('Uses your real Firebase project (not the emulators)');
if (fe.VITE_LOCAL_BACKEND === 'true') (allowTest ? warn : fail)('VITE_LOCAL_BACKEND is true: checkout would look for the backend on the visitor\'s own computer. Put VITE_LOCAL_BACKEND=false in frontend/.env.production.local.');
else ok('Uses the backend on Firebase (not npm run backend:local)');
if (!projectId || /your-project-id/.test(projectId)) fail('VITE_FIREBASE_PROJECT_ID is empty. Copy the web app config into frontend/.env.local (backend/README.md, step 1.5).');
else if (projectId.startsWith('demo-') && !allowTest) fail(`VITE_FIREBASE_PROJECT_ID is ${projectId}, the test project.`);
else ok(`Firebase project: ${projectId}`);
if (!/^https:\/\/[^/]+$/.test(siteUrl)) (allowTest ? warn : fail)(`VITE_SITE_URL is "${siteUrl || '(empty)'}". Put your address in frontend/.env.production.local, like VITE_SITE_URL=https://www.yourshop.in`);
else ok(`Website address: ${siteUrl}`);
const firebaseKeys = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_APP_ID'];
const missingKeys = firebaseKeys.filter((k) => !fe[k]);
if (missingKeys.length && !allowTest) fail(`Missing in the frontend settings: ${missingKeys.join(', ')} (Firebase console → Project settings → Your apps).`);
for (const [k, v] of Object.entries(fe)) {
  if (/SECRET|PASSWORD|PRIVATE|API_KEY_SECRET/i.test(k) || /-----BEGIN|sk_live|rzp_live_\w+:|key_secret/i.test(v)) fail(`${k} looks like a secret. Never put secrets in VITE_ settings: every visitor can read them.`);
}

// ---- 2. Backend settings that must match (backend/functions/.env.<project>)
console.log('\nChecking the backend settings');
const envFile = path.join(root, `backend/functions/.env.${projectId}`);
const be = {};
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) be[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  const beSite = (be.SITE_URL ?? '').replace(/\/$/, '');
  if (beSite !== siteUrl) (allowTest ? warn : fail)(`SITE_URL in ${rel(envFile)} is "${beSite || '(empty)'}" but the website address is "${siteUrl}". Make them the same, then deploy the functions again.`);
  else ok('SITE_URL matches the website address');
  if (be.MOCK_SHIPROCKET_BASE) warn(`${rel(envFile)} still has MOCK_SHIPROCKET_BASE. The deployed backend ignores it, but remove it to avoid confusion.`);
  if (!be.RAZORPAY_KEY_ID) warn('RAZORPAY_KEY_ID is empty: checkout offers Cash on Delivery only.');
  else ok(`Razorpay key: ${be.RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'LIVE (real money)' : 'test mode (no real money)'}`);
  if ((be.EMAIL_PROVIDER || 'log') === 'log') warn('EMAIL_PROVIDER is log: customers get no emails or invoices (docs/EMAIL_AND_INVOICES.md).');
  else ok(`Emails sent with ${be.EMAIL_PROVIDER}`);
} else if (!allowTest) {
  warn(`${rel(envFile)} not found. The backend settings must be set before deploying the functions (backend/README.md, step 1.6).`);
}

if (problems) {
  console.log(`\n${problems} setting(s) must be fixed first. Nothing was built.\n`);
  process.exit(1);
}

// ---- 3. Build (backend bundle + website)
if (!flag('--skip-build')) {
  console.log('\nBuilding the website (npm run build)…');
  const r = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) { console.error('\nThe build failed (see above). Nothing was packed.\n'); process.exit(1); }
}
const dist = path.join(root, 'frontend/dist');
if (!existsSync(path.join(dist, 'index.html'))) { console.error('frontend/dist/index.html not found: run without --skip-build.'); process.exit(1); }

// The built website must not contain a secret: no private key, and none of the values in your secrets file.
const secretsFile = path.join(root, 'backend/functions/.secret.local');
const secretValues = existsSync(secretsFile)
  ? readFileSync(secretsFile, 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*[A-Z0-9_]+\s*=\s*"?(.*?)"?\s*$/)?.[1] ?? '')
    .filter((v) => v.length >= 8 && !/^(emulator_|mock)/.test(v))
  : [];
const builtFiles = [];
const collect = (dir) => { for (const n of readdirSync(dir)) { const f = path.join(dir, n); if (statSync(f).isDirectory()) collect(f); else if (/\.(js|html|css|json|txt)$/.test(n)) builtFiles.push(f); } };
collect(dist);
for (const f of builtFiles) {
  const text = readFileSync(f, 'utf8');
  if (/-----BEGIN [A-Z ]*PRIVATE KEY|"private_key"\s*:/.test(text) || secretValues.some((v) => text.includes(v))) {
    console.error(`\n✗ ${rel(f)} contains a secret. Nothing was packed. Remove it from the VITE_ settings and build again.\n`);
    process.exit(1);
  }
}
ok(`No secrets in the website files (checked ${builtFiles.length} files${secretValues.length ? ` against ${secretValues.length} values in your secrets file` : ''})`);

// ---- 4. Package: website files + .htaccess + fn.php
const backendUrl = (opt('--backend-url') ?? `https://${region}-${projectId}.cloudfunctions.net`).replace(/\/$/, '');
if (!/^https:\/\//.test(backendUrl) && !allowTest) { console.error('The backend address must start with https://'); process.exit(1); }
rmSync(outDir, { recursive: true, force: true });
cpSync(dist, outDir, { recursive: true });
const tpl = (name) => readFileSync(path.join(root, 'scripts/hostinger', name), 'utf8');
// One address for Google: send yourshop.in to www.yourshop.in (or the other way round, to match VITE_SITE_URL).
// Other names, such as Hostinger's temporary preview address, are left alone.
const siteHost = /^https:\/\/([a-z0-9.-]+)$/i.exec(siteUrl)?.[1]?.toLowerCase();
const otherHost = siteHost && (siteHost.startsWith('www.') ? siteHost.slice(4) : `www.${siteHost}`);
const canonical = siteHost
  ? `  # Use one address: ${otherHost} -> ${siteHost}\n  RewriteCond %{HTTP_HOST} ^${otherHost.replace(/\./g, '\\.')}$ [NC]\n  RewriteRule ^ https://${siteHost}%{REQUEST_URI} [L,R=301]`
  : '  # (no address redirect: VITE_SITE_URL is not an https:// address)';
writeFileSync(path.join(outDir, '.htaccess'), tpl('htaccess.txt').replace('__CANONICAL_HOST__', canonical));
writeFileSync(path.join(outDir, 'fn.php'), tpl('fn.php.txt').replace('__BACKEND_URL__', backendUrl.replace(/'/g, '')));
if (existsSync(path.join(outDir, 'assets'))) writeFileSync(path.join(outDir, 'assets/.htaccess'), tpl('assets.htaccess.txt'));
if (existsSync(path.join(outDir, 'images'))) writeFileSync(path.join(outDir, 'images/.htaccess'), tpl('images.htaccess.txt'));

// ---- 5. Zip (no extra tools needed; Hostinger's File Manager can extract it)
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files.push(full);
  }
};
walk(outDir);
writeFileSync(zipFile, makeZip(files.map((f) => ({ name: path.relative(outDir, f).split(path.sep).join('/'), data: readFileSync(f) }))));
const mb = (statSync(zipFile).size / 1048576).toFixed(1);
console.log(`\n✓ ${rel(zipFile)} is ready (${files.length} files, ${mb} MB). Its backend address: ${backendUrl}`);
console.log('  Upload it to public_html in Hostinger → File Manager and extract it there (docs/HOSTING_GUIDE.md, part 7).\n');

function makeZip(entries) {
  const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc32 = zlib.crc32 ?? ((buf) => { let c = -1; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; });
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const crc = crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(stored ? 0 : 8, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x0314, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(stored ? 0 : 8, 10); central.writeUInt16LE(dosTime, 12); central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(((0o100644 << 16) >>> 0), 38); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}
