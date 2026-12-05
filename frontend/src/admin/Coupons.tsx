import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, setDoc } from 'firebase/firestore';
import type { Coupon } from '@shared';
import { formatINR } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useSite } from '@/context/Settings';
import { useToast } from '@/context/Toast';
import { AdminPage, Field, Panel, Table, Td, btn, btnGhost, inputCls, toPaise, toRupees } from './ui';

const toDateInput = (ms: number | null) => (ms ? new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromDateInput = (s: string) => (s ? new Date(s).getTime() : null);

export default function Coupons() {
  const toast = useToast();
  const { categories } = useSite();
  const [list, setList] = useState<Coupon[]>([]);
  const [edit, setEdit] = useState<(Coupon & { _new?: boolean; _value?: string; _min?: string; _max?: string; _products?: string }) | null>(null);
  const load = () => getDocs(collection(db, 'coupons')).then((s) => setList(s.docs.map((d) => d.data() as Coupon).sort((a, b) => a.code.localeCompare(b.code)))).catch((e) => toast(errorMessage(e), 'error'));
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const startNew = () => setEdit({ code: '', type: 'percent', value: 10, description: '', minCartValue: 0, maxDiscount: null, startsAt: null, endsAt: null, usageLimit: null, usedCount: 0, perCustomerLimit: 1, categoryIds: [], productIds: [], firstOrderOnly: false, active: true, _new: true, _value: '10', _min: '0', _max: '', _products: '' });
  const startEdit = (c: Coupon) => setEdit({ ...c, _value: c.type === 'fixed' ? toRupees(c.value) : String(c.value), _min: toRupees(c.minCartValue), _max: toRupees(c.maxDiscount), _products: (c.productIds ?? []).join(', ') });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const code = edit.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return toast('Code: 3–30 letters, numbers, - or _', 'error');
    if (edit._new && list.some((c) => c.code === code)) return toast('That code already exists', 'error');
    const value = edit.type === 'fixed' ? toPaise(edit._value ?? '') : Math.round(Number(edit._value));
    if (!value || value <= 0 || (edit.type === 'percent' && value > 100)) return toast('Enter a valid discount value', 'error');
    const data: Coupon = {
      code, type: edit.type, value, description: edit.description ?? '', minCartValue: toPaise(edit._min || '0') || 0,
      maxDiscount: edit._max ? toPaise(edit._max) : null, startsAt: edit.startsAt, endsAt: edit.endsAt,
      usageLimit: edit.usageLimit || null, usedCount: edit.usedCount ?? 0, perCustomerLimit: edit.perCustomerLimit || null,
      categoryIds: edit.categoryIds ?? [], productIds: (edit._products ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      firstOrderOnly: edit.firstOrderOnly, active: edit.active,
    };
    try { await setDoc(doc(db, 'coupons', code), data, { merge: true }); toast('Coupon saved', 'ok'); setEdit(null); await load(); }
    catch (e2) { toast(errorMessage(e2), 'error'); }
  };

  return (
    <AdminPage title="Coupons" subtitle="All conditions are re-validated on the server at checkout." actions={<button type="button" className={btn} onClick={startNew}>New coupon</button>}>
      {edit && (
        <Panel title={edit._new ? 'New coupon' : `Edit ${edit.code}`}>
          <form onSubmit={save} className="grid gap-4 md:grid-cols-4">
            <Field label="Code"><input className={`${inputCls} uppercase`} value={edit.code} disabled={!edit._new} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} /></Field>
            <Field label="Type"><select className={inputCls} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as Coupon['type'] })}><option value="percent">Percentage</option><option value="fixed">Fixed amount</option></select></Field>
            <Field label={edit.type === 'percent' ? 'Percent off' : 'Amount off (₹)'}><input className={inputCls} inputMode="decimal" value={edit._value} onChange={(e) => setEdit({ ...edit, _value: e.target.value })} /></Field>
            <Field label="Max discount (₹, optional)"><input className={inputCls} inputMode="decimal" value={edit._max} onChange={(e) => setEdit({ ...edit, _max: e.target.value })} /></Field>
            <Field label="Minimum bag value (₹)"><input className={inputCls} inputMode="decimal" value={edit._min} onChange={(e) => setEdit({ ...edit, _min: e.target.value })} /></Field>
            <Field label="Starts"><input type="datetime-local" className={inputCls} value={toDateInput(edit.startsAt)} onChange={(e) => setEdit({ ...edit, startsAt: fromDateInput(e.target.value) })} /></Field>
            <Field label="Expires"><input type="datetime-local" className={inputCls} value={toDateInput(edit.endsAt)} onChange={(e) => setEdit({ ...edit, endsAt: fromDateInput(e.target.value) })} /></Field>
            <Field label="Total uses (blank = unlimited)"><input className={inputCls} inputMode="numeric" value={edit.usageLimit ?? ''} onChange={(e) => setEdit({ ...edit, usageLimit: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Uses per customer"><input className={inputCls} inputMode="numeric" value={edit.perCustomerLimit ?? ''} onChange={(e) => setEdit({ ...edit, perCustomerLimit: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Only for categories (optional)">
              <select multiple className="field h-28 text-[13px]" value={edit.categoryIds ?? []} onChange={(e) => setEdit({ ...edit, categoryIds: Array.from(e.target.selectedOptions).map((o) => o.value) })}>
                {categories.filter((c) => c.parentId).map((c) => <option key={c.id} value={c.id}>{c.parentId} › {c.name}</option>)}
              </select>
            </Field>
            <Field label="Only for product IDs (comma-separated)"><input className={inputCls} value={edit._products} onChange={(e) => setEdit({ ...edit, _products: e.target.value })} /></Field>
            <Field label="Description (shown to customers)"><input className={inputCls} value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <div className="flex flex-col gap-2 pt-5 text-[14px]">
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-ink" checked={edit.firstOrderOnly} onChange={(e) => setEdit({ ...edit, firstOrderOnly: e.target.checked })} />First order only</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-ink" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Active</label>
            </div>
            <div className="flex items-end gap-2 md:col-span-4"><button className={btn}>Save coupon</button><button type="button" className={btnGhost} onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </Panel>
      )}
      <Table head={['Code', 'Discount', 'Conditions', 'Validity', 'Used', 'Status', '']} empty={!list.length}>
        {list.map((c) => (
          <tr key={c.code}>
            <Td className="font-mono font-semibold">{c.code}{(c as Coupon & { isDemo?: boolean }).isDemo && <span className="ml-1 text-[10px] font-normal text-smoke">DEMO</span>}</Td>
            <Td>{c.type === 'percent' ? `${c.value}%` : formatINR(c.value)}{c.maxDiscount ? ` (max ${formatINR(c.maxDiscount)})` : ''}</Td>
            <Td className="text-[12px]">{[c.minCartValue ? `min ${formatINR(c.minCartValue)}` : '', c.firstOrderOnly ? 'first order' : '', c.categoryIds?.length ? `${c.categoryIds.length} categories` : '', c.productIds?.length ? `${c.productIds.length} products` : '', c.perCustomerLimit ? `${c.perCustomerLimit}/customer` : ''].filter(Boolean).join(' · ') || '—'}</Td>
            <Td className="text-[12px]">{c.startsAt ? new Date(c.startsAt).toLocaleDateString('en-IN') : 'now'} → {c.endsAt ? new Date(c.endsAt).toLocaleDateString('en-IN') : 'no expiry'}</Td>
            <Td>{c.usedCount}{c.usageLimit ? ` / ${c.usageLimit}` : ''}</Td>
            <Td>{c.active ? 'Active' : <span className="text-smoke">Paused</span>}</Td>
            <Td className="whitespace-nowrap text-right"><button type="button" className="text-[12px] link" onClick={() => startEdit(c)}>Edit</button> · <button type="button" className="text-[12px] text-sale" onClick={() => { if (confirm(`Delete ${c.code}?`)) void deleteDoc(doc(db, 'coupons', c.code)).then(load); }}>Delete</button></Td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
