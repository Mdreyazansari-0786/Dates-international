import { useState } from 'react';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { EMAIL_RE } from '@shared';

export function Newsletter({ dark }: { dark?: boolean }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email address.');
    if (!consent) return setError('Please tick the box to agree to receive emails.');
    setState('busy');
    try { await api.subscribeNewsletter({ email: email.trim(), consent: true }); setState('done'); }
    catch (err) { setError(errorMessage(err)); setState('idle'); }
  };
  if (state === 'done') return <p className={dark ? 'text-white' : ''}>Thank you — you're on the list. Watch your inbox for the next edit.</p>;
  return (
    <form onSubmit={submit} noValidate className="w-full max-w-xl">
      {/* focus: the underline turns champagne and a second line draws across it */}
      <div className={`group/nl relative flex border-b transition-colors duration-300 focus-within:border-champagne-dark ${dark ? 'border-white/60' : 'border-ink'}`}>
        <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-px h-px origin-left scale-x-0 bg-champagne-dark transition-transform duration-500 ease-luxe group-focus-within/nl:scale-x-100" />
        <label htmlFor="nl-email" className="sr-only">Email address</label>
        <input id="nl-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address"
          className={`h-14 flex-1 bg-transparent text-[15px] outline-none ${dark ? 'text-white placeholder:text-white/50' : 'placeholder:text-neutral-400'}`} />
        <button type="submit" disabled={state === 'busy'} aria-busy={state === 'busy'} className={`hover-line px-2 text-[12px] font-semibold uppercase tracking-[0.22em] transition-colors hover:text-champagne-dark disabled:opacity-50 ${dark ? 'text-white' : ''}`}>{state === 'busy' ? 'Joining…' : 'Subscribe'}</button>
      </div>
      <label className={`mt-4 flex items-start gap-3 text-[12px] leading-relaxed ${dark ? 'text-white/70' : 'text-smoke'}`}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-current" />
        <span>I agree to receive DATES emails about new collections and offers. Unsubscribe any time. See our <a href="/help/privacy" className="link">privacy policy</a>.</span>
      </label>
      {error && <p role="alert" className="mt-3 text-[13px] text-sale">{error}</p>}
    </form>
  );
}
