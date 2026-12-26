import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  GST_STATE_CODES, HSN_HEADINGS, INDIAN_STATES, PAN_RE, gstinValid, invoiceSettingsMissing, parseBusinessDetails, stateForGstin, suggestedHsn,
  type InvoiceSettings, type PastedBusinessDetails,
} from '@shared';
import { callable, db, errorMessage } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { Field, Panel, btn, btnGhost, inputCls, toPaise, toRupees } from './ui';

type Cat = { id: string; name: string; gender: string; parentId: string | null; order: number };
const PASTED_LABELS: Record<keyof PastedBusinessDetails, string> = {
  legalName: 'legal name', tradeName: 'trade name', address: 'address', state: 'state', pan: 'PAN', gstin: 'GSTIN',
  signatory: 'signatory', supportEmail: 'email', supportPhone: 'phone', invoicePrefix: 'invoice prefix',
};
const GENDER_GROUPS = [['men', 'Men'], ['women', 'Women'], ['kids', 'Kids']] as const;

type Loaded = { settings: InvoiceSettings; missing: string[] };
const getSettings = callable<void, Loaded>('adminGetInvoiceSettings');
const saveSettings = callable<Omit<InvoiceSettings, 'stateCode' | 'updatedAt' | 'updatedBy'>, { ok: true; missing: string[] }>('adminSaveInvoiceSettings');

/**
 * Admin → Settings → Invoice & business details. The seller's legal and tax details printed on every tax invoice.
 * Stored in adminConfig/invoice (admins can read it, customers cannot); only the store owner can change it, through
 * the adminSaveInvoiceSettings function, which validates PAN and GSTIN (check digit, PAN inside the GSTIN, state code).
 * No value is filled in for the owner: invoices are only issued once every required detail is entered and confirmed.
 * "Paste details" fills the form from a "Label: value" list or the text of the GST certificate (parseBusinessDetails);
 * a valid GSTIN also fills an empty PAN and state, since both are part of it.
 */
export function InvoiceSettingsPanel() {
  const toast = useToast();
  const { isOwner } = useAuth();
  const [v, setV] = useState<InvoiceSettings | null>(null);
  const [threshold, setThreshold] = useState('');
  const [cats, setCats] = useState<Cat[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);

  useEffect(() => {
    getSettings().then((r) => { setV(r.settings); setThreshold(toRupees(r.settings.gst.threshold)); setPasteOpen(!r.settings.legalName.trim()); }, (e) => setError(errorMessage(e)));
    getDocs(collection(db, 'categories')).then((q) => setCats(q.docs.map((d) => {
      const c = d.data();
      return { id: d.id, name: String(c.name ?? d.id), gender: String(c.gender ?? ''), parentId: (c.parentId as string | null) ?? null, order: Number(c.order ?? 0) };
    }).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))), () => setCats([]));
  }, []);

  if (error) return <Panel title="Invoice & business details"><p className="text-[14px] text-sale">{error}</p></Panel>;
  if (!v) return <Panel title="Invoice & business details"><p className="text-[14px] text-smoke">Loading…</p></Panel>;

  const ro = !isOwner;
  const set = <K extends keyof InvoiceSettings>(k: K, val: InvoiceSettings[K]) => setV({ ...v, [k]: val, ...(k !== 'confirmed' ? { confirmed: false } : {}) });
  const code = v.state ? GST_STATE_CODES[v.state] ?? '' : '';
  const missing = invoiceSettingsMissing({ ...v, stateCode: code, gst: { ...v.gst, threshold: toPaise(threshold || '0') } });
  const panBad = v.pan !== '' && !PAN_RE.test(v.pan);
  // products always sit in a sub-category (e.g. men-jackets), so those are the ones that need an HSN code
  const subcats = cats.filter((c) => c.parentId);
  const groups = [
    ...GENDER_GROUPS.map(([g, label]) => ({ label, items: subcats.filter((c) => c.gender === g) })),
    { label: 'Other', items: subcats.filter((c) => !GENDER_GROUPS.some(([g]) => g === c.gender)) },
  ].filter((g) => g.items.length > 0);
  const withSuggestedHsn = (current: Record<string, string>) => {
    const h = { ...current };
    let n = 0;
    for (const c of subcats) {
      const sug = suggestedHsn(c.id);
      if (sug && !h[c.id]) { h[c.id] = sug.code; n += 1; }
    }
    return { h, n };
  };
  const fillSuggested = () => {
    const { h, n } = withSuggestedHsn(v.hsnByCategory);
    if (!n) return toast('Every category already has an HSN code.');
    set('hsnByCategory', h);
    toast(`Filled ${n} HSN code${n === 1 ? '' : 's'}. Check them, then save.`);
  };
  const applyPaste = () => {
    const found = parseBusinessDetails(paste);
    const keys = (Object.keys(PASTED_LABELS) as (keyof PastedBusinessDetails)[]).filter((k) => found[k] !== undefined); // in form order
    if (!keys.length) return toast('No details found. Paste lines such as "Legal name: …" and "GSTIN: …", or the text of the GST certificate.', 'error');
    const { h, n } = withSuggestedHsn(v.hsnByCategory);
    setV({ ...v, ...found, hsnByCategory: h, confirmed: false });
    setPaste('');
    setPasteOpen(false);
    toast(`Filled ${keys.map((k) => PASTED_LABELS[k]).join(', ')}${n ? ` and ${n} HSN code${n === 1 ? '' : 's'}` : ''}. Check them, tick the confirmation, then save.`);
  };
  const setGstin = (raw: string) => {
    const g = raw.toUpperCase().replace(/\s/g, '');
    const ok = gstinValid(g);
    setV({ ...v, gstin: g, confirmed: false, ...(ok && !v.pan ? { pan: g.slice(2, 12) } : {}), ...(ok && !v.state ? { state: stateForGstin(g) } : {}) });
  };
  const setHsn = (id: string, raw: string) => {
    const h = { ...v.hsnByCategory };
    const val = raw.replace(/\D/g, '').slice(0, 8);
    if (val) h[id] = val; else delete h[id];
    set('hsnByCategory', h);
  };
  const hsnHint = (id: string) => {
    const cur = v.hsnByCategory[id] ?? '';
    const sug = suggestedHsn(id);
    if (cur && HSN_HEADINGS[cur]) return HSN_HEADINGS[cur] + (sug && sug.code !== cur ? ` · suggested ${sug.code}` : '');
    if (sug) return `Suggested ${sug.code}: ${sug.covers}`;
    return undefined;
  };
  const gstBad = v.gstin !== '' && !gstinValid(v.gstin);

  const save = async () => {
    setSaving(true);
    try {
      const { stateCode: _c, updatedAt: _u, updatedBy: _b, ...rest } = v;
      const r = await saveSettings({ ...rest, gst: { ...v.gst, threshold: toPaise(threshold || '0') } });
      setV({ ...v, stateCode: code });
      toast(r.missing.length ? `Saved. Invoices start once these are done: ${r.missing.join(', ')}.` : 'Saved. New invoices use these details.');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setSaving(false); }
  };

  return (
    <Panel title="Invoice & business details"
      actions={!ro && <button type="button" className={`${btn} shrink-0 whitespace-nowrap`} disabled={saving} onClick={() => void save()} aria-label={saving ? undefined : 'Save invoice details'}>
        {saving ? 'Saving…' : <><span className="sm:hidden">Save</span><span className="hidden sm:inline">Save invoice details</span></>}
      </button>}>
      <div className="space-y-5 text-[14px]">
        <div className={`rounded-lg border px-4 py-3 ${missing.length ? 'border-champagne/60 bg-[#fbf3e2]' : 'border-ok/30 bg-ok/5'}`} role="status">
          {missing.length
            ? <><p className="font-semibold">Tax invoices are not being issued yet</p><p className="text-smoke">Still needed: {missing.join(' · ')}. Until then customers see an order summary, and no invoice numbers are used.</p></>
            : <p className="font-semibold">Tax invoices are being issued with these details.</p>}
        </div>
        {ro && <p className="text-smoke">Only the store owner can change these details.</p>}

        {!ro && (
          <details className="rounded-lg border border-line bg-paper px-4 py-3" open={pasteOpen} onToggle={(e) => setPasteOpen(e.currentTarget.open)}>
            <summary className="cursor-pointer font-medium">Paste details</summary>
            <p className="mt-2 text-[13px] text-smoke">Paste a list with one detail per line (for example <span className="whitespace-nowrap">&quot;Legal name: …&quot;</span>, <span className="whitespace-nowrap">&quot;GSTIN: …&quot;</span>), or the text copied from your GST registration certificate. The form below is filled in, and empty HSN codes get the suggested ones. Nothing is saved until you check the form, tick the confirmation and save.</p>
            <textarea aria-label="Paste details" rows={5} className="field mt-3 min-h-[120px] py-2 text-[14px]" value={paste} onChange={(e) => setPaste(e.target.value)}
              placeholder={'Legal name: …\nTrade name: …\nRegistered address: …\nGSTIN: …'} spellCheck={false} />
            <button type="button" className={`${btnGhost} mt-3`} disabled={!paste.trim()} onClick={applyPaste}>Fill the form</button>
          </details>
        )}

        <fieldset disabled={ro} className="grid gap-4 md:grid-cols-2">
          <Field label="Legal name (as on the GST certificate)" hint="For a proprietorship this is the proprietor's own name; the shop name goes under trade name.">
            <input className={inputCls} value={v.legalName} onChange={(e) => set('legalName', e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Trade name (optional)"><input className={inputCls} value={v.tradeName} onChange={(e) => set('tradeName', e.target.value)} autoComplete="off" /></Field>
          <div className="md:col-span-2">
            <Field label="Registered address (principal place of business)">
              <textarea rows={3} className="field min-h-[84px] py-2 text-[14px]" value={v.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
          </div>
          <Field label="State" hint={code ? `GST state code ${code}` : undefined}>
            <select className={inputCls} value={v.state} onChange={(e) => set('state', e.target.value)}>
              <option value="">Choose…</option>
              {INDIAN_STATES.filter((s) => GST_STATE_CODES[s]).map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="PAN" hint={panBad ? 'PAN is 10 characters: 5 letters, 4 digits, 1 letter.' : undefined}>
            <input className={inputCls} value={v.pan} maxLength={10} onChange={(e) => set('pan', e.target.value.toUpperCase().trim())} aria-invalid={panBad} autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="GSTIN" hint={gstBad ? 'This GSTIN is not valid: check each character.' : 'Checked for typing mistakes (check digit, PAN and state code). A valid GSTIN fills in an empty PAN and state.'}>
            <input className={inputCls} value={v.gstin} maxLength={15} onChange={(e) => setGstin(e.target.value)} aria-invalid={gstBad} autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Authorised signatory (optional)" hint="Printed under the signature line, e.g. Proprietor.">
            <input className={inputCls} value={v.signatory} onChange={(e) => set('signatory', e.target.value)} />
          </Field>
          <Field label="Contact email on invoices"><input type="email" className={inputCls} value={v.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} /></Field>
          <Field label="Contact phone on invoices"><input className={inputCls} value={v.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} inputMode="tel" /></Field>
          <Field label="Invoice number prefix" hint={`Numbers look like ${v.invoicePrefix || 'DI'}/26-27/00001 and restart each financial year (April).`}>
            <input className={inputCls} value={v.invoicePrefix} maxLength={4} onChange={(e) => set('invoicePrefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
          </Field>
        </fieldset>

        <fieldset disabled={ro} className="border-t border-line pt-5">
          <legend className="sr-only">GST rates and HSN codes</legend>
          <p className="font-medium">GST rates and HSN codes</p>
          <p className="mt-1 text-[13px] text-smoke">Prices on the site include GST; the invoice only shows how much of each price is tax. Defaults follow the rates from 22 September 2025: 5% on garments up to ₹2,500 per piece, 18% above. Please confirm the rates and HSN codes with your accountant.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Field label="Lower rate (%)"><input inputMode="decimal" className={inputCls} value={v.gst.lowRate} onChange={(e) => set('gst', { ...v.gst, lowRate: Number(e.target.value) || 0 })} /></Field>
            <Field label="Up to (₹ per piece, before tax)"><input inputMode="decimal" className={inputCls} value={threshold} onChange={(e) => { setThreshold(e.target.value); set('gst', v.gst); }} /></Field>
            <Field label="Higher rate (%)"><input inputMode="decimal" className={inputCls} value={v.gst.highRate} onChange={(e) => set('gst', { ...v.gst, highRate: Number(e.target.value) || 0 })} /></Field>
            <Field label="Default HSN code" hint="4, 6 or 8 digits. Used where a category has none."><input inputMode="numeric" className={inputCls} value={v.defaultHsn} onChange={(e) => set('defaultHsn', e.target.value.replace(/\D/g, ''))} /></Field>
          </div>
          {groups.length > 0 && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] text-smoke">HSN code per category. Suggested codes are 4-digit headings (enough on invoices for a turnover up to ₹5 crore); unisex kids&apos; wear goes under the women&apos;s / girls&apos; heading.</p>
                {!ro && <button type="button" className={`${btnGhost} shrink-0`} onClick={fillSuggested}>Fill suggested HSN codes</button>}
              </div>
              {groups.map((g) => (
                <div key={g.label}>
                  <p className="label mb-2">{g.label}</p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {g.items.map((c) => (
                      <Field key={c.id} label={`HSN: ${g.label === 'Other' ? '' : `${g.label} · `}${c.name}`} hint={hsnHint(c.id)}>
                        <input inputMode="numeric" className={inputCls} value={v.hsnByCategory[c.id] ?? ''} onChange={(e) => setHsn(c.id, e.target.value)} />
                      </Field>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        <label className="flex items-start gap-3 border-t border-line pt-5">
          <input type="checkbox" className="mt-1" disabled={ro} checked={v.confirmed} onChange={(e) => set('confirmed', e.target.checked)} />
          <span>I have checked these details against the GST registration certificate. <span className="text-smoke">Invoices are issued only while this is ticked; changing any detail clears it.</span></span>
        </label>
        {v.updatedAt && <p className="text-[12px] text-smoke">Last saved {formatDate(v.updatedAt, true)}{v.updatedBy ? ` by ${v.updatedBy}` : ''}. Invoices already issued keep the details they were issued with.</p>}
      </div>
    </Panel>
  );
}

