import { useEffect, useState, type ReactNode } from 'react';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { DEFAULT_SETTINGS, type SiteSettings } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { clearCatalogCache } from '@/lib/catalog';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { adminApi, type ShippingSetup } from './adminApi';
import { ImageUploadField } from './ImageUpload';
import { AdminPage, Field, Panel, Table, Td, btn, btnDanger, btnGhost, inputCls, toPaise, toRupees } from './ui';
import { HERO_SLIDES } from '@/config/heroSlides';
import { InvoiceSettingsPanel } from './InvoiceSettings';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

type MoneyKey = 'freeShippingThreshold' | 'standardShipping' | 'expressShipping' | 'codFee' | 'codMaxOrderValue';
const MONEY: [MoneyKey, string, string?][] = [
  ['freeShippingThreshold', 'Free shipping above (₹)', 'Standard shipping is free at or above this cart value.'],
  ['standardShipping', 'Standard shipping fee (₹)'],
  ['expressShipping', 'Express shipping fee (₹)', 'Offered only where the courier supports express.'],
  ['codFee', 'Cash-on-delivery fee (₹)'],
  ['codMaxOrderValue', 'Max order value for COD (₹)'],
];

export default function Settings() {
  const toast = useToast();
  const { isOwner, user } = useAuth();
  const [s, setS] = useState<SiteSettings | null>(null);
  const [money, setMoney] = useState<Record<MoneyKey, string>>({} as Record<MoneyKey, string>);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getDoc(doc(db, 'settings', 'site')).then((snap) => {
      const d = { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<SiteSettings> | undefined) };
      d.hero = { ...DEFAULT_SETTINGS.hero, ...d.hero }; d.promo = { ...DEFAULT_SETTINGS.promo, ...d.promo };
      d.seasonal = { ...DEFAULT_SETTINGS.seasonal, ...d.seasonal }; d.seo = { ...DEFAULT_SETTINGS.seo, ...d.seo }; d.social = { ...DEFAULT_SETTINGS.social, ...d.social };
      setS(d);
      setMoney(Object.fromEntries(MONEY.map(([k]) => [k, toRupees(d[k])])) as Record<MoneyKey, string>);
    }).catch((e) => toast(errorMessage(e), 'error'));
  }, [toast]);

  if (!s) return <AdminPage title="Store settings"><p className="text-smoke">Loading…</p></AdminPage>;
  const set = <K extends keyof SiteSettings>(k: K, v: SiteSettings[K]) => setS({ ...s, [k]: v });
  const sub = <K extends 'hero' | 'promo' | 'seasonal' | 'seo'>(k: K, f: keyof SiteSettings[K], v: string | boolean) => setS({ ...s, [k]: { ...s[k], [f]: v } });
  const text = (k: 'hero' | 'promo' | 'seasonal' | 'seo', f: string, label: string, area = false): ReactNode => {
    const v = (s[k] as unknown as Record<string, string>)[f] ?? '';
    return <Field label={label}>{area ? <textarea className="field-area text-[14px]" rows={2} value={v} onChange={(e) => sub(k, f as never, e.target.value)} /> : <input className={inputCls} value={v} onChange={(e) => sub(k, f as never, e.target.value)} />}</Field>;
  };

  const save = async () => {
    const next: SiteSettings = { ...s };
    for (const [k, label] of MONEY) {
      const p = toPaise(money[k] || '0');
      if (!Number.isFinite(p) || p < 0) return toast(`${label} must be a positive number.`, 'error');
      next[k] = p;
    }
    const badLink = [['Hero button link', next.hero.ctaHref], ['Promo button link', next.promo.href], ['Seasonal link', next.seasonal.href]]
      .find(([, v]) => v && !/^\/(?!\/)|^https:\/\//.test(v));
    if (badLink) return toast(`${badLink[0]} must start with / (a page on this site) or https://`, 'error');
    const badSocial = (['instagram', 'facebook', 'youtube'] as const).find((k) => next.social[k] && !/^https:\/\/[^/]+/.test(next.social[k]));
    if (badSocial) return toast(`The ${badSocial} link must be a full https:// address.`, 'error');
    if (next.analyticsId && !/^G-[A-Z0-9]{4,20}$/.test(next.analyticsId)) return toast('The Google Analytics ID looks like G-XXXXXXXXXX.', 'error');
    if (next.returnWindowDays < 0 || next.returnWindowDays > 90) return toast('Return window must be 0–90 days.', 'error');
    if (next.abandonedCartMinutes < 30) return toast('Abandoned-cart delay must be at least 30 minutes.', 'error');
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'site'), { ...next, updatedAt: Date.now(), updatedBy: user?.uid ?? null });
      clearCatalogCache();
      toast('Settings saved. Prices and fees at checkout are recalculated on the server from these values.');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setSaving(false); }
  };

  const num = (k: 'returnWindowDays' | 'lowStockThreshold' | 'abandonedCartMinutes', label: string, hint?: string) =>
    <Field label={label} hint={hint}><input type="number" min={0} className={inputCls} value={s[k]} onChange={(e) => set(k, Math.max(0, Math.round(Number(e.target.value) || 0)))} /></Field>;

  return (
    <AdminPage title="Store settings" subtitle="Shown on the storefront and used by the server for pricing, COD, returns and alerts."
      actions={<button type="button" className={btn} disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save settings'}</button>}>
      <Panel title="Announcement & homepage">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Announcement bar"><input className={inputCls} value={s.announcement} onChange={(e) => set('announcement', e.target.value)} /></Field>
        </div>
        <HeroSlidesInfo />
      </Panel>
      <Panel title="Promotional banner">
        <div className="grid gap-4 md:grid-cols-2">
          {text('promo', 'title', 'Title')}{text('promo', 'subtitle', 'Subtitle')}
          {text('promo', 'cta', 'Button text')}{text('promo', 'href', 'Button link (e.g. /collections/sale)')}
          <div className="md:col-span-2"><ImageUploadField label="Banner image" aspect="21/9" value={s.promo.image} onChange={(v) => sub('promo', 'image', v)} hint="Portrait photo (4:5, at least 1200 × 1500 px), shown in an arched frame beside the text. Empty uses the DATES denim sherpa photo." /></div>
          <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={s.promo.active} onChange={(e) => sub('promo', 'active', e.target.checked)} /> Show promo banner</label>
        </div>
      </Panel>
      <Panel title="Seasonal collection">
        <div className="grid gap-4 md:grid-cols-2">{text('seasonal', 'title', 'Title')}{text('seasonal', 'subtitle', 'Subtitle')}{text('seasonal', 'href', 'Link')}<div className="md:col-span-2"><ImageUploadField label="Seasonal image" aspect="4/5" value={s.seasonal.image} onChange={(v) => sub('seasonal', 'image', v)} /></div></div>
      </Panel>
      <Panel title="Shipping, COD & returns">
        <div className="grid gap-4 md:grid-cols-3">
          {MONEY.map(([k, label, hint]) => <Field key={k} label={label} hint={hint}><input inputMode="decimal" className={inputCls} value={money[k]} onChange={(e) => setMoney({ ...money, [k]: e.target.value })} /></Field>)}
          {num('returnWindowDays', 'Return window (days)', 'Counted from delivery.')}
          {num('lowStockThreshold', 'Low-stock alert at (units)')}
          {num('abandonedCartMinutes', 'Abandoned-cart reminder after (minutes)', 'Sent once, only to customers who opted in to marketing.')}
        </div>
      </Panel>
      <ShippingSetupCheck />
      <InvoiceSettingsPanel />
      <Panel title="Support & SEO">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Support email"><input type="email" className={inputCls} value={s.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} /></Field>
          <Field label="Support phone"><input className={inputCls} value={s.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} /></Field>
          {text('seo', 'defaultTitle', 'Default page title')}
          <ImageUploadField label="Default social share image" aspect="1200/630" value={s.seo.ogImage} onChange={(v) => sub('seo', 'ogImage', v)} hint="Shown when a page is shared on WhatsApp, Facebook or X. 1200 × 630 px." />
          <div className="md:col-span-2">{text('seo', 'defaultDescription', 'Default meta description', true)}</div>
        </div>
      </Panel>
      <Panel title="Social & analytics">
        <div className="grid gap-4 md:grid-cols-3">
          {(['instagram', 'facebook', 'youtube'] as const).map((k) => (
            <Field key={k} label={`${k === 'youtube' ? 'YouTube' : k[0].toUpperCase() + k.slice(1)} profile link`} hint="https://… · leave empty to hide the icon">
              <input className={inputCls} value={s.social[k]} onChange={(e) => setS({ ...s, social: { ...s.social, [k]: e.target.value.trim() } })} placeholder="https://" />
            </Field>
          ))}
          <Field label="Google Analytics 4 measurement ID" hint="G-XXXXXXXXXX from Google Analytics → Admin → Data streams. Public, not a secret. Visitors are asked before analytics loads. Empty = off.">
            <input className={inputCls} value={s.analyticsId} onChange={(e) => set('analyticsId', e.target.value.trim().toUpperCase())} placeholder="G-…" />
          </Field>
        </div>
      </Panel>
      <Team isOwner={isOwner} />
    </AdminPage>
  );
}

function Team({ isOwner }: { isOwner: boolean }) {
  const toast = useToast();
  const [rows, setRows] = useState<{ id: string; email: string; createdAt: number }[] | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => getDocs(collection(db, 'adminUsers')).then((q) => setRows(q.docs.map((d) => ({ id: d.id, ...(d.data() as { email: string; createdAt: number }) })))).catch(() => setRows([]));
  useEffect(() => { void load(); }, []);
  const change = async (target: string, admin: boolean) => {
    setBusy(true);
    try { await adminApi.setAdminRole({ email: target, admin }); toast(admin ? `${target} is now an admin. They must sign out and in again.` : `Removed admin access for ${target}.`); setEmail(''); await load(); }
    catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Panel title="Team access">
      <p className="mb-3 text-[13px] text-smoke">Admin access is a server-side role (Firebase custom claim). {isOwner ? 'As the owner you can grant or remove it.' : 'Only the store owner can change it.'}</p>
      {isOwner && (
        <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (email) void change(email.trim(), true); }}>
          <input type="email" required className={`${inputCls} w-72`} placeholder="colleague@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email to make admin" />
          <button className={btnGhost} disabled={busy}>Make admin</button>
        </form>
      )}
      <Table head={['Email', 'Since', '']} empty={rows?.length === 0}>
        {rows?.map((r) => <tr key={r.id}><Td>{r.email}</Td><Td>{formatDate(r.createdAt)}</Td><Td className="text-right">{isOwner && <button type="button" className={btnDanger} disabled={busy} onClick={() => confirm(`Remove admin access for ${r.email}?`) && void change(r.email, false)}>Remove</button>}</Td></tr>)}
      </Table>
      <p className="mt-2 text-[12px] text-smoke">The first owner is set with <code>npm run make-admin -- --project &lt;project-id&gt; you@example.com</code> (see docs/DEPLOYMENT.md).</p>
    </Panel>
  );
}

/** Confirms the Shiprocket login works and the pickup address used for every shipment exists (Ludhiana 141008). */
function ShippingSetupCheck() {
  const toast = useToast();
  const [r, setR] = useState<ShippingSetup | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try { setR(await adminApi.shippingSetup()); } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const ok = r?.configured && r.found && r.pinMatches;
  return (
    <Panel title="Shipping (Shiprocket) connection">
      <p className="text-[14px]">Shipments are booked from the pickup address named in the <code>SHIPROCKET_PICKUP_LOCATION</code> setting. This check signs in to Shiprocket and confirms that address exists with PIN 141008.</p>
      <button type="button" className={`${btnGhost} mt-3`} disabled={busy} onClick={() => void check()}>{busy ? 'Checking…' : 'Check Shiprocket setup'}</button>
      {r && (
        <div className="mt-3 text-[14px]">
          {!r.configured ? <p className="text-sale">Shiprocket is not connected yet: add the SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD secrets (see docs/CONFIGURATION.md §5).</p>
            : ok ? <p className="text-ok">✓ Signed in. Pickup “{r.pickup.name}” found at PIN {r.pickup.pincode}.</p>
            : <p className="text-sale">{r.found ? `Pickup “${r.pickup.name}” exists but its PIN is not ${r.pickup.pincode}.` : `No pickup address named “${r.pickup.name}”. Add it in Shiprocket → Settings → Pickup Addresses, or change SHIPROCKET_PICKUP_LOCATION.`}</p>}
          {r.locations.length > 0 && <ul className="mt-2 text-[13px] text-smoke">{r.locations.map((l) => <li key={l.name}>{l.name} · {l.city} {l.pincode}</li>)}</ul>}
        </div>
      )}
    </Panel>
  );
}

/** Read-only view of the homepage campaigns. They live in code (frontend/src/config/heroSlides.ts), so the copy and
 *  the DATES product photos stay exactly as approved. The old hero video/poster/text fields stay in the saved settings
 *  untouched (nothing is deleted), but the homepage no longer shows them. */
function HeroSlidesInfo() {
  return (
    <div className="mt-6 border-t border-line pt-5">
      <p className="text-[13px] font-medium">Homepage campaign carousel ({HERO_SLIDES.length} campaigns)</p>
      <p className="mt-1 text-[13px] text-smoke">Each campaign shows two DATES product photos with its headline and two buttons; the garments' names and prices are read live from the catalogue. To change the copy, links or photos, edit <code className="rounded bg-cream px-1">frontend/src/config/heroSlides.ts</code>.</p>
      <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {HERO_SLIDES.map((sl) => (
          <li key={sl.id} className="overflow-hidden rounded-lg border border-line bg-paper">
            <div className="grid aspect-[4/5] grid-cols-2 gap-px bg-bone">
              {sl.looks.map((l) => <ResponsiveImage key={l.slug} src={l.image.src} alt="" sizes="100px" style={{ objectPosition: l.image.position }} className="h-full w-full object-cover" />)}
            </div>
            <div className="p-2.5 text-[12px]"><p className="text-smoke">{sl.number}. {sl.collection}</p><p className="mt-0.5 font-medium leading-snug">{sl.headline}</p><p className="mt-0.5 text-smoke">Worn: {sl.looks.map((l) => l.name).join(', ')}</p></div>
          </li>
        ))}
      </ol>
    </div>
  );
}
