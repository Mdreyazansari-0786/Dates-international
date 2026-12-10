import { useState } from 'react';
import { Link } from 'react-router';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { USE_EMULATORS } from '@/lib/env';
import { Seo } from '@/components/Seo';
import { SITE_IMAGES } from '@/config/imageAssets';
import { AuthBadge, AuthShell, FormError, LockIcon, PasswordInput, useSubmit } from '@/components/auth/AuthShell';

/**
 * Admin sign-in (shown by AdminApp at any /admin URL while signed out).
 * Visual only: it uses the same Firebase email/password sign-in as the storefront login, and the same design
 * (components/auth/AuthShell.tsx) with an "Admin portal" badge. Signing in does NOT grant anything by itself: AdminApp
 * then checks the admin claim and the adminUsers record, and every admin read and write is enforced again by Firestore
 * rules and Cloud Functions. Password reset gives the same answer whether or not the account exists (no account
 * enumeration). Firebase keeps the session on this device until "Sign out".
 */
export function AdminSignIn() {
  const [mode, setMode] = useState<'signin' | 'reset'>('signin');
  return (
    <>
      <Seo title="Admin sign-in" noindex />
      <AuthShell
        standalone
        photo={SITE_IMAGES.adminSignIn}
        story={{ kicker: 'Brand management portal', title: 'The DATES studio.', body: 'Orders, catalogue, stock, shipping and content for the DATES store, in one place.' }}
        badge={<AuthBadge>Admin portal</AuthBadge>}
        title={mode === 'signin' ? 'Admin sign-in' : 'Reset password'}
        lead={mode === 'signin' ? 'For approved DATES staff only.' : 'We will email you a link to choose a new password.'}
        footer={<>
          <Link to="/" className="hover-line hover:text-white">← Back to store</Link>
          <span className="flex items-center gap-1.5"><LockIcon />Secure connection</span>
        </>}
      >
        <div key={mode} className="auth-swap mt-5">
          {mode === 'signin' ? <SignInForm onForgot={() => setMode('reset')} /> : <ResetForm onBack={() => setMode('signin')} />}
        </div>
      </AuthShell>
    </>
  );
}

function SignInForm({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState(USE_EMULATORS ? 'owner@dates.test' : '');
  const [password, setPassword] = useState(USE_EMULATORS ? 'dates-owner-123' : '');
  const s = useSubmit();
  return (
    <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); void s.run(() => signInWithEmailAndPassword(auth, email.trim(), password)); }}>
      <div>
        <label className="label-glass" htmlFor="li-email">Email</label>
        <input id="li-email" type="email" autoComplete="username" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label className="label-glass" htmlFor="li-pass">Password</label>
          <button type="button" onClick={onForgot} className="hover-line mb-1.5 text-[12px] text-white/75 hover:text-white">Forgot password?</button>
        </div>
        <PasswordInput id="li-pass" autoComplete="current-password" value={password} onChange={setPassword} required />
      </div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Signing in…' : 'Sign in'}</button>
      {USE_EMULATORS && <p className="text-[12px] text-white/70">Emulator demo owner: owner@dates.test / dates-owner-123</p>}
    </form>
  );
}

function ResetForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const s = useSubmit();
  if (sent) {
    return (
      <div className="space-y-3.5">
        <p role="status" className="note-glass">If an account exists for <strong>{email}</strong>, a reset link is on its way.</p>
        <button type="button" className="btn-ghost-light w-full rounded-xl" onClick={onBack}>Back to sign in</button>
      </div>
    );
  }
  return (
    <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); void s.run(async () => { await sendPasswordResetEmail(auth, email.trim()).catch((er) => { if ((er as { code?: string }).code !== 'auth/user-not-found') throw er; }); setSent(true); }); }}>
      <div><label className="label-glass" htmlFor="ad-reset-email">Email</label><input id="ad-reset-email" type="email" autoComplete="username" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Sending…' : 'Send reset link'}</button>
      <button type="button" className="hover-line text-[13px] text-white/75 hover:text-white" onClick={onBack}>← Back to sign in</button>
    </form>
  );
}
