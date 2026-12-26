import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue, type Transaction } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { z } from 'zod';
import { DEFAULT_SETTINGS, type SiteSettings } from '../../../../shared';

if (!getApps().length) initializeApp();
export const db = getFirestore();
export const adminAuth = getAuth();
export { FieldValue, logger };
export type { Transaction };

// ---------- configuration ----------
// Secrets live in Google Secret Manager in production (`firebase functions:secrets:set NAME`)
// and in backend/functions/.secret.local for the emulator. Nothing secret is ever sent to the browser.
export const RAZORPAY_KEY_SECRET = defineSecret('RAZORPAY_KEY_SECRET');
export const RAZORPAY_WEBHOOK_SECRET = defineSecret('RAZORPAY_WEBHOOK_SECRET');
export const SHIPROCKET_EMAIL = defineSecret('SHIPROCKET_EMAIL');
export const SHIPROCKET_PASSWORD = defineSecret('SHIPROCKET_PASSWORD');
export const SHIPROCKET_WEBHOOK_TOKEN = defineSecret('SHIPROCKET_WEBHOOK_TOKEN');
export const EMAIL_API_KEY = defineSecret('EMAIL_API_KEY');

// Non-secret configuration (backend/functions/.env, backend/functions/.env.<project>)
export const RAZORPAY_KEY_ID = defineString('RAZORPAY_KEY_ID', { default: '' });
export const SITE_URL = defineString('SITE_URL', { default: 'http://localhost:5173' });
export const EMAIL_PROVIDER = defineString('EMAIL_PROVIDER', { default: 'log' }); // 'smtp' (e.g. Gmail) | 'resend' | 'log'
export const EMAIL_FROM = defineString('EMAIL_FROM', { default: 'DATES <orders@dates.example>' });
// EMAIL_PROVIDER=smtp: the mailbox that sends (for Gmail, the full Gmail address). Its password, for Gmail an
// App Password, is the EMAIL_API_KEY secret, which holds the Resend API key when EMAIL_PROVIDER=resend.
export const SMTP_USER = defineString('SMTP_USER', { default: '' });
export const SMTP_HOST = defineString('SMTP_HOST', { default: 'smtp.gmail.com' });
export const SMTP_PORT = defineString('SMTP_PORT', { default: '465' });
export const SHIPROCKET_PICKUP_LOCATION = defineString('SHIPROCKET_PICKUP_LOCATION', { default: 'Ludhiana Warehouse' });
export const SHIPROCKET_PICKUP_PINCODE = defineString('SHIPROCKET_PICKUP_PINCODE', { default: '141008' });
export const ADMIN_ALERT_EMAIL = defineString('ADMIN_ALERT_EMAIL', { default: '' });

export const PAYMENT_SECRETS = [RAZORPAY_KEY_SECRET];
export const SHIPPING_SECRETS = [SHIPROCKET_EMAIL, SHIPROCKET_PASSWORD];
export const EMAIL_SECRETS = [EMAIL_API_KEY];

/** Read a secret/param without throwing when it is not configured. */
export function cfg(p: { value(): string }): string {
  try {
    return (p.value() || '').trim();
  } catch {
    return '';
  }
}

export const REGION = 'asia-south1'; // Mumbai — closest region to Ludhiana

// ---------- auth guards ----------
export function requireAuth(req: CallableRequest<unknown>) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please sign in to continue.');
  return req.auth;
}
/**
 * Admin = the `admin` custom claim AND a record in `adminUsers`. The claim lives in the ID token for up to an
 * hour, so the registry check makes removing an admin take effect immediately (the rules do the same).
 */
export async function requireAdmin(req: CallableRequest<unknown>) {
  const a = requireAuth(req);
  if (a.token.admin !== true) throw new HttpsError('permission-denied', 'Admin access required.');
  if (!(await db.collection('adminUsers').doc(a.uid).get()).exists) throw new HttpsError('permission-denied', 'Admin access has been removed.');
  return a;
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HttpsError('invalid-argument', `${first.path.join('.') || 'input'}: ${first.message}`);
  }
  return r.data;
}

// ---------- settings ----------
let settingsCache: { at: number; value: SiteSettings } | null = null;
export async function getSettings(): Promise<SiteSettings> {
  if (settingsCache && Date.now() - settingsCache.at < 60_000) return settingsCache.value;
  const snap = await db.doc('settings/site').get();
  const value = { ...DEFAULT_SETTINGS, ...(snap.exists ? (snap.data() as Partial<SiteSettings>) : {}) };
  settingsCache = { at: Date.now(), value };
  return value;
}
export const clearSettingsCache = () => (settingsCache = null);

// ---------- rate limiting ----------
/** Fixed-window limiter backed by Firestore. Throws resource-exhausted when exceeded. */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const ref = db.collection('rateLimits').doc(key.replace(/[\/.#$\[\]]/g, '_').slice(0, 300));
  const now = Date.now();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const d = snap.data() as { count: number; windowStart: number } | undefined;
    if (!d || now - d.windowStart > windowSeconds * 1000) {
      tx.set(ref, { count: 1, windowStart: now, expiresAt: new Date(now + windowSeconds * 2000) });
      return;
    }
    if (d.count >= limit) throw new HttpsError('resource-exhausted', 'Too many requests. Please wait a moment and try again.');
    tx.update(ref, { count: d.count + 1 });
  });
}
export const clientKey = (req: CallableRequest<unknown>) => req.auth?.uid || req.rawRequest?.ip || 'anon';

export function newOrderNumber(now = new Date()): string {
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  return `DT${y}${m}${d}-${rand}`;
}
