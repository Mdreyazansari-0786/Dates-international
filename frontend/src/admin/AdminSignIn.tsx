import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { USE_EMULATORS } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { Seo } from '@/components/Seo';
import { Logo } from '@/components/Header';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { SITE_IMAGES } from '@/config/imageAssets';

/**
 * Admin sign-in (shown by AdminApp at any /admin URL while signed out).
 * Visual only: it uses the same Firebase email/password sign-in as the storefront login. Signing in does NOT grant
 * anything by itself: AdminApp then checks the admin claim and the adminUsers record, and every admin read and write is
 * enforced again by Firestore rules and Cloud Functions. Password reset gives the same answer whether or not the
 * account exists (no account enumeration). Firebase keeps the session on this device until "Sign out".
 */
export function AdminSignIn() {
  const [mode, setMode] = useState<'signin' | 'reset'>('signin');
  return (
    <div className="grid min-h-[100svh] bg-ink lg:grid-cols-[1.1fr_1fr]">
      <Seo title="Admin sign-in" noindex />
      {/* Editorial side panel (desktop) */}
      <aside className="relative hidden overflow-hidden bg-ink text-white lg:block" aria-hidden>
        <div className="portal-img absolute inset-0">
          <ResponsiveImage src={SITE_IMAGES.campaignWomen.src} alt="" sizes="55vw" priority style={{ objectPosition: SITE_IMAGES.campaignWomen.position }} className="h-full w-full object-cover" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/40" />
        <div className="absolute inset-0 bg-gradient-to-r from-emerald-dark/50 to-transparent" />
        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <Logo light />
          <div className="max-w-md">
            <p className="rise-in kicker kicker-light" style={{ '--i': 1 } as CSSProperties}>Brand management portal</p>
            <p className="rise-in display mt-5 text-5xl leading-[1.05] xl:text-6xl" style={{ '--i': 2 } as CSSProperties}>The DATES studio.</p>
            <div className="rise-in mt-6 h-px w-24 bg-champagne/70" style={{ '--i': 3 } as CSSProperties} />
            <p className="rise-in mt-6 text-[14px] leading-relaxed text-white/75" style={{ '--i': 4 } as CSSProperties}>Orders, catalogue, stock, shipping and content for the DATES store, in one place.</p>
          </div>
        </div>
      </aside>

      {/* Form */}
      {/* Black and champagne: a slow ambient light behind a dark glass panel */}
      <main className="bg-lux-dark grain relative flex items-center justify-center overflow-hidden px-5 py-12 text-white sm:px-10">
        <div aria-hidden className="aurora" />
        <div className="relative w-full max-w-[440px]">
          <div className="rise-in mb-10 flex justify-center lg:hidden"><Logo light /></div>
          <div className="glass-dark glass-in p-7 sm:p-10" style={{ '--i': 1 } as CSSProperties}>
            <p className="kicker kicker-light">DATES Admin</p>
            <h1 className="display mt-4 text-[34px] leading-tight">{mode === 'signin' ? 'Admin sign-in' : 'Reset password'}</h1>
            <p className="mt-2 text-[14px] text-white/65">{mode === 'signin' ? 'For approved DATES staff only.' : 'We will email you a link to choose a new password.'}</p>
            <div className="mt-8">{mode === 'signin' ? <SignInForm onForgot={() => setMode('reset')} /> : <ResetForm onBack={() => setMode('signin')} />}</div>
          </div>
          <div className="rise-in mt-6 flex items-center justify-between text-[12px] text-white/60" style={{ '--i': 2 } as CSSProperties}>
            <Link to="/" className="hover-line hover:text-white">← Back to store</Link>
            <span className="flex items-center gap-1.5"><LockIcon />Secure connection</span>
          </div>
        </div>
      </main>
    </div>
  );
}

// Dark inputs: translucent white fill on black, champagne border and ring on focus (field-dark also fixes autofill colours).
const inputCls = 'field-dark block h-12 w-full border border-white/15 bg-white/[0.06] px-4 text-[15px] text-white outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-white/35 hover:border-white/30 focus:border-champagne focus:bg-white/[0.09] focus:shadow-[0_0_0_3px_rgb(198_166_106/0.25)]';
const labelCls = 'mb-1.5 block text-[11px] font-medium uppercase tracking-[0.18em] text-white/70';
const errCls = 'border-l-2 border-[#f2a7a7] bg-[#9b1c1c]/25 px-3 py-2.5 text-[13px] text-[#f8d0d0]';

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  return { busy, err, run };
}

function SignInForm({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState(USE_EMULATORS ? 'owner@dates.test' : '');
  const [password, setPassword] = useState(USE_EMULATORS ? 'dates-owner-123' : '');
  const [show, setShow] = useState(false);
  const s = useSubmit();
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void s.run(() => signInWithEmailAndPassword(auth, email.trim(), password)); }}>
      <div>
        <label className={labelCls} htmlFor="li-email">Email</label>
        <input id="li-email" type="email" autoComplete="username" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label className={labelCls} htmlFor="li-pass">Password</label>
          <button type="button" onClick={onForgot} className="hover-line mb-1.5 text-[12px] text-white/60 hover:text-white">Forgot password?</button>
        </div>
        <div className="relative">
          <input id="li-pass" type={show ? 'text' : 'password'} autoComplete="current-password" className={`${inputCls} pr-20`} value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls="li-pass" aria-label={show ? 'Hide password' : 'Show password'}
            className="absolute inset-y-1 right-1 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60 transition-colors hover:text-champagne">
            {show ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>
      {s.err && <p role="alert" className={errCls}>{s.err}</p>}
      <button className="btn-gold w-full" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Signing in…' : 'Sign in'}</button>
      {USE_EMULATORS && <p className="text-[12px] text-white/55">Emulator demo owner: owner@dates.test / dates-owner-123</p>}
    </form>
  );
}

function ResetForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const s = useSubmit();
  if (sent) {
    return (
      <div className="space-y-5">
        <p role="status" className="border-l-2 border-[#7fc29b] bg-ok/20 px-3 py-2.5 text-[14px]">If an account exists for <strong>{email}</strong>, a reset link is on its way.</p>
        <button type="button" className="btn-ghost-light w-full" onClick={onBack}>Back to sign in</button>
      </div>
    );
  }
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void s.run(async () => { await sendPasswordResetEmail(auth, email.trim()).catch((er) => { if ((er as { code?: string }).code !== 'auth/user-not-found') throw er; }); setSent(true); }); }}>
      <div><label className={labelCls} htmlFor="ad-reset-email">Email</label><input id="ad-reset-email" type="email" autoComplete="username" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      {s.err && <p role="alert" className={errCls}>{s.err}</p>}
      <button className="btn-gold w-full" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Sending…' : 'Send reset link'}</button>
      <button type="button" className="hover-line text-[13px] text-white/60 hover:text-white" onClick={onBack}>← Back to sign in</button>
    </form>
  );
}

const LockIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
