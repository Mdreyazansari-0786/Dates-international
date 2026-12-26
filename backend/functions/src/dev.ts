import { onRequest } from 'firebase-functions/v2/https';
import { REGION, EMAIL_SECRETS, SHIPPING_SECRETS, SHIPROCKET_PICKUP_LOCATION, SHIPROCKET_PICKUP_PINCODE, cfg, clearSettingsCache, db } from './lib/core';
import { getShippingProvider } from './lib/shipping';
import { expirePendingOrdersNow } from './checkout';
import { notifyChangesSince, runAbandonedCartRecovery } from './background';
import { syncShipmentsNow } from './shipments';

/**
 * Emulator-only helpers so integration tests can run scheduled jobs on demand, plus a database self-test (`job=ping`),
 * a courier connection check (`job=shiprocket`) used by `npm run backend:local` and `npm run backend:doctor`, and the
 * order and refund emails that Firestore triggers would send (`job=notify`), which `npm run backend:local` polls.
 * Refuses every request outside the Firebase emulator.
 */
export const devTools = onRequest({ region: REGION, secrets: [...SHIPPING_SECRETS, ...EMAIL_SECRETS], memory: '512MiB' }, async (req, res) => {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') { res.status(404).send('Not found'); return; }
  clearSettingsCache();
  const job = String(req.query.job || '');
  if (job === 'ping') { const r = await pingDatabase(); res.status(r.ok ? 200 : 503).json(r); return; }
  if (job === 'shiprocket') { res.json(await checkShiprocket()); return; }
  if (job === 'expire') { res.json({ expired: await expirePendingOrdersNow(Number(req.query.maxAgeMs ?? 30 * 60 * 1000)) }); return; }
  if (job === 'abandoned') { res.json({ sent: await runAbandonedCartRecovery(Number(req.query.now ?? Date.now())) }); return; }
  if (job === 'notify') { res.json(await notifyChangesSince(Number(req.query.since ?? Date.now() - 10 * 60_000))); return; }
  if (job === 'syncShipments') { res.json(await syncShipmentsNow(Number(req.query.staleMs ?? 0))); return; }
  res.status(400).json({ error: 'unknown job' });
});

/**
 * Signs in to Shiprocket (real account or the dummy API) and looks for the pickup address that every shipment uses.
 * Returns names, cities and PIN codes only: no phone numbers, emails or tokens.
 */
async function checkShiprocket() {
  const sp = getShippingProvider();
  const dummy = Boolean(process.env.MOCK_SHIPROCKET_BASE);
  const wanted = { name: cfg(SHIPROCKET_PICKUP_LOCATION), pincode: cfg(SHIPROCKET_PICKUP_PINCODE) || '141008' };
  if (!sp.configured()) return { configured: false, dummy, pickup: wanted };
  try {
    const locations = await sp.pickupLocations();
    const match = locations.find((l) => l.name === wanted.name);
    return {
      configured: true, dummy, signedIn: true, pickup: wanted,
      found: Boolean(match), pinMatches: match?.pincode === wanted.pincode, active: match?.active ?? false,
      locations: locations.map((l) => ({ name: l.name, city: l.city, pincode: l.pincode })),
    };
  } catch (e) {
    return { configured: true, dummy, signedIn: false, pickup: wanted, error: String((e as Error)?.message ?? e).slice(0, 300) };
  }
}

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
