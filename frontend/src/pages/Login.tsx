import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, RecaptchaVerifier, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPhoneNumber, signInWithPopup, updateProfile, type ConfirmationResult,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { USE_EMULATORS } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/context/Auth';
import { Seo } from '@/components/Seo';
import { cx } from '@/lib/util';
import { EMAIL_RE, normalisePhone } from '@shared';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { SITE_IMAGES } from '@/config/imageAssets';

type Mode = 'signin' | 'register' | 'phone' | 'reset';
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/account');

export default function Login() {
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [mode, setMode] = useState<Mode>((sp.get('mode') as Mode) || 'signin');
  const { user } = useAuth();
  const nav = useNavigate();
  useEffect(() => { if (user && !user.isAnonymous) nav(next, { replace: true }); }, [user, next, nav]);
  // Admin destinations have their own sign-in page (admin/AdminSignIn.tsx), shown at the admin URL itself.
  if (next.startsWith('/admin') && !user) return <Navigate to={next} replace />;

  return (
    <div className="container-x grid min-h-[80vh] items-center gap-12 py-14 lg:grid-cols-2">
      <Seo title={mode === 'register' ? 'Create account' : 'Sign in'} noindex />
      <div className="relative hidden h-full min-h-[560px] overflow-hidden bg-bone lg:block">
        <ResponsiveImage src={SITE_IMAGES.login.src} alt="" sizes="50vw" priority className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
        <p className="display absolute bottom-10 left-10 max-w-sm text-4xl text-white">Your DATES account — orders, returns and wishlist in one place.</p>
      </div>
      <div className="mx-auto w-full max-w-md">
        <h1 className="display text-4xl">{mode === 'register' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h1>
        {mode !== 'reset' && (
          <div className="mt-8 grid grid-cols-3 border-b border-line text-[12px] font-semibold uppercase tracking-[0.18em]" role="tablist">
            {([['signin', 'Sign in'], ['register', 'Register'], ['phone', 'Mobile OTP']] as const).map(([m, l]) => (
              <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => setMode(m)} className={cx('pb-3', mode === m ? 'border-b-2 border-ink' : 'text-smoke')}>{l}</button>
            ))}
          </div>
        )}
        <div className="mt-8">
          {mode === 'signin' && <EmailSignIn onForgot={() => setMode('reset')} />}
          {mode === 'register' && <Register />}
          {mode === 'phone' && <PhoneSignIn />}
          {mode === 'reset' && <Reset onBack={() => setMode('signin')} />}
        </div>
        {mode !== 'reset' && mode !== 'phone' && <GoogleButton />}
        <p className="mt-8 text-[12px] text-smoke">By continuing you agree to our <Link to="/help/terms" className="link">terms</Link> and <Link to="/help/privacy" className="link">privacy policy</Link>.</p>
      </div>
    </div>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  return { busy, err, setErr, run };
}

function EmailSignIn({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState(USE_EMULATORS ? 'customer@dates.test' : '');
  const [password, setPassword] = useState(USE_EMULATORS ? 'dates-customer-123' : '');
  const s = useSubmit();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void s.run(() => signInWithEmailAndPassword(auth, email.trim(), password)); }}>
      <div><label className="label" htmlFor="li-email">Email</label><input id="li-email" type="email" autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div><label className="label" htmlFor="li-pass">Password</label><input id="li-pass" type="password" autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
      <button type="button" onClick={onForgot} className="text-[13px] link">Forgot password?</button>
      {s.err && <p role="alert" className="text-[13px] text-sale">{s.err}</p>}
      <button className="btn-dark w-full" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Signing in…' : 'Sign in'}</button>
      {USE_EMULATORS && <p className="text-[12px] text-smoke">Emulator demo accounts: customer@dates.test / dates-customer-123 · owner@dates.test / dates-owner-123 (admin)</p>}
    </form>
  );
}

function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const s = useSubmit();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return s.setErr('Please enter your name.');
    if (!EMAIL_RE.test(email.trim())) return s.setErr('Please enter a valid email address.');
    if (password.length < 8) return s.setErr('Please use a password of at least 8 characters.');
    void s.run(async () => {
      sessionStorage.setItem('dates.signupName', name.trim());
      sessionStorage.setItem('dates.signupConsent', String(consent));
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name.trim() });
      await sendEmailVerification(cred.user).catch(() => {});
    });
  };
  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div><label className="label" htmlFor="rg-name">Full name</label><input id="rg-name" autoComplete="name" className="field" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div><label className="label" htmlFor="rg-email">Email</label><input id="rg-email" type="email" autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div><label className="label" htmlFor="rg-pass">Password</label><input id="rg-pass" type="password" autoComplete="new-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} /><p className="mt-1 text-[12px] text-smoke">At least 8 characters.</p></div>
      <label className="flex items-start gap-3 text-[13px] text-smoke"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-ink" />Email me about new collections and offers, and reminders about items left in my bag. Optional — unsubscribe any time.</label>
      {s.err && <p role="alert" className="text-[13px] text-sale">{s.err}</p>}
      <button className="btn-dark w-full" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Creating account…' : 'Create account'}</button>
      <p className="text-[12px] text-smoke">We will send a link to verify your email address.</p>
    </form>
  );
}

function PhoneSignIn() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState<ConfirmationResult | null>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const s = useSubmit();
  useEffect(() => () => { verifier.current?.clear(); verifier.current = null; }, []);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const p = normalisePhone(phone);
    if (!/^\+91[6-9]\d{9}$/.test(p)) return s.setErr('Enter a valid 10-digit Indian mobile number.');
    void s.run(async () => {
      verifier.current ??= new RecaptchaVerifier(auth, 'recaptcha-box', { size: 'invisible' });
      setConfirm(await signInWithPhoneNumber(auth, p, verifier.current));
    });
  };
  if (confirm) {
    return (
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void s.run(() => confirm.confirm(code.trim())); }}>
        <p className="text-[14px]">Enter the 6-digit code sent to <strong>{normalisePhone(phone)}</strong>.</p>
        <div><label className="label" htmlFor="otp">One-time code</label><input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="field tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
        {USE_EMULATORS && <p className="text-[12px] text-smoke">Emulator: the code is shown in the Auth emulator log / UI (localhost:4000).</p>}
        {s.err && <p role="alert" className="text-[13px] text-sale">{s.err}</p>}
        <button className="btn-dark w-full" disabled={s.busy || code.length !== 6}>{s.busy ? 'Verifying…' : 'Verify & sign in'}</button>
        <button type="button" className="text-[13px] link" onClick={() => { setConfirm(null); setCode(''); }}>Use a different number</button>
      </form>
    );
  }
  return (
    <form className="space-y-4" onSubmit={send}>
      <div><label className="label" htmlFor="ph">Mobile number</label>
        <div className="flex"><span className="grid h-12 place-items-center border border-r-0 border-line px-3 text-[15px]">+91</span><input id="ph" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={10} className="field" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></div>
      </div>
      {s.err && <p role="alert" className="text-[13px] text-sale">{s.err}</p>}
      <button className="btn-dark w-full" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Sending…' : 'Send OTP'}</button>
      <div id="recaptcha-box" />
      <p className="text-[12px] text-smoke">Standard SMS rates may apply. Protected by reCAPTCHA.</p>
    </form>
  );
}

function Reset({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const s = useSubmit();
  if (sent) return <div className="space-y-4"><p>If an account exists for <strong>{email}</strong>, a reset link is on its way.</p><button type="button" className="btn-outline" onClick={onBack}>Back to sign in</button></div>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void s.run(async () => { await sendPasswordResetEmail(auth, email.trim()).catch((er) => { if ((er as { code?: string }).code !== 'auth/user-not-found') throw er; }); setSent(true); }); }}>
      <p className="text-[14px] text-smoke">Enter your email and we will send you a link to choose a new password.</p>
      <div><label className="label" htmlFor="rs-email">Email</label><input id="rs-email" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      {s.err && <p role="alert" className="text-[13px] text-sale">{s.err}</p>}
      <button className="btn-dark w-full" disabled={s.busy} aria-busy={s.busy}>Send reset link</button>
      <button type="button" className="text-[13px] link" onClick={onBack}>Back to sign in</button>
    </form>
  );
}

function GoogleButton() {
  const s = useSubmit();
  return (
    <div className="mt-6">
      <div className="my-6 flex items-center gap-4 text-[11px] uppercase tracking-[0.2em] text-smoke"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
      <button type="button" className="btn-outline w-full" disabled={s.busy} aria-busy={s.busy} onClick={() => void s.run(() => signInWithPopup(auth, new GoogleAuthProvider()))}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Continue with Google
      </button>
      {s.err && <p role="alert" className="mt-3 text-[13px] text-sale">{s.err}</p>}
    </div>
  );
}
