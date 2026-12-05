import { getApp, getApps, initializeApp } from 'firebase/app';
import { FIREBASE_OPTIONS } from './env';

/** The one Firebase app, shared by the light catalogue reader (lib/db-lite.ts) and the full SDK (lib/firebase.ts). */
export const app = getApps().length ? getApp() : initializeApp(FIREBASE_OPTIONS);
