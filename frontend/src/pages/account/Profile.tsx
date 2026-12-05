import { useEffect, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';

export default function Profile() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (profile) { setName(profile.name ?? ''); setPhone(profile.phone ?? ''); setConsent(Boolean(profile.marketingConsent)); } }, [profile]);
  if (!user) return null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone && !/^(\+91[\s-]?)?[6-9]\d{9}$/.test(phone.trim())) return toast('Enter a valid 10-digit mobile number.', 'error');
    setBusy(true);
    try { await updateDoc(doc(db, 'users', user.uid), { name: name.trim().slice(0, 80), phone: phone.trim() || null, marketingConsent: consent, updatedAt: Date.now() }); toast('Profile updated', 'ok'); }
    catch (e2) { toast(errorMessage(e2), 'error'); } finally { setBusy(false); }
  };
  const hasPassword = user.providerData.some((p) => p.providerId === 'password');
  return (
    <div className="max-w-xl space-y-12">
      <h1 className="display text-4xl">Profile</h1>
      <form onSubmit={save} className="space-y-5">
        <div><label className="label" htmlFor="pf-name">Name</label><input id="pf-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
        <div><label className="label" htmlFor="pf-email">Email</label><input id="pf-email" className="field bg-bone" value={user.email ?? '—'} readOnly />
          {user.email && <p className="mt-1 text-[12px] text-smoke">{user.emailVerified ? '✓ Verified' : <>Not verified · <button type="button" className="link" onClick={() => sendEmailVerification(user).then(() => toast('Verification email sent', 'ok'))}>send link</button></>}</p>}
        </div>
        <div><label className="label" htmlFor="pf-phone">Mobile</label><input id="pf-phone" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="10-digit mobile" /></div>
        <label className="flex items-start gap-3 text-[14px]"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-ink" /><span>Send me emails about new collections, offers and reminders about items left in my bag.<span className="block text-[12px] text-smoke">Order and delivery updates are always sent.</span></span></label>
        <button className="btn-dark" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
      {hasPassword && user.email && (
        <section><h2 className="label">Password</h2><button type="button" className="btn-outline btn-sm" onClick={() => sendPasswordResetEmail(auth, user.email!).then(() => toast('Password reset link sent to your email', 'ok')).catch((e) => toast(errorMessage(e), 'error'))}>Email me a reset link</button></section>
      )}
      <section className="text-[13px] text-smoke"><h2 className="label">Your data</h2><p>To export or delete your account data, contact us at the support address in the footer. We respond within 30 days.</p></section>
    </div>
  );
}
