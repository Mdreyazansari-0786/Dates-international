// Build-time settings that many modules need. Kept apart from lib/firebase.ts so that reading them
// does not pull the Firebase SDK into the first page load.
const env = import.meta.env;

export const USE_EMULATORS = env.VITE_USE_EMULATORS === 'true';
/**
 * Spark-plan setup: the real Firebase project for sign-in and the database, and the backend (Cloud Functions:
 * orders, payments, shipping) running on this computer with `npm run backend:local`. Ignored with VITE_USE_EMULATORS.
 */
export const LOCAL_BACKEND = !USE_EMULATORS && env.VITE_LOCAL_BACKEND === 'true';
export const PROJECT_ID = env.VITE_FIREBASE_PROJECT_ID || 'demo-dates';
export const firebaseConfigured = USE_EMULATORS || Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);
export const FUNCTIONS_REGION = env.VITE_FUNCTIONS_REGION || 'asia-south1';

export const FIREBASE_OPTIONS = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${PROJECT_ID}.firebaseapp.com`,
  projectId: PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${PROJECT_ID}.appspot.com`,
  appId: env.VITE_FIREBASE_APP_ID || undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
};

/** Same host the page was served from, so the app also works when opened from another device on the LAN. */
export const EMULATOR_HOST = typeof location !== 'undefined' && location.hostname !== 'localhost' ? location.hostname : '127.0.0.1';

export const SITE_URL = (env.VITE_SITE_URL || (typeof location !== 'undefined' ? location.origin : '')).replace(/\/$/, '');
