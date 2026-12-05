import { onRequest } from 'firebase-functions/v2/https';
import { REGION, clearSettingsCache } from './lib/core';
import { expirePendingOrdersNow } from './checkout';
import { runAbandonedCartRecovery } from './background';
import { syncShipmentsNow } from './shipments';

/**
 * Emulator-only helpers so integration tests can run scheduled jobs on demand.
 * Refuses every request outside the Firebase emulator.
 */
export const devTools = onRequest({ region: REGION }, async (req, res) => {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') { res.status(404).send('Not found'); return; }
  clearSettingsCache();
  const job = String(req.query.job || '');
  if (job === 'expire') { res.json({ expired: await expirePendingOrdersNow(Number(req.query.maxAgeMs ?? 30 * 60 * 1000)) }); return; }
  if (job === 'abandoned') { res.json({ sent: await runAbandonedCartRecovery(Number(req.query.now ?? Date.now())) }); return; }
  if (job === 'syncShipments') { res.json(await syncShipmentsNow(Number(req.query.staleMs ?? 0))); return; }
  res.status(400).json({ error: 'unknown job' });
});
