import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import type { Address } from '@shared';
import { db } from '@/lib/firebase';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { AddressForm, emptyAddress, formatAddress, validateAddress } from '@/components/AddressForm';
import { Modal } from '@/components/Modal';

export default function Addresses() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const list = profile?.addresses ?? [];
  const [editing, setEditing] = useState<{ idx: number | null; value: Address } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof Address, string>>>({});
  const save = async (next: Address[]) => {
    if (!user) return;
    try { await updateDoc(doc(db, 'users', user.uid), { addresses: next, updatedAt: Date.now() }); }
    catch (e) { toast(errorMessage(e), 'error'); throw e; }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const errs = validateAddress(editing.value); setErrors(errs);
    if (Object.keys(errs).length) return;
    let next = editing.idx == null ? [...list, editing.value] : list.map((a, i) => (i === editing.idx ? editing.value : a));
    if (next.length > 10) return toast('You can save up to 10 addresses.', 'error');
    if (!next.some((a) => a.isDefault)) next = next.map((a, i) => ({ ...a, isDefault: i === 0 }));
    await save(next).then(() => { setEditing(null); toast('Address saved', 'ok'); }).catch(() => {});
  };
  return (
    <div>
      <div className="mb-8 flex items-center justify-between"><h1 className="display text-4xl">Addresses</h1><button type="button" className="btn-dark btn-sm" onClick={() => { setErrors({}); setEditing({ idx: null, value: { ...emptyAddress(), name: profile?.name ?? '' } }); }}>Add address</button></div>
      {list.length === 0 ? <p className="text-smoke">No saved addresses yet.</p> : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {list.map((a, i) => (
            <li key={i} className="border border-line p-5 text-[14px]">
              <p className="font-medium">{a.name}{a.isDefault && <span className="ml-2 text-[11px] uppercase tracking-wider text-smoke">Default</span>}</p>
              <p className="mt-1 text-smoke">{formatAddress(a)}</p><p className="text-smoke">{a.phone}</p>
              <div className="mt-4 flex gap-4 text-[13px]">
                <button type="button" className="link" onClick={() => { setErrors({}); setEditing({ idx: i, value: a }); }}>Edit</button>
                {!a.isDefault && <button type="button" className="link" onClick={() => void save(list.map((x, k) => ({ ...x, isDefault: k === i })))}>Make default</button>}
                <button type="button" className="link text-sale" onClick={() => { const next = list.filter((_, k) => k !== i); if (next.length && !next.some((x) => x.isDefault)) next[0] = { ...next[0], isDefault: true }; void save(next); }}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.idx == null ? 'New address' : 'Edit address'} wide>
        {editing && <form onSubmit={submit} className="space-y-6 p-6"><AddressForm value={editing.value} onChange={(v) => setEditing({ ...editing, value: v })} errors={errors} /><button className="btn-dark">Save address</button></form>}
      </Modal>
    </div>
  );
}
