import { onRequest } from 'firebase-functions/v2/https';
import { REGION, clearSettingsCache, db } from './lib/core';
import { expirePendingOrdersNow } from './checkout';
import { runAbandonedCartRecovery } from './background';
import { syncShipmentsNow } from './shipments';

/**
 * Emulator-only helpers so integration tests can run scheduled jobs on demand, plus a database self-test (`job=ping`)
 * used by `npm run backend:local` and `npm run backend:doctor`. Refuses every request outside the Firebase emulator.
 */
export const devTools = onRequest({ region: REGION }, async (req, res) => {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') { res.status(404).send('Not found'); return; }
  clearSettingsCache();
  const job = String(req.query.job || '');
  if (job === 'ping') { const r = await pingDatabase(); res.status(r.ok ? 200 : 503).json(r); return; }
  if (job === 'expire') { res.json({ expired: await expirePendingOrdersNow(Number(req.query.maxAgeMs ?? 30 * 60 * 1000)) }); return; }
  if (job === 'abandoned') { res.json({ sent: await runAbandonedCartRecovery(Number(req.query.now ?? Date.now())) }); return; }
  if (job === 'syncShipments') { res.json(await syncShipmentsNow(Number(req.query.staleMs ?? 0))); return; }
  res.status(400).json({ error: 'unknown job' });
});

/** Which credentials this backend uses for Google APIs, as seen from inside the function runtime. */
function credentialSource() {
  if (process.env.FIRESTORE_EMULATOR_HOST) return 'firestore-emulator';
  const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '';
  if (!gac) return 'none';
  // The Firebase CLI writes your `firebase login` credentials to <config>/firebase/<email>_application_default_credentials.json
  return /_application_default_credentials\.json$/.test(gac) ? 'firebase-login' : 'service-account-key';
}

/**
 * Reads settings/site once, with a 20 s limit. Without working credentials the Firestore client keeps retrying until
 * the function's 60 s timeout, which the browser only sees as "internal [0]"; this reports the real error instead.
 */
async function pingDatabase() {
  const started = Date.now();
  const credentials = credentialSource();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const snap = await Promise.race([
      db.doc('settings/site').get(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Firestore did not answer within 20 seconds')), 20_000); }),
    ]);
    return { ok: true, ms: Date.now() - started, credentials, project: process.env.GCLOUD_PROJECT ?? null, settingsFound: snap.exists };
  } catch (e) {
    return { ok: false, ms: Date.now() - started, credentials, project: process.env.GCLOUD_PROJECT ?? null, error: String((e as Error)?.message ?? e).slice(0, 600) };
  } finally {
    clearTimeout(timer);
  }
}
