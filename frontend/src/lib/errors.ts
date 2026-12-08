// User-facing error messages. No Firebase import, so any component can use it without loading the SDK.
import { LOCAL_BACKEND, USE_EMULATORS } from './env';

/** User-facing message from a Firebase error (callable errors carry our own friendly messages). */
export function errorMessage(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const code = err?.code ?? '';
  // The Firebase SDK ends callable error messages with the HTTP status ("Out of stock [400]"). Drop it for display.
  // Status 0 means the request got no answer at all: the backend is not running, cannot be reached, or crashed
  // before replying (a crash sends no CORS headers, so the browser sees no answer either).
  const status = code.startsWith('functions/') ? /\s*\[(\d{1,3})\]$/.exec(err?.message ?? '') : null;
  const message = status ? (err.message ?? '').slice(0, status.index) : err?.message;
  if (status?.[1] === '0') {
    if (LOCAL_BACKEND) return 'The backend on this computer did not answer. Check the terminal running "npm run backend:local": it should say "All emulators ready!", and any red error there explains the problem. Then try again.';
    if (USE_EMULATORS) return 'Cannot reach the Firebase emulators. Start them with "npm run emulators", then try again.';
    return 'We could not reach our servers. Check your connection and try again.';
  }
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
    'functions/unavailable': message || 'Service is temporarily unavailable. Please try again.',
    'functions/internal': 'Something went wrong on our side. Please try again.',
    'functions/deadline-exceeded': LOCAL_BACKEND
      ? 'The backend on this computer took too long to answer. Check its terminal (npm run backend:local) for a failed self-test or a red error, then try again.'
      : 'This is taking longer than it should. Please try again.',
    'permission-denied': 'You do not have access to this.',
  };
  if (code === 'functions/internal' && message && message.toUpperCase() !== 'INTERNAL') return message;
  if (code.startsWith('functions/') && !map[code]) return message || 'Something went wrong.';
  return map[code] ?? message ?? 'Something went wrong. Please try again.';
}
