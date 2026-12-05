// Decides when the full Firebase SDK (sign-in, live bag and wishlist, callable functions) is loaded.
// It is large, so a first-time visitor's page paints without it; it loads on their first tap, key or scroll,
// or 8 seconds after the page has loaded. Anyone who has signed in on this browser before gets it straight away.
// Anyone who has signed in before, and the pages that need an account straight away, load it at once.
import { afterLoad } from './idle';

const FLAG = 'dates.session';
const NEEDS_ACCOUNT = /^\/(cart|checkout|account|login|admin|order)/;

let release!: () => void;
/** Resolves when the full SDK should start loading. */
export const firebaseWanted = new Promise<void>((r) => { release = r; });
/** Start loading the full SDK now (called by lib/firebase.ts itself, so any page that imports it triggers this). */
export const wantFirebase = () => release();

export const rememberSession = (signedIn: boolean) => {
  try { if (signedIn) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* storage blocked */ }
};

let hadSession = false;
try { hadSession = typeof localStorage !== 'undefined' && localStorage.getItem(FLAG) === '1'; } catch { /* storage blocked */ }
/** True if someone has signed in on this browser before (so a saved bag may exist). */
export const likelySignedIn = hadSession;

if (typeof window !== 'undefined') {
  if (hadSession || NEEDS_ACCOUNT.test(location.pathname)) release();
  // A first-time visitor needs none of it to browse: load it when they first interact, or 8 s after load.
  else afterLoad(release, 8000);
}

/** The full SDK, loaded on demand. */
export const loadFirebase = () => firebaseWanted.then(() => import('./firebase'));
