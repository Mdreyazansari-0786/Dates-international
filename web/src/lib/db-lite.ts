// Firestore "lite": one-off reads over plain HTTPS, a fraction of the size of the full SDK.
// Used for the public catalogue (products, variants, categories, settings, reviews), which never needs
// live updates, so shop and product pages can show products before the full SDK has loaded.
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore/lite';
import { app } from './app';
import { EMULATOR_HOST, USE_EMULATORS } from './env';

export const dbLite = getFirestore(app);
if (USE_EMULATORS) connectFirestoreEmulator(dbLite, EMULATOR_HOST, 8080);
