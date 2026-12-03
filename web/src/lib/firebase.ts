import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';

const env = import.meta.env;
export const USE_EMULATORS = env.VITE_USE_EMULATORS === 'true';
const projectId = env.VITE_FIREBASE_PROJECT_ID || 'demo-dates';

export const firebaseConfigured = USE_EMULATORS || Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
  appId: env.VITE_FIREBASE_APP_ID || undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
});

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, env.VITE_FUNCTIONS_REGION || 'asia-south1');
export const storage = getStorage(app);

if (USE_EMULATORS) {
  // Same host the page was served from, so the app also works when opened from another device on the LAN.
  const host = typeof location !== 'undefined' && location.hostname !== 'localhost' ? location.hostname : '127.0.0.1';
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectFunctionsEmulator(functions, host, 5001);
  connectStorageEmulator(storage, host, 9199);
}

export const SITE_URL = (env.VITE_SITE_URL || (typeof location !== 'undefined' ? location.origin : '')).replace(/\/$/, '');

/** Typed wrapper for callable Cloud Functions. */
export function callable<Req = unknown, Res = unknown>(name: string) {
  const fn = httpsCallable<Req, Res>(functions, name);
  return async (data?: Req) => (await fn(data as Req)).data;
}

/** User-facing message from a Firebase error (callable errors carry our own friendly messages). */
export function errorMessage(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const code = err?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account found with this email.',
    'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
    'auth/weak-password': 'Please use a password of at least 8 characters.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
    'auth/popup-closed-by-user': 'Sign-in window was closed.',
    'auth/invalid-phone-number': 'Please enter a valid mobile number.',
    'auth/invalid-verification-code': 'That code is not correct.',
    'auth/code-expired': 'That code has expired. Request a new one.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled yet.',
    'auth/account-exists-with-different-credential': 'This email already has an account with a different sign-in method. Sign in that way first.',
    'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
    'auth/cancelled-popup-request': 'Sign-in window was closed.',
    'auth/network-request-failed': 'Network problem. Check your connection and try again.',
    'auth/missing-verification-code': 'Enter the 6-digit code.',
    'auth/quota-exceeded': 'We cannot send more codes right now. Please try again later or use email sign-in.',
    'auth/captcha-check-failed': 'Security check failed. Please reload the page and try again.',
    'auth/requires-recent-login': 'For your security, please sign in again and retry.',
    'auth/internal-error': 'Sign-in could not start. Check your connection (and any ad or script blocker), then try again.',
    'functions/unavailable': err.message || 'Service is temporarily unavailable. Please try again.',
    'functions/internal': 'Something went wrong on our side. Please try again.',
    'permission-denied': 'You do not have access to this.',
  };
  if (code === 'functions/internal' && err.message && err.message !== 'INTERNAL') return err.message;
  if (code.startsWith('functions/') && !map[code]) return err.message || 'Something went wrong.';
  return map[code] ?? err?.message ?? 'Something went wrong. Please try again.';
}
