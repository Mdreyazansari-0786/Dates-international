/**
 * Firebase Storage is only used by the admin panel (photo and video uploads), so it lives in its own module
 * and is not part of the storefront bundle.
 */
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { app } from './firebase';
import { USE_EMULATORS } from './env';

export const storage = getStorage(app);
if (USE_EMULATORS) {
  const host = typeof location !== 'undefined' && location.hostname !== 'localhost' ? location.hostname : '127.0.0.1';
  connectStorageEmulator(storage, host, 9199);
}
