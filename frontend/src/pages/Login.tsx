import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, RecaptchaVerifier, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPhoneNumber, signInWithPopup, updateProfile, type ConfirmationResult,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { USE_EMULATORS } from '@/lib/env';
import { useAuth } from '@/context/Auth';
import { Seo } from '@/components/Seo';
import { cx } from '@/lib/util';
import { EMAIL_RE, normalisePhone } from '@shared';
import { SITE_IMAGES } from '@/config/imageAssets';
import { AuthShell, FormError, LockIcon, PasswordInput, useSubmit } from '@/components/auth/AuthShell';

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

  const tabs = [['signin', 'Sign in'], ['register', 'Register'], ['phone', 'Mobile OTP']] as const;
  const tab = Math.max(0, tabs.findIndex(([m]) => m === mode));
  const heading = mode === 'register' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back';
  const lead = mode === 'register' ? 'Track orders and keep a wishlist.'
    : mode === 'reset' ? 'We will email you a link to choose a new password.'
      : mode === 'phone' ? 'We will text a one-time code to your mobile.' : 'Sign in to your DATES account.';

  // Same scene, card, inputs and motion as the admin sign-in (components/auth/AuthShell.tsx); only the forms differ.
  return (
    <>
      <Seo title={mode === 'register' ? 'Create account' : 'Sign in'} noindex />
      <AuthShell
        photo={SITE_IMAGES.login}
        story={{ kicker: 'The DATES account', title: 'Orders, returns and your wishlist, in one place.', body: 'Track every order, start a return in a few taps, keep a wishlist and check out faster.' }}
        title={heading}
        lead={lead}
        footer={<>
          <p>By continuing you accept our <Link to="/help/terms" className="link text-white/85 hover:text-white">terms</Link> and <Link to="/help/privacy" className="link text-white/85 hover:text-white">privacy policy</Link>.</p>
          <span className="flex items-center gap-1.5"><LockIcon />Secure sign-in</span>
        </>}
      >
        {mode !== 'reset' && (
          <div className="seg mt-5 grid-cols-3 rounded-full border border-white/12 bg-black/25 p-1 text-[11px] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.18em]" role="tablist" aria-label="How to sign in" style={{ '--tab': tab, '--n': 3 } as CSSProperties}>
            <span aria-hidden className="seg-pill rounded-full bg-champagne shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_10px_22px_-12px_rgb(198_166_106/0.9)]" />
            {tabs.map(([m, l]) => (
              <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => setMode(m)}
                className={cx('h-10 rounded-full px-1 transition-colors duration-300 ease-luxe', mode === m ? 'text-ink' : 'text-white/75 hover:text-white')}>{l}</button>
            ))}
          </div>
        )}
        <div key={mode} className="auth-swap mt-5">
          {mode === 'signin' && <EmailSignIn onForgot={() => setMode('reset')} />}
          {mode === 'register' && <Register />}
          {mode === 'phone' && <PhoneSignIn />}
          {mode === 'reset' && <Reset onBack={() => setMode('signin')} />}
        </div>
        {mode !== 'reset' && mode !== 'phone' && <GoogleButton />}
      </AuthShell>
    </>
  );
}

function EmailSignIn({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState(USE_EMULATORS ? 'customer@dates.test' : '');
  const [password, setPassword] = useState(USE_EMULATORS ? 'dates-customer-123' : '');
  const s = useSubmit();
  return (
    <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); void s.run(() => signInWithEmailAndPassword(auth, email.trim(), password)); }}>
      <div><label className="label-glass" htmlFor="li-email">Email</label><input id="li-email" type="email" autoComplete="email" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label className="label-glass" htmlFor="li-pass">Password</label>
          <button type="button" onClick={onForgot} className="hover-line mb-1.5 text-[12px] text-white/75 hover:text-white">Forgot password?</button>
        </div>
        <PasswordInput id="li-pass" autoComplete="current-password" value={password} onChange={setPassword} required />
      </div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Signing in…' : 'Sign in'}</button>
      {USE_EMULATORS && <p className="text-[12px] text-white/70">Emulator demo accounts: customer@dates.test / dates-customer-123 · owner@dates.test / dates-owner-123 (admin)</p>}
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
    <form className="space-y-3.5" onSubmit={submit} noValidate>
      {/* Name and email share a row from 640px up, so the button stays in view on laptop screens */}
      <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-3">
        <div><label className="label-glass" htmlFor="rg-name">Full name</label><input id="rg-name" autoComplete="name" className="field-glass" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label-glass" htmlFor="rg-email">Email</label><input id="rg-email" type="email" autoComplete="email" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      </div>
      <div>
        <div className="flex items-baseline justify-between gap-3"><label className="label-glass" htmlFor="rg-pass">Password</label><span id="rg-pass-hint" className="mb-1.5 text-[11px] text-white/70">At least 8 characters</span></div>
        <PasswordInput id="rg-pass" autoComplete="new-password" value={password} onChange={setPassword} describedBy="rg-pass-hint" />
      </div>
      <label className="flex items-start gap-3 text-[12.5px] leading-snug text-white/75"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-px h-4 w-4 shrink-0 accent-champagne" />Email me about new collections, offers and items left in my bag. Optional; unsubscribe any time.</label>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Creating account…' : 'Create account'}</button>
      <p className="text-center text-[12px] text-white/70">We will email you a link to verify your address.</p>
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
      <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); void s.run(() => confirm.confirm(code.trim())); }}>
        <p className="text-[14px] text-white/80">Enter the 6-digit code sent to <strong>{normalisePhone(phone)}</strong>.</p>
        <div><label className="label-glass" htmlFor="otp">One-time code</label><input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="field-glass tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
        {USE_EMULATORS && <p className="text-[12px] text-white/70">Emulator: the code is shown in the Auth emulator log / UI (localhost:4000).</p>}
        {s.err && <FormError>{s.err}</FormError>}
        <button className="btn-gold w-full rounded-xl" disabled={s.busy || code.length !== 6} aria-busy={s.busy}>{s.busy ? 'Verifying…' : 'Verify & sign in'}</button>
        <button type="button" className="link text-[13px] text-white/75 hover:text-white" onClick={() => { setConfirm(null); setCode(''); }}>Use a different number</button>
      </form>
    );
  }
  return (
    <form className="space-y-3.5" onSubmit={send}>
      <div><label className="label-glass" htmlFor="ph">Mobile number</label>
        <div className="flex"><span className="grid h-12 place-items-center rounded-l-xl border border-r-0 border-white/15 bg-white/[0.03] px-3 text-[15px] text-white/75">+91</span><input id="ph" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={10} className="field-glass rounded-l-none" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></div>
      </div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Sending…' : 'Send OTP'}</button>
      <div id="recaptcha-box" />
      <p className="text-center text-[12px] text-white/70">Standard SMS rates may apply. Protected by reCAPTCHA.</p>
    </form>
  );
}

function Reset({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const s = useSubmit();
  if (sent) return <div className="space-y-3.5"><p role="status" className="note-glass">If an account exists for <strong>{email}</strong>, a reset link is on its way.</p><button type="button" className="btn-ghost-light w-full rounded-xl" onClick={onBack}>Back to sign in</button></div>;
  return (
    <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); void s.run(async () => { await sendPasswordResetEmail(auth, email.trim()).catch((er) => { if ((er as { code?: string }).code !== 'auth/user-not-found') throw er; }); setSent(true); }); }}>
      <div><label className="label-glass" htmlFor="rs-email">Email</label><input id="rs-email" type="email" autoComplete="email" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>Send reset link</button>
      <button type="button" className="hover-line text-[13px] text-white/75 hover:text-white" onClick={onBack}>← Back to sign in</button>
    </form>
  );
}

function GoogleButton() {
  const s = useSubmit();
  return (
    <div>
      <div className="my-4 flex items-center gap-4 text-[11px] uppercase tracking-[0.2em] text-white/65"><span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/20" />or<span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/20" /></div>
      <button type="button" className="btn-ghost-light w-full rounded-xl !border-white/25 bg-white/[0.05]" disabled={s.busy} aria-busy={s.busy} onClick={() => void s.run(() => signInWithPopup(auth, new GoogleAuthProvider()))}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Continue with Google
      </button>
      {s.err && <FormError className="mt-3">{s.err}</FormError>}
    </div>
  );
}
