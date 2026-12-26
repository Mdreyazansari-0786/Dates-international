// Spark plan: runs the DATES backend (all Cloud Functions) on this computer against your real Firebase project.
//
//   npm run backend:local                      # project from `firebase use` (.firebaserc)
//   npm run backend:local -- --project <id>    # or name it
//
// What runs where:
//   - Firebase Authentication and Cloud Firestore: your real project (free on the Spark plan).
//   - Cloud Functions (orders, payments, shipping, reviews, support): the Functions emulator on this computer,
//     at http://127.0.0.1:5001. Spark cannot deploy functions; the frontend calls them here when
//     frontend/.env.local has VITE_LOCAL_BACKEND=true.
//   - Razorpay: the real Razorpay API in Test Mode (rzp_test_ keys only; this script refuses live keys).
//   - Shiprocket: the dummy API from backend/scripts/mock-gateways.mjs on http://127.0.0.1:7072, or your real account
//     once MOCK_SHIPROCKET_BASE is removed from backend/functions/.env.<project-id> (tracking is then polled, not pushed).
//
// Limits of this setup (see backend/README.md): Firestore triggers and scheduled jobs do not run, file uploads
// need Cloud Storage (Blaze plan), and checkout only works on this computer while this script is running.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseHint, functionsLoadProblem, pingDatabase } from './backend-doctor.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const functionsDir = path.join(root, 'backend/functions');
const rel = (p) => path.relative(root, p).split(path.sep).join('/');

const fail = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1); };
const warn = (msg) => console.warn(`! ${msg}`);
const ok = (msg) => console.log(`✓ ${msg}`);

function parseEnv(file) {
  if (!existsSync(file)) return null;
  return Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/)
    .filter((l) => /^\s*[A-Z0-9_]+\s*=/.test(l))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, '$2')];
    }));
}

// 1. Which project?
const args = process.argv.slice(2);
const pi = args.indexOf('--project');
let projectId = pi >= 0 ? args[pi + 1] : '';
if (!projectId && existsSync(path.join(root, '.firebaserc'))) {
  try { projectId = JSON.parse(readFileSync(path.join(root, '.firebaserc'), 'utf8')).projects?.default ?? ''; } catch { /* ignore */ }
}
if (!projectId) fail('No Firebase project selected. Run `npx firebase use --add` once (pick your project, alias "default"), or pass --project <your-project-id>.');
if (!/^[a-z0-9-]{4,40}$/.test(projectId)) fail(`"${projectId}" is not a valid Firebase project id.`);
if (projectId.startsWith('demo-')) fail(`"${projectId}" is the offline demo project. Use \`npm run emulators\` for that; this script is for your real project.`);
ok(`Firebase project: ${projectId} (real Auth + Firestore)`);

// 2. Backend parameters (non-secret): backend/functions/.env.<project-id>
const envFile = path.join(functionsDir, `.env.${projectId}`);
const params = parseEnv(envFile);
if (!params) fail(`Missing ${rel(envFile)}.\n  Copy backend/functions/env.spark.example to ${rel(envFile)} and fill in your Razorpay Test Mode key id.`);
const keyId = params.RAZORPAY_KEY_ID ?? '';
if (keyId.startsWith('rzp_live_')) fail(`${rel(envFile)} has a LIVE Razorpay key. This local setup is for Test Mode only: use the rzp_test_ key.`);
if (!keyId.startsWith('rzp_test_') || keyId === 'rzp_test_emulator') warn(`RAZORPAY_KEY_ID in ${rel(envFile)} is not a Razorpay Test Mode key yet. Prepaid checkout will be unavailable until you add it (Cash on Delivery still works if enabled).`);
else ok(`Razorpay: Test Mode key ${keyId.slice(0, 13)}…`);
const shiprocketDummy = Boolean(params.MOCK_SHIPROCKET_BASE);
if (shiprocketDummy) ok(`Shiprocket: dummy API at ${params.MOCK_SHIPROCKET_BASE} (no real couriers; remove that line from ${rel(envFile)} to use your real account)`);

// 3. Secrets (never committed): backend/functions/.secret.local
const secretsFile = path.join(functionsDir, '.secret.local');
const secrets = parseEnv(secretsFile);
if (!secrets) fail(`Missing ${rel(secretsFile)}. Run \`npm run setup\`, then put your Razorpay Test Mode key secret in it.`);
if (!secrets.RAZORPAY_KEY_SECRET || secrets.RAZORPAY_KEY_SECRET === 'emulator_key_secret') {
  if (keyId.startsWith('rzp_test_') && keyId !== 'rzp_test_emulator') warn(`RAZORPAY_KEY_SECRET in ${rel(secretsFile)} is still the placeholder. Razorpay will reject payments until you paste your Test Mode key secret there (in the file, never in chat or in the frontend).`);
} else ok(`Razorpay key secret: set in ${rel(secretsFile)} (value not shown)`);

// Real Shiprocket: the API user's login goes in .secret.local (the dummy accepts the placeholder values).
const DUMMY_SR_EMAIL = 'mock@dates.example';
const realShiprocket = !shiprocketDummy;
if (realShiprocket) {
  const srEmail = secrets.SHIPROCKET_EMAIL ?? '';
  const srPass = secrets.SHIPROCKET_PASSWORD ?? '';
  if (!srEmail || !srPass) warn(`Shiprocket: real account selected, but SHIPROCKET_EMAIL or SHIPROCKET_PASSWORD is empty in ${rel(secretsFile)}. The PIN-code check and shipments stay off until you add your API user's login there.`);
  else if (srEmail === DUMMY_SR_EMAIL || srPass === 'mock-password') warn(`Shiprocket: real account selected, but ${rel(secretsFile)} still has the dummy login (${DUMMY_SR_EMAIL}). Put your Shiprocket API user's email and password there (backend/README.md, Phase 4).`);
  else ok(`Shiprocket: real account, API user ${srEmail} (password not shown). Pickup address: "${params.SHIPROCKET_PICKUP_LOCATION || 'Ludhiana Warehouse'}", PIN ${params.SHIPROCKET_PICKUP_PINCODE || '141008'}`);
}

// Email (order updates and the tax invoice PDF): Gmail needs the address in .env.<project> and an App Password in .secret.local.
const emailProvider = params.EMAIL_PROVIDER || 'log';
if (emailProvider === 'smtp') {
  const user = params.SMTP_USER ?? '';
  const pass = (secrets.EMAIL_API_KEY ?? '').replace(/\s+/g, '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user)) warn(`Email: EMAIL_PROVIDER=smtp, but SMTP_USER in ${rel(envFile)} is not an email address. Put the Gmail address that sends the emails there.`);
  else if (!pass) warn(`Email: EMAIL_PROVIDER=smtp, but EMAIL_API_KEY in ${rel(secretsFile)} is empty. Put the 16-letter Gmail App Password there (docs/EMAIL_AND_INVOICES.md); emails are not sent until then.`);
  else if (/@gmail\.com$/i.test(user) && pass.length !== 16) warn(`Email: the EMAIL_API_KEY in ${rel(secretsFile)} is not 16 letters long. Gmail needs an App Password (Google Account → Security → App passwords), not your normal password.`);
  else ok(`Email: sent through ${params.SMTP_HOST || 'smtp.gmail.com'} as ${user} (password not shown). Order emails and invoice PDFs go out about a minute after each change.`);
} else if (emailProvider === 'resend') {
  ok(`Email: Resend${secrets.EMAIL_API_KEY ? '' : ` (EMAIL_API_KEY is empty in ${rel(secretsFile)}, so nothing is sent yet)`}`);
} else {
  ok(`Email: not sent (EMAIL_PROVIDER=log). To email customers their order updates and tax invoice PDF from Gmail, see docs/EMAIL_AND_INVOICES.md.`);
}

// 4. Google credentials for the functions to reach your Firestore and Auth
const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (gac) {
  if (!existsSync(gac)) fail(`GOOGLE_APPLICATION_CREDENTIALS points to ${gac}, which does not exist.`);
  if (path.resolve(gac).startsWith(root + path.sep)) warn('Your service-account key is inside the project folder. Move it outside the repository so it can never be committed.');
  try {
    const sa = JSON.parse(readFileSync(gac, 'utf8'));
    if (sa.project_id && sa.project_id !== projectId) fail(`The service-account key is for project "${sa.project_id}", not "${projectId}".`);
  } catch (e) { if (e instanceof SyntaxError) fail(`${gac} is not a JSON key file.`); }
  ok('Google credentials: service-account key from GOOGLE_APPLICATION_CREDENTIALS');
} else {
  warn('GOOGLE_APPLICATION_CREDENTIALS is not set, so the functions will try your `firebase login` account. The self-test after start-up shows whether that works. The dependable choice is your service-account key: set GOOGLE_APPLICATION_CREDENTIALS in this terminal before starting (backend/README.md, step 1.7).');
}

// 5. Build, start the Shiprocket dummy, start the Functions emulator
// Windows needs a shell to start npm/npx; give it one command string (every argument here is a fixed word or the
// validated project id) so Node does not warn about unescaped arguments (DEP0190).
const run = (cmd, argv, opts = {}) => (process.platform === 'win32'
  ? spawn([cmd, ...argv].join(' '), { cwd: root, stdio: 'inherit', shell: true, ...opts })
  : spawn(cmd, argv, { cwd: root, stdio: 'inherit', ...opts }));
const exitCode = (child) => new Promise((resolve) => child.on('exit', (code) => resolve(code ?? 1)));

console.log('\n→ Building the functions…');
if (await exitCode(run('npm', ['--prefix', 'backend/functions', 'run', 'build'])) !== 0) fail('The functions did not build. Run `npm run install:all` first if this is a fresh checkout.');

const children = [];
if (shiprocketDummy) {
  console.log('→ Starting the dummy Shiprocket API (and Razorpay simulator, unused here) on 127.0.0.1…');
  children.push(run('node', ['backend/scripts/mock-gateways.mjs'], {
    env: { ...process.env, FUNCTIONS_BASE: `http://127.0.0.1:5001/${projectId}/asia-south1` },
  }));
}

console.log(`→ Starting the backend for ${projectId} (Functions emulator on http://127.0.0.1:5001)…`);
console.log('  Firebase warns that calls "will affect production": that is expected here — the functions read and write your real Firestore.\n');
// Before serving, the emulator runs the functions' code once to list them, and gives up after 10 s. A slow first start
// (antivirus scanning node_modules) can take longer, and then NO function loads: every call fails with "internal [0]".
// Allow 2 minutes. Its output is passed through unchanged and watched for that failure, so it can be explained.
const emulator = run('npx', ['firebase', 'emulators:start', '--only', 'functions', '--project', projectId], {
  stdio: ['inherit', 'pipe', 'pipe'],
  env: { ...process.env, FUNCTIONS_DISCOVERY_TIMEOUT: process.env.FUNCTIONS_DISCOVERY_TIMEOUT || '120', FORCE_COLOR: process.env.FORCE_COLOR ?? '1' },
});
children.push(emulator);
const recent = []; // last lines of output, for the explanation below
let loadError = null;
const watch = (out) => {
  let partial = '';
  return (chunk) => {
    out.write(chunk);
    const lines = (partial + chunk.toString('utf8')).split(/\r?\n/);
    partial = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.replace(/\x1b\[[0-9;]*m/g, '');
      recent.push(line);
      if (recent.length > 60) recent.shift();
      const m = /Failed to load function definition from source: (.*)$/.exec(line);
      if (m) loadError = m[1];
    }
  };
};
emulator.stdout.on('data', watch(process.stdout));
emulator.stderr.on('data', watch(process.stderr));
void selfTest();

/** Explains a failed load of the functions' code, with the error the code threw (printed by the emulator just before). */
function explainLoadError() {
  const isError = (l) => /^\s*(Uncaught )?[A-Za-z]*Error\b[:\s[]/.test(l) && !/FirebaseError|Error when trying to check port|Warning/.test(l);
  const at = recent.findLastIndex(isError);
  const details = at < 0 ? [] : [recent[at], ...recent.slice(at + 1, at + 4).filter((l) => /^\s+at /.test(l))];
  const nodeLine = recent.find((l) => /Using node@\S+ from host/.test(l));
  console.log('\n✖ Self-test FAILED: the backend started, but none of its functions loaded.');
  console.log('  Every call fails until this is fixed: checkout and the admin Dashboard show "internal [0]".');
  console.log(`  Firebase said: ${loadError}`);
  if (details.length) console.log(`  The error in the code:\n${details.map((d) => `    ${d.trim().slice(0, 300)}`).join('\n')}`);
  if (nodeLine) console.log(`  (${nodeLine.replace(/^.*functions:\s*/, '').trim()} — this project is built for Node 22.)`);
  let hint = 'Send a screenshot of this message. If the error names a package or module, reinstalling usually fixes it: stop this (Ctrl+C), run npm run install:all, then npm run backend:local again.';
  if (/Timeout after/i.test(loadError)) hint = 'Loading the code took more than 2 minutes. Add the project folder to your antivirus exclusions (or pause real-time scanning while testing), close other heavy programs, then restart npm run backend:local.';
  else if (/Cannot find module|MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND/i.test(details.join(' '))) hint = 'A package is missing. Stop this (Ctrl+C), run npm run install:all, then npm run backend:local again.';
  console.log(`  → ${hint}\n`);
}

// Once the functions are up, read the database from inside the backend. A credentials or network problem otherwise
// only shows up later, as checkout or the admin Dashboard waiting 60 s and failing ("internal [0]", "deadline-exceeded").
async function selfTest() {
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    if (emulator.exitCode !== null) return;
    if (loadError) { explainLoadError(); return; }
    const r = await pingDatabase(projectId, 30_000);
    if (!r.reachable || r.status === 404) {
      // Up and answering, but without this function: an old build is not possible here (it was just built), so the
      // list is still loading. If the emulator never prints a load error, the 4-minute limit below reports it.
      if (r.status === 404 && functionsLoadProblem(r)?.kind === 'old') { console.log(`\n! Self-test: ${functionsLoadProblem(r).hint}\n`); return; }
      continue;
    }
    const who = r.credentials === 'service-account-key' ? 'your service-account key' : r.credentials === 'firebase-login' ? 'your firebase login' : 'no credentials';
    if (r.ok) {
      console.log(`\n✓ Self-test passed: the backend read your Firestore in ${r.ms} ms using ${who}.${r.settingsFound ? '' : ' (No store settings yet: run npm run seed.)'}`);
      console.log('  Checkout, payments, shipping and the admin Dashboard can use it. Keep this terminal open.');
      console.log('  Scheduled jobs run from here as on the live site: unpaid online orders are cancelled 30 minutes after they were placed (checked every 10 minutes) and courier tracking is refreshed every 3 hours.\n');
      startScheduledJobs();
      if (realShiprocket) await shiprocketCheck();
    } else {
      console.log(`\n✖ Self-test FAILED: the backend cannot use your Firestore (credentials: ${who}).`);
      console.log(`  ${r.error}`);
      console.log(`  → ${databaseHint(r)}`);
      console.log('  Until this is fixed, checkout and the admin Dashboard fail, usually as "internal [0]" or "deadline-exceeded".\n');
    }
    return;
  }
  if (loadError) { explainLoadError(); return; }
  console.log('\n✖ Self-test FAILED: the backend\'s functions did not load within 4 minutes, so checkout and the admin Dashboard will fail ("internal [0]").');
  console.log('  Scroll up in this terminal to the first red line (often "Failed to load function definition from source") and send a screenshot of it and the lines around it.\n');
}

// Real Shiprocket account: sign in once and confirm the pickup address, so a wrong login or nickname shows up now
// rather than as a failed PIN-code check or shipment later.
async function shiprocketCheck() {
  let r;
  try {
    const res = await fetch(`http://127.0.0.1:5001/${projectId}/asia-south1/devTools?job=shiprocket`, { signal: AbortSignal.timeout(60_000) });
    r = await res.json();
  } catch (e) {
    console.log(`! Shiprocket check did not run: ${e?.message ?? e}\n`);
    return;
  }
  const where = `"${r.pickup?.name}" (PIN ${r.pickup?.pincode})`;
  if (!r.configured) console.log('! Shiprocket: no login in backend/functions/.secret.local, so the PIN-code check and shipments are off.\n');
  else if (!r.signedIn) {
    console.log(`✖ Shiprocket: sign-in failed: ${r.error}`);
    console.log('  → Use the API user from Shiprocket → Settings → API (its own email, not your main Shiprocket login) in backend/functions/.secret.local, then restart.\n');
  } else if (r.found && r.pinMatches) {
    console.log(`✓ Shiprocket: signed in to your real account. Pickup address ${where} found${r.active ? '' : ' (Shiprocket does not mark it active: if shipments fail, verify its phone number in Shiprocket)'}.`);
    console.log('  Tracking updates cannot reach this computer, so they are fetched every 3 hours while this runs (or press "Refresh tracking" on an order).\n');
  } else {
    const names = (r.locations ?? []).map((l) => `"${l.name}" (${l.city} ${l.pincode})`).join(', ') || 'none';
    console.log(`✖ Shiprocket: signed in, but ${r.found ? `pickup ${where} has a different PIN code in Shiprocket` : `there is no pickup address named "${r.pickup?.name}"`}.`);
    console.log(`  Your pickup addresses in Shiprocket: ${names}.`);
    console.log(`  → Set SHIPROCKET_PICKUP_LOCATION (exact nickname) and SHIPROCKET_PICKUP_PINCODE in backend/functions/.env.${projectId}, then restart.\n`);
  }
}

// Scheduled functions do not run in the emulator. Run the two the store relies on, on the production schedule.
function startScheduledJobs() {
  const base = `http://127.0.0.1:5001/${projectId}/asia-south1/devTools`;
  const job = async (query, label) => {
    try {
      const res = await fetch(`${base}?${query}`, { signal: AbortSignal.timeout(120_000) });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) console.log(`! ${label} did not run (HTTP ${res.status}). Look above for a red error.`);
      else if (body.expired) console.log(`i ${label}: cancelled ${body.expired} unpaid online order(s) older than 30 minutes and released their stock.`);
    } catch (e) {
      if (emulator.exitCode === null) console.log(`! ${label} did not run: ${e?.message ?? e}`);
    }
  };
  const expire = () => job('job=expire', 'Unpaid-order clean-up');
  void expire();
  setInterval(expire, 10 * 60_000);
  // Order and refund emails (status updates, the new-order alert, the tax invoice PDF when an order ships): on Blaze,
  // Firestore triggers send them; here this checks every minute for orders and refunds changed since the backend started.
  const since = Date.now();
  setInterval(() => job(`job=notify&since=${since}`, 'Order emails'), 60_000);
  setInterval(() => job(`job=syncShipments&staleMs=${3 * 3600_000}`, 'Courier tracking refresh'), 3 * 3600_000);
}

const stop = () => { for (const c of children) if (!c.killed) c.kill('SIGINT'); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
const code = await exitCode(emulator);
stop();
process.exit(code);
