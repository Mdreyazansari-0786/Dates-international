import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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
import { Crest3D } from '@/components/auth/Crest3D';
import { useDepthScene } from '@/lib/useDepthScene';

type Mode = 'signin' | 'register' | 'phone' | 'reset';
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/account');

export default function Login() {
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [mode, setMode] = useState<Mode>((sp.get('mode') as Mode) || 'signin');
  const { user } = useAuth();
  const nav = useNavigate();
  useEffect(() => { if (user && !user.isAnonymous) nav(next, { replace: true }); }, [user, next, nav]);
  const scene = useRef<HTMLDivElement>(null);
  useDepthScene(scene);
  // Admin destinations have their own sign-in page (admin/AdminSignIn.tsx), shown at the admin URL itself.
  if (next.startsWith('/admin') && !user) return <Navigate to={next} replace />;

  const tabs = [['signin', 'Sign in'], ['register', 'Register'], ['phone', 'Mobile OTP']] as const;
  const tab = Math.max(0, tabs.findIndex(([m]) => m === mode));
  const heading = mode === 'register' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back';
  const lead = mode === 'register' ? 'Join DATES for faster checkout, order tracking and a saved wishlist.'
    : mode === 'reset' ? 'We will help you get back into your account.'
      : mode === 'phone' ? 'Sign in with a one-time code sent to your mobile.' : 'Sign in to your DATES account.';

  // One cinematic scene: the campaign still (a band on phones, the left of the screen on desktop) fading into warm
  // espresso light, a 3D DATES crest floating behind a smoked-glass panel, and layers that shift with the mouse.
  return (
    <div ref={scene} className="bg-lux-dark relative isolate min-h-[calc(100svh-72px)] overflow-hidden text-white supports-[overflow:clip]:overflow-clip">
      <Seo title={mode === 'register' ? 'Create account' : 'Sign in'} noindex />
      <div aria-hidden className="aurora -z-20" />
      <div aria-hidden className="fade-photo absolute inset-x-0 top-0 -z-10 h-[310px] overflow-hidden sm:h-[400px] lg:inset-y-0 lg:right-auto lg:h-auto lg:w-[66%]">
        <div data-depth="-10" className="absolute -inset-5">
          <div className="portal-img h-full w-full">
            <ResponsiveImage src={SITE_IMAGES.login.src} alt="" sizes="(min-width: 1024px) 66vw, 100vw" priority style={{ objectPosition: SITE_IMAGES.login.position }} className="h-full w-full object-cover" />
          </div>
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-black/35" />
      </div>

      <div className="relative mx-auto grid min-h-[calc(100svh-72px)] max-w-[1400px] items-center gap-12 px-4 pb-14 pt-[172px] sm:px-8 sm:pt-[236px] lg:grid-cols-[minmax(0,1fr)_minmax(0,488px)] lg:px-12 lg:pb-16 lg:pt-28 xl:px-16">
        {/* Campaign copy (desktop): held at the bottom of the screen while the taller form scrolls past */}
        <div aria-hidden className="hidden self-end pb-2 lg:sticky lg:bottom-12 lg:block">
          <p className="rise-in kicker kicker-light" style={{ '--i': 2 } as CSSProperties}>The DATES account</p>
          <p className="rise-in display mt-5 max-w-md text-5xl leading-[1.05] xl:text-[58px]" style={{ '--i': 3 } as CSSProperties}>Orders, returns and your wishlist, in one place.</p>
          <div className="rise-in mt-7 h-px w-24 bg-champagne/70" style={{ '--i': 4 } as CSSProperties} />
          <ul className="rise-in mt-7 flex max-w-lg flex-wrap gap-2.5 text-[12px] text-white/85" style={{ '--i': 5 } as CSSProperties}>
            {['Track every order', 'Easy returns', 'Saved wishlist', 'Faster checkout'].map((t) => (
              <li key={t} className="glass-dark flex items-center gap-2 rounded-full px-3.5 py-1.5"><span className="inline-block h-1 w-1 rotate-45 bg-champagne" />{t}</li>
            ))}
          </ul>
        </div>

        {/* The form on smoked glass, with the crest behind its top corner (the part under the glass is frosted) */}
        <div className="tilt-stage relative mx-auto w-full max-w-[488px] lg:mx-0">
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-champagne/20 blur-[90px]" />
          <Crest3D className="absolute -right-2 -top-[66px] w-[116px] sm:-right-12 sm:-top-[86px] sm:w-[164px] lg:-top-[80px] xl:-right-16 xl:w-[188px]" />
          <div data-tilt="3.5" data-calm className="relative">
            <div data-sheen className="glass-smoke glass-in rounded-[24px] px-5 py-8 sm:px-10 sm:py-10">
              <p className="kicker kicker-light">DATES</p>
              <h1 className="display mt-4 text-[34px] leading-tight sm:text-[42px]">{heading}</h1>
              <p className="mt-2 text-[14px] text-white/75">{lead}</p>
              {mode !== 'reset' && (
                <div className="seg mt-8 grid-cols-3 rounded-full border border-white/12 bg-black/25 p-1 text-[11px] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.18em]" role="tablist" aria-label="How to sign in" style={{ '--tab': tab, '--n': 3 } as CSSProperties}>
                  <span aria-hidden className="seg-pill rounded-full bg-champagne shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_10px_22px_-12px_rgb(198_166_106/0.9)]" />
                  {tabs.map(([m, l]) => (
                    <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => setMode(m)}
                      className={cx('h-10 rounded-full px-1 transition-colors duration-300 ease-luxe', mode === m ? 'text-ink' : 'text-white/75 hover:text-white')}>{l}</button>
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
              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-[12px] text-white/70">
                <p>By continuing you agree to our <Link to="/help/terms" className="link text-white/80 hover:text-white">terms</Link> and <Link to="/help/privacy" className="link text-white/80 hover:text-white">privacy policy</Link>.</p>
                <span className="flex items-center gap-1.5"><LockIcon />Secure sign-in</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Error message under a form: a red rule and tint that read on the dark glass, announced by screen readers. */
function FormError({ children, className }: { children: ReactNode; className?: string }) {
  return <p role="alert" className={cx('alert-glass', className)}>{children}</p>;
}

/** Password input with a Show / Hide toggle (the input keeps its id, so its label and autofill still work). */
function PasswordInput({ id, value, onChange, autoComplete, required }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; required?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} className="field-glass pr-20" value={value} onChange={(e) => onChange(e.target.value)} required={required} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls={id} aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-1 right-1 rounded-lg px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75 transition-colors hover:text-champagne">
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

const LockIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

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
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div><label className="label-glass" htmlFor="rg-name">Full name</label><input id="rg-name" autoComplete="name" className="field-glass" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div><label className="label-glass" htmlFor="rg-email">Email</label><input id="rg-email" type="email" autoComplete="email" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div><label className="label-glass" htmlFor="rg-pass">Password</label><PasswordInput id="rg-pass" autoComplete="new-password" value={password} onChange={setPassword} /><p className="mt-1 text-[12px] text-white/70">At least 8 characters.</p></div>
      <label className="flex items-start gap-3 text-[13px] text-white/75"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-champagne" />Email me about new collections and offers, and reminders about items left in my bag. Optional — unsubscribe any time.</label>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Creating account…' : 'Create account'}</button>
      <p className="text-[12px] text-white/70">We will send a link to verify your email address.</p>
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
    <form className="space-y-4" onSubmit={send}>
      <div><label className="label-glass" htmlFor="ph">Mobile number</label>
        <div className="flex"><span className="grid h-12 place-items-center rounded-l-xl border border-r-0 border-white/15 bg-white/[0.03] px-3 text-[15px] text-white/75">+91</span><input id="ph" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={10} className="field-glass rounded-l-none" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></div>
      </div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>{s.busy ? 'Sending…' : 'Send OTP'}</button>
      <div id="recaptcha-box" />
      <p className="text-[12px] text-white/70">Standard SMS rates may apply. Protected by reCAPTCHA.</p>
    </form>
  );
}

function Reset({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const s = useSubmit();
  if (sent) return <div className="space-y-4"><p role="status" className="note-glass">If an account exists for <strong>{email}</strong>, a reset link is on its way.</p><button type="button" className="btn-ghost-light w-full rounded-xl" onClick={onBack}>Back to sign in</button></div>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void s.run(async () => { await sendPasswordResetEmail(auth, email.trim()).catch((er) => { if ((er as { code?: string }).code !== 'auth/user-not-found') throw er; }); setSent(true); }); }}>
      <p className="text-[14px] text-white/75">Enter your email and we will send you a link to choose a new password.</p>
      <div><label className="label-glass" htmlFor="rs-email">Email</label><input id="rs-email" type="email" className="field-glass" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      {s.err && <FormError>{s.err}</FormError>}
      <button className="btn-gold w-full rounded-xl" disabled={s.busy} aria-busy={s.busy}>Send reset link</button>
      <button type="button" className="link text-[13px] text-white/75 hover:text-white" onClick={onBack}>Back to sign in</button>
    </form>
  );
}

function GoogleButton() {
  const s = useSubmit();
  return (
    <div className="mt-6">
      <div className="my-6 flex items-center gap-4 text-[11px] uppercase tracking-[0.2em] text-white/65"><span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/20" />or<span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/20" /></div>
      <button type="button" className="btn-ghost-light w-full rounded-xl !border-white/25 bg-white/[0.05]" disabled={s.busy} aria-busy={s.busy} onClick={() => void s.run(() => signInWithPopup(auth, new GoogleAuthProvider()))}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Continue with Google
      </button>
      {s.err && <FormError className="mt-3">{s.err}</FormError>}
    </div>
  );
}
