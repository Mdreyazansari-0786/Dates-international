import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  GST_STATE_CODES, INDIAN_STATES, PAN_RE, gstinValid, invoiceSettingsMissing, type InvoiceSettings,
} from '@shared';
import { callable, db, errorMessage } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { Field, Panel, btn, inputCls, toPaise, toRupees } from './ui';

type Loaded = { settings: InvoiceSettings; missing: string[] };
const getSettings = callable<void, Loaded>('adminGetInvoiceSettings');
const saveSettings = callable<Omit<InvoiceSettings, 'stateCode' | 'updatedAt' | 'updatedBy'>, { ok: true; missing: string[] }>('adminSaveInvoiceSettings');

/**
 * Admin → Settings → Invoice & business details. The seller's legal and tax details printed on every tax invoice.
 * Stored in adminConfig/invoice (admins can read it, customers cannot); only the store owner can change it, through
 * the adminSaveInvoiceSettings function, which validates PAN and GSTIN (check digit, PAN inside the GSTIN, state code).
 * No value is filled in for the owner: invoices are only issued once every required detail is entered and confirmed.
 */
export function InvoiceSettingsPanel() {
  const toast = useToast();
  const { isOwner } = useAuth();
  const [v, setV] = useState<InvoiceSettings | null>(null);
  const [threshold, setThreshold] = useState('');
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getSettings().then((r) => { setV(r.settings); setThreshold(toRupees(r.settings.gst.threshold)); }, (e) => setError(errorMessage(e)));
    getDocs(collection(db, 'categories')).then((q) => setCats(q.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? d.id) })).sort((a, b) => a.name.localeCompare(b.name))), () => setCats([]));
  }, []);

  if (error) return <Panel title="Invoice & business details"><p className="text-[14px] text-sale">{error}</p></Panel>;
  if (!v) return <Panel title="Invoice & business details"><p className="text-[14px] text-smoke">Loading…</p></Panel>;

  const ro = !isOwner;
  const set = <K extends keyof InvoiceSettings>(k: K, val: InvoiceSettings[K]) => setV({ ...v, [k]: val, ...(k !== 'confirmed' ? { confirmed: false } : {}) });
  const code = v.state ? GST_STATE_CODES[v.state] ?? '' : '';
  const missing = invoiceSettingsMissing({ ...v, stateCode: code, gst: { ...v.gst, threshold: toPaise(threshold || '0') } });
  const panBad = v.pan !== '' && !PAN_RE.test(v.pan);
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
          <Field label="GSTIN" hint={gstBad ? 'This GSTIN is not valid: check each character.' : 'Checked for typing mistakes (check digit, PAN and state code).'}>
            <input className={inputCls} value={v.gstin} maxLength={15} onChange={(e) => set('gstin', e.target.value.toUpperCase().trim())} aria-invalid={gstBad} autoComplete="off" spellCheck={false} />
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
          {cats.length > 0 && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {cats.map((c) => (
                <Field key={c.id} label={`HSN: ${c.name}`}>
                  <input inputMode="numeric" className={inputCls} value={v.hsnByCategory[c.id] ?? ''}
                    onChange={(e) => { const h = { ...v.hsnByCategory }; const val = e.target.value.replace(/\D/g, ''); if (val) h[c.id] = val; else delete h[c.id]; set('hsnByCategory', h); }} />
                </Field>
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

