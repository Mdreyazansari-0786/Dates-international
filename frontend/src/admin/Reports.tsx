import { useEffect, useMemo, useState } from 'react';
import { formatINR } from '@shared';
import { errorMessage } from '@/lib/firebase';
import { downloadCsv } from '@/lib/util';
import { useSite } from '@/context/Settings';
import { adminApi, type SalesReport } from './adminApi';
import { AdminPage, BarChart, Field, Panel, Stat, Table, Td, btn, btnGhost, inputCls } from './ui';

const IST = 5.5 * 3600000;
const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`).getTime();
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`).getTime();
const isoIST = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);

const PRESETS: [string, () => [string, string]][] = [
  ['Today', () => [isoIST(Date.now()), isoIST(Date.now())]],
  ['Last 7 days', () => [isoIST(Date.now() - 6 * 86400000), isoIST(Date.now())]],
  ['Last 30 days', () => [isoIST(Date.now() - 29 * 86400000), isoIST(Date.now())]],
  ['This month', () => { const t = isoIST(Date.now()); return [`${t.slice(0, 8)}01`, t]; }],
  ['Last 90 days', () => [isoIST(Date.now() - 89 * 86400000), isoIST(Date.now())]],
];

export default function Reports() {
  const { categories } = useSite();
  const [[from, to], setRange] = useState(PRESETS[2][1]());
  const [group, setGroup] = useState<'day' | 'week' | 'month'>('day');
  const [r, setR] = useState<SalesReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (f = from, t = to) => {
    setBusy(true); setErr('');
    try { setR(await adminApi.salesReport({ from: dayStart(f), to: dayEnd(t) })); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void run(); }, []);

  const series = useMemo(() => {
    if (!r) return [];
    const m = new Map<string, { label: string; orders: number; gross: number; net: number }>();
    for (const d of r.byDay) {
      const dt = new Date(`${d.date}T00:00:00Z`);
      let key = d.date;
      if (group === 'month') key = d.date.slice(0, 7);
      if (group === 'week') { const day = (dt.getUTCDay() + 6) % 7; key = new Date(dt.getTime() - day * 86400000).toISOString().slice(0, 10); }
      const cur = m.get(key) ?? { label: group === 'week' ? `wk ${key}` : key, orders: 0, gross: 0, net: 0 };
      cur.orders += d.orders; cur.gross += d.gross; cur.net += d.net; m.set(key, cur);
    }
    return [...m.values()];
  }, [r, group]);

  const catName = (id: string) => { const c = categories.find((x) => x.id === id); return c ? `${c.parentId} › ${c.name}` : id; };
  const s = r?.summary;
  return (
    <AdminPage title="Sales reports" subtitle="Figures come only from real orders in the database. Times are IST."
      actions={r && <>
        <button type="button" className={btnGhost} onClick={() => downloadCsv(`dates-sales-${from}-to-${to}.csv`, [['Period', 'Orders', 'Gross (₹)', 'Net of discounts (₹)'], ...series.map((x) => [x.label, x.orders, x.gross / 100, x.net / 100])])}>Sales CSV</button>
        <button type="button" className={btnGhost} onClick={() => downloadCsv(`dates-top-products-${from}-to-${to}.csv`, [['Product', 'Units', 'Revenue (₹)'], ...r.topProducts.map((p) => [p.name, p.units, p.revenue / 100])])}>Products CSV</button>
        <button type="button" className={btnGhost} onClick={() => downloadCsv(`dates-summary-${from}-to-${to}.csv`, [['Metric', 'Value'], ...Object.entries(r.summary).map(([k, v]) => [k, ['orders', 'prepaid', 'cod', 'cancelled', 'returned', 'unpaidOrFailed'].includes(k) ? v : v / 100])])}>Summary CSV</button>
      </>}>
      <Panel>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <Field label="From"><input type="date" className={inputCls} value={from} max={to} onChange={(e) => setRange([e.target.value, to])} /></Field>
          <Field label="To"><input type="date" className={inputCls} value={to} min={from} onChange={(e) => setRange([from, e.target.value])} /></Field>
          <button className={btn} disabled={busy}>{busy ? 'Loading…' : 'Run report'}</button>
          <div className="flex flex-wrap gap-2">{PRESETS.map(([l, f]) => <button key={l} type="button" className="text-[12px] link" onClick={() => { const [a, b] = f(); setRange([a, b]); void run(a, b); }}>{l}</button>)}</div>
        </form>
      </Panel>
      {err && <p className="text-sale">{err}</p>}
      {s && r && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Gross sales" value={formatINR(s.gross)} hint="Merchandise value of confirmed orders" />
            <Stat label="Discounts" value={`−${formatINR(s.discounts)}`} />
            <Stat label="Refunds" value={`−${formatINR(s.refunds)}`} hint={s.refundsOnCancelled ? `${formatINR(s.refundsOnCancelled)} of this was for cancelled orders` : 'Processed refunds in range'} />
            <Stat label="Cancelled value" value={`−${formatINR(s.cancelledValue)}`} />
            <Stat label="Net revenue" value={formatINR(s.net)} hint="Gross − discounts − cancelled − refunds (each counted once)" />
            <Stat label="Orders" value={s.orders} hint={`${s.unpaidOrFailed} unpaid / failed not counted`} />
            <Stat label="Average order value" value={formatINR(s.aov)} />
            <Stat label="Shipping & COD fees" value={formatINR(s.shippingAndFees)} />
            <Stat label="Prepaid vs COD" value={`${s.prepaid} / ${s.cod}`} hint={s.orders ? `${Math.round((s.prepaid / s.orders) * 100)}% prepaid` : undefined} />
            <Stat label="Cancelled orders" value={s.cancelled} />
            <Stat label="Returned orders" value={s.returned} />
          </div>
          <Panel title="Sales over time" actions={<div className="flex gap-2 text-[12px]">{(['day', 'week', 'month'] as const).map((g) => <button key={g} type="button" onClick={() => setGroup(g)} className={group === g ? 'font-semibold underline' : 'text-smoke'}>{g === 'day' ? 'Daily' : g === 'week' ? 'Weekly' : 'Monthly'}</button>)}</div>}>
            <BarChart data={series.map((x) => ({ label: x.label, value: x.net }))} format={formatINR} />
          </Panel>
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title="Best-selling products">
              <Table head={['Product', 'Units', 'Revenue']} empty={!r.topProducts.length}>{r.topProducts.map((p) => <tr key={p.productId}><Td>{p.name}</Td><Td>{p.units}</Td><Td>{formatINR(p.revenue)}</Td></tr>)}</Table>
            </Panel>
            <Panel title="Best-performing categories">
              <Table head={['Category', 'Units', 'Revenue']} empty={!r.topCategories.length}>{r.topCategories.map((c) => <tr key={c.categoryId}><Td>{catName(c.categoryId)}</Td><Td>{c.units}</Td><Td>{formatINR(c.revenue)}</Td></tr>)}</Table>
            </Panel>
          </div>
          <p className="text-[12px] text-smoke">Stock performance per variant (stock left vs. sold) is in Inventory and the product list (Sold / Stock columns).</p>
        </>
      )}
    </AdminPage>
  );
}
