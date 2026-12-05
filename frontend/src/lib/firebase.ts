import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import { app } from './app';
import { EMULATOR_HOST, FUNCTIONS_REGION, LOCAL_BACKEND, USE_EMULATORS } from './env';
import { wantFirebase } from './session';

// The full Firebase SDK: sign-in, live listeners, writes and callable functions. The storefront loads this
// module lazily (see lib/session.ts); public catalogue reads use the much smaller lib/db-lite.ts.
wantFirebase();

export { app };
export { USE_EMULATORS, LOCAL_BACKEND, firebaseConfigured, SITE_URL } from './env';
export { errorMessage } from './errors';

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, FUNCTIONS_REGION);

if (USE_EMULATORS) {
  connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, EMULATOR_HOST, 8080);
  connectFunctionsEmulator(functions, EMULATOR_HOST, 5001);
} else if (LOCAL_BACKEND) {
  // Spark plan: Auth and Firestore are the real project; only the callable functions run locally.
  connectFunctionsEmulator(functions, EMULATOR_HOST, 5001);
}

/** Typed wrapper for callable Cloud Functions. */
export function callable<Req = unknown, Res = unknown>(name: string) {
  const fn = httpsCallable<Req, Res>(functions, name);
  return async (data?: Req) => (await fn(data as Req)).data;
}
