import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import type { Product, ProductVariant } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useSite } from '@/context/Settings';
import { useToast } from '@/context/Toast';
import { downloadCsv, formatDate } from '@/lib/util';
import { adminApi } from './adminApi';
import { Modal } from '@/components/Modal';
import { AdminPage, Table, Td, btn, btnGhost, inputCls } from './ui';

interface Movement { id: string; delta: number; type: string; stockAfter: number; by: string; note?: string; orderId?: string; at: number }

export default function Inventory() {
  const [sp] = useSearchParams();
  const { settings } = useSite();
  const toast = useToast();
  const [variants, setVariants] = useState<ProductVariant[] | null>(null);
  const [products, setProducts] = useState<Map<string, Product>>(new Map());
  const [q, setQ] = useState('');
  const [low, setLow] = useState(sp.get('low') === '1');
  const [adjust, setAdjust] = useState<ProductVariant | null>(null);
  const [history, setHistory] = useState<{ v: ProductVariant; rows: Movement[] } | null>(null);

  const load = async () => {
    const [vs, ps] = await Promise.all([getDocs(collection(db, 'productVariants')), getDocs(collection(db, 'products'))]);
    setVariants(vs.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductVariant, 'id'>) })));
    setProducts(new Map(ps.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<Product, 'id'>) } as Product])));
  };
  useEffect(() => { void load(); }, []);

  const rows = useMemo(() => (variants ?? [])
    .filter((v) => !low || v.stock <= settings.lowStockThreshold)
    .filter((v) => !q || `${v.sku} ${products.get(v.productId)?.name ?? ''} ${v.colour} ${v.size}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.stock - b.stock || a.sku.localeCompare(b.sku)), [variants, products, q, low, settings.lowStockThreshold]);

  const openHistory = async (v: ProductVariant) => {
    try {
      const s = await getDocs(query(collection(db, 'inventoryMovements'), where('variantId', '==', v.id), orderBy('at', 'desc'), limit(50)));
      setHistory({ v, rows: s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Movement, 'id'>) })) });
    } catch (e) { toast(errorMessage(e), 'error'); }
  };

  return (
    <AdminPage title="Inventory" subtitle={`Low-stock threshold: ${settings.lowStockThreshold} units (change in Settings).`}
      actions={<button type="button" className={btnGhost} onClick={() => downloadCsv('dates-inventory.csv', [['SKU', 'Product', 'Colour', 'Size', 'Stock', 'Active'], ...rows.map((v) => [v.sku, products.get(v.productId)?.name ?? '', v.colour, v.size, v.stock, v.active !== false ? 'yes' : 'no'])])}>Export CSV</button>}>
      <div className="flex flex-wrap items-center gap-4">
        <input className={`${inputCls} w-72`} placeholder="Search SKU, product, colour, size" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search inventory" />
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="accent-ink" checked={low} onChange={(e) => setLow(e.target.checked)} />Low / out of stock only</label>
        <span className="text-[13px] text-smoke">{rows.length} variants · {rows.filter((v) => v.stock <= 0).length} out of stock</span>
      </div>
      <Table head={['SKU', 'Product', 'Colour', 'Size', 'Stock', '']} empty={variants !== null && !rows.length}>
        {rows.slice(0, 500).map((v) => (
          <tr key={v.id} className="hover:bg-bone">
            <Td className="font-mono text-[12px]">{v.sku}</Td><Td>{products.get(v.productId)?.name ?? v.productId}</Td><Td>{v.colour}</Td><Td>{v.size}</Td>
            <Td className={v.stock <= 0 ? 'font-semibold text-sale' : v.stock <= settings.lowStockThreshold ? 'font-semibold text-champagne-dark' : ''}>{v.stock <= 0 ? 'Out of stock' : v.stock}</Td>
            <Td className="whitespace-nowrap text-right"><button type="button" className="text-[12px] link" onClick={() => setAdjust(v)}>Adjust</button> · <button type="button" className="text-[12px] link" onClick={() => void openHistory(v)}>History</button></Td>
          </tr>
        ))}
      </Table>
      <AdjustDialog v={adjust} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); void load(); }} />
      <Modal open={Boolean(history)} onClose={() => setHistory(null)} title={`History · ${history?.v.sku ?? ''}`} wide>
        <div className="p-4"><Table head={['When', 'Change', 'After', 'Type', 'By', 'Note']} empty={!history?.rows.length}>
          {history?.rows.map((m) => <tr key={m.id}><Td>{formatDate(m.at, true)}</Td><Td className={m.delta < 0 ? 'text-sale' : 'text-ok'}>{m.delta > 0 ? `+${m.delta}` : m.delta}</Td><Td>{m.stockAfter}</Td><Td>{m.type}</Td><Td>{m.by}</Td><Td>{m.note ?? m.orderId ?? ''}</Td></tr>)}
        </Table></div>
      </Modal>
    </AdminPage>
  );
}

function AdjustDialog({ v, onClose, onDone }: { v: ProductVariant | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<'delta' | 'set'>('delta');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setValue(''); setNote(''); setMode('delta'); }, [v]);
  return (
    <Modal open={Boolean(v)} onClose={onClose} title={`Adjust stock · ${v?.sku ?? ''}`}>
      <form className="space-y-4 p-6" onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(value);
        if (!v || !Number.isInteger(n)) return toast('Enter a whole number', 'error');
        setBusy(true);
        try { const r = await adminApi.adjustStock({ variantId: v.id, mode, value: n, note: note.trim() || undefined }); toast(`Stock is now ${r.stock}`, 'ok'); onDone(); }
        catch (e2) { toast(errorMessage(e2), 'error'); } finally { setBusy(false); }
      }}>
        <p className="text-[14px]">Current stock: <strong>{v?.stock}</strong></p>
        <div className="flex gap-4 text-[14px]"><label className="flex items-center gap-2"><input type="radio" checked={mode === 'delta'} onChange={() => setMode('delta')} className="accent-ink" />Add / remove</label><label className="flex items-center gap-2"><input type="radio" checked={mode === 'set'} onChange={() => setMode('set')} className="accent-ink" />Set exact count</label></div>
        <input className={inputCls} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === 'delta' ? 'e.g. 12 or -3' : 'e.g. 40'} aria-label="Quantity" />
        <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (e.g. new stock received, damaged)" aria-label="Reason" maxLength={200} />
        <button className={btn} disabled={busy}>{busy ? 'Saving…' : 'Save adjustment'}</button>
      </form>
    </Modal>
  );
}
