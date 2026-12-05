// User-facing error messages. No Firebase import, so any component can use it without loading the SDK.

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
