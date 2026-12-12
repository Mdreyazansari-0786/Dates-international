// npm run backend:doctor — checks the Spark-plan setup on this computer, layer by layer, while `npm run backend:local`
// is running in another terminal. It changes nothing except what the website itself would do (the courier check
// counts one request against the per-visitor rate limit).
//
//   npm run backend:doctor                      # project from `firebase use` (.firebaserc)
//   npm run backend:doctor -- --project <id>
//
// `npm run backend:local` also runs the database part of this check once the backend has started.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REGION = 'asia-south1';
const FUNCTIONS = 'http://127.0.0.1:5001';

function parseEnv(file) {
  if (!existsSync(file)) return null;
  return Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/)
    .filter((l) => /^\s*[A-Z0-9_]+\s*=/.test(l))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, '$2')]; }));
}

export function projectFromArgs(args = process.argv.slice(2)) {
  const pi = args.indexOf('--project');
  let id = pi >= 0 ? args[pi + 1] ?? '' : '';
  if (!id && existsSync(path.join(root, '.firebaserc'))) {
    try { id = JSON.parse(readFileSync(path.join(root, '.firebaserc'), 'utf8')).projects?.default ?? ''; } catch { /* ignore */ }
  }
  return id;
}

async function timed(url, init = {}, timeoutMs = 30_000) {
  const started = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { ok: true, status: res.status, headers: res.headers, json, text, ms: Date.now() - started };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError';
    return { ok: false, timedOut, error: timedOut ? `no answer within ${Math.round(timeoutMs / 1000)} s` : (e?.cause?.code || e?.message || String(e)), ms: Date.now() - started };
  }
}

/** What to do when the database check fails, by the credentials the backend is using. */
/**
 * The emulator answers 404 "Function … does not exist, valid functions are: …" when a function is missing.
 * An empty list means the backend started but loading the functions' code failed, so every call fails.
 */
export function functionsLoadProblem(r) {
  const m = /valid functions are:\s*(.*)$/s.exec(r?.status === 404 ? r.error ?? '' : '');
  if (!m) return null;
  if (!m[1].trim()) return { kind: 'none', hint: 'The backend started but none of its functions loaded, so every call fails (the website shows "internal [0]"). In the backend terminal, scroll up to the red line "Failed to load function definition from source" and the lines just above it: they give the reason. Restart npm run backend:local: it now prints this reason with a fix. (If it has only just started, wait for its self-test line first.)' };
  return { kind: 'old', hint: 'The backend is running an older build without this check. Stop it (Ctrl+C) and start npm run backend:local again: it rebuilds the functions first.' };
}

export function databaseHint(r) {
  const load = functionsLoadProblem(r);
  if (load) return load.hint;
  const cred = r?.credentials;
  if (cred === 'none') return 'The backend has no Google credentials. In the backend terminal set GOOGLE_APPLICATION_CREDENTIALS to your service-account key (backend/README.md, step 1.7), then restart npm run backend:local.';
  if (cred === 'firebase-login') return 'The backend is using your `firebase login` account. Its login may have expired: set GOOGLE_APPLICATION_CREDENTIALS to your service-account key in the backend terminal (backend/README.md, step 1.7) and restart npm run backend:local, or run `npx firebase login --reauth`.';
  if (/PERMISSION_DENIED|permission/i.test(r?.error ?? '')) return 'The key is not allowed to use this project\'s database. Download a new key from Project settings → Service accounts for this project.';
  if (/NOT_FOUND|database .* does not exist/i.test(r?.error ?? '')) return 'This project has no Firestore database yet. Create it (backend/README.md, step 1.3).';
  return 'Check that this computer can reach Google (firestore.googleapis.com): a VPN, proxy, firewall or antivirus web filter can block it. Then restart npm run backend:local.';
}

/** Database self-test inside the running backend (devTools?job=ping). */
export async function pingDatabase(projectId, timeoutMs = 30_000) {
  const r = await timed(`${FUNCTIONS}/${projectId}/${REGION}/devTools?job=ping`, {}, timeoutMs);
  if (!r.ok) return { reachable: false, error: r.error, ms: r.ms };
  if (!r.json) return { reachable: true, status: r.status, ok: false, error: `unexpected answer (HTTP ${r.status}): ${r.text.slice(0, 200)}`, ms: r.ms };
  return { reachable: true, status: r.status, ...r.json };
}

async function main() {
  const results = [];
  const pass = (name, detail) => { results.push(true); console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`); };
  const fail = (name, detail, hint) => { results.push(false); console.log(`✖ ${name}${detail ? ` — ${detail}` : ''}${hint ? `\n    → ${hint}` : ''}`); };
  const note = (msg) => console.log(`  ${msg}`);

  const projectId = projectFromArgs();
  if (!/^[a-z0-9-]{4,40}$/.test(projectId)) { console.error('No Firebase project selected. Run `npx firebase use --add`, or pass --project <your-project-id>.'); process.exit(1); }
  console.log(`DATES backend doctor — project ${projectId}\n`);

  // 1. Website settings
  const fe = parseEnv(path.join(root, 'frontend/.env.local'));
  if (!fe) fail('Website settings', 'frontend/.env.local is missing', 'Copy frontend/.env.spark.example to frontend/.env.local and fill in your Firebase web config.');
  else {
    const problems = [];
    if (fe.VITE_USE_EMULATORS === 'true') problems.push('VITE_USE_EMULATORS must be false');
    if (fe.VITE_LOCAL_BACKEND !== 'true') problems.push('VITE_LOCAL_BACKEND must be true');
    if (fe.VITE_FIREBASE_PROJECT_ID !== projectId) problems.push(`VITE_FIREBASE_PROJECT_ID is "${fe.VITE_FIREBASE_PROJECT_ID ?? ''}", expected "${projectId}"`);
    if ((fe.VITE_FUNCTIONS_REGION || REGION) !== REGION) problems.push(`VITE_FUNCTIONS_REGION must be ${REGION}`);
    if (problems.length) fail('Website settings (frontend/.env.local)', problems.join('; '), 'Fix the file, then restart `npm run dev` (the website reads it only when it starts).');
    else pass('Website settings (frontend/.env.local)', 'real project, local backend');
  }

  // 2. Backend parameters
  const be = parseEnv(path.join(root, `backend/functions/.env.${projectId}`));
  if (!be) fail('Backend settings', `backend/functions/.env.${projectId} is missing`, 'Copy backend/functions/env.spark.example to that name (backend/README.md, step 1.6).');
  else pass('Backend settings', `backend/functions/.env.${projectId}${be.MOCK_SHIPROCKET_BASE ? ', dummy Shiprocket' : ', real Shiprocket'}`);

  // 3. Backend running and the database reachable from it
  const db = await pingDatabase(projectId);
  if (!db.reachable) {
    fail('Backend running', `nothing answers on ${FUNCTIONS} (${db.error})`, 'Start it in its own terminal: npm run backend:local, and wait for "All emulators ready!".');
  } else {
    pass('Backend running', FUNCTIONS);
    const load = functionsLoadProblem(db);
    if (load?.kind === 'none') {
      fail('Backend functions loaded', 'none: every function answers "does not exist"', load.hint);
      const failed = results.filter((r) => !r).length;
      console.log(`\n${failed} check(s) failed. The other checks are skipped: they all need the functions.`);
      process.exit(1);
    }
    if (db.ok) pass('Database from the backend', `read settings in ${db.ms} ms using ${db.credentials === 'service-account-key' ? 'your service-account key' : db.credentials === 'firebase-login' ? 'your firebase login' : db.credentials}${db.settingsFound ? '' : ' (settings/site not found: run npm run seed)'}`);
    else fail('Database from the backend', `${db.error} (credentials: ${db.credentials ?? 'unknown'}, ${db.ms} ms)`, databaseHint(db));
  }

  if (db.reachable) {
    // 4. A sign-in-only function answers quickly and with the browser headers the website needs
    const q = await timed(`${FUNCTIONS}/${projectId}/${REGION}/quoteOrder`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: '{"data":null}',
    }, 30_000);
    const cors = q.ok && q.headers.get('access-control-allow-origin');
    if (q.ok && q.status === 401 && cors) pass('Checkout functions answer the website', `quoteOrder refused an unsigned request in ${q.ms} ms, as it should`);
    else fail('Checkout functions answer the website', q.ok ? `HTTP ${q.status}${cors ? '' : ', no CORS header'}: ${q.text.slice(0, 160)}` : q.error, 'Look at the backend terminal for a red error.');

    // 5. Courier check: function → database (rate limit) → Shiprocket (dummy or real)
    if (be?.MOCK_SHIPROCKET_BASE) {
      const m = await timed(`${be.MOCK_SHIPROCKET_BASE.replace(/\/$/, '')}/`, {}, 5_000);
      if (m.ok) pass('Dummy Shiprocket', be.MOCK_SHIPROCKET_BASE);
      else fail('Dummy Shiprocket', `${be.MOCK_SHIPROCKET_BASE}: ${m.error}`, 'npm run backend:local starts it; if port 7072 is busy, close the other program using it and restart.');
    }
    const s = await timed(`${FUNCTIONS}/${projectId}/${REGION}/checkServiceability`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: JSON.stringify({ data: { pincode: '110001', cod: true, units: 1 } }),
    }, 70_000);
    const result = s.json?.result;
    if (s.ok && s.status === 200 && result) {
      if (result.configured && result.serviceable) pass('Courier check for PIN 110001', `${result.couriers?.length ?? 0} courier(s) in ${s.ms} ms`);
      else if (!result.configured) fail('Courier check for PIN 110001', 'shipping is not configured', be?.MOCK_SHIPROCKET_BASE
        ? 'Put dummy SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD values in backend/functions/.secret.local (npm run setup creates them), then restart npm run backend:local.'
        : 'Put your Shiprocket API user\'s email and password in backend/functions/.secret.local (backend/README.md, Phase 4), then restart npm run backend:local.');
      else fail('Courier check for PIN 110001', result.message || 'not serviceable', be?.MOCK_SHIPROCKET_BASE
        ? 'Look at the backend terminal for a warning about the serviceability check.'
        : 'Restart npm run backend:local and read its "Shiprocket:" line: it says whether the sign-in or the pickup address is the problem. Also check your Shiprocket KYC is approved.');
    } else fail('Courier check for PIN 110001', s.ok ? `HTTP ${s.status}: ${s.text.slice(0, 200)}` : s.error, s.ok ? 'Look at the backend terminal for a red error.' : 'The function did not answer: see the database check above and the backend terminal.');
  }

  const failed = results.filter((r) => !r).length;
  console.log(failed ? `\n${failed} check(s) failed. Fix the first one first: later checks often fail because of it.` : '\nAll checks passed. Checkout, the admin Dashboard and shipping can reach the backend.');
  if (!failed) note('If the website still shows an error, press F5 on that page and look at the backend terminal at the same moment.');
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
