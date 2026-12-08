import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { formatINR, ORDER_STATUS_LABEL } from '@shared';
import { errorMessage } from '@/lib/firebase';
import { formatDate } from '@/lib/util';
import { adminApi, type DashboardData } from './adminApi';
import { AdminPage, BarChart, Panel, Stat, Table, Td } from './ui';

export default function Dashboard() {
  const [d, setD] = useState<DashboardData | null>(null);
  const [err, setErr] = useState('');
  const load = () => { setErr(''); adminApi.dashboard().then(setD).catch((e) => setErr(errorMessage(e))); };
  useEffect(load, []);
  if (err) return <AdminPage title="Dashboard"><p role="alert" className="text-sale">{err}</p><button type="button" className="btn-outline mt-4" onClick={load}>Try again</button></AdminPage>;
  if (!d) return <AdminPage title="Dashboard"><div className="grid gap-3 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-24" />)}</div></AdminPage>;
  const t = d.totals;
  return (
    <AdminPage title="Dashboard" subtitle="Live figures from confirmed orders (paid or COD-confirmed)." actions={<button type="button" className="text-[13px] link" onClick={load}>Refresh</button>}>
      {d.attention.length > 0 && (
        <Panel title="Needs attention" className="border-sale">
          <ul className="space-y-1 text-[14px]">{d.attention.map((a) => <li key={a.id}><Link to={`/admin/orders/${a.id}`} className="font-medium link">{a.orderNumber}</Link> — {a.note}</li>)}</ul>
        </Panel>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Today's sales" value={formatINR(t.todaySales)} hint={`${t.todayOrders} order(s) created today`} />
        <Stat label="Sales · last 30 days" value={formatINR(t.sales30)} />
        <Stat label="Total orders" value={t.orders} />
        <Stat label="Pending fulfilment" value={t.pending} hint="Confirmed, processing or packed" />
        <Stat label="Delivered" value={t.delivered} />
        <Stat label="Cancelled" value={t.cancelled} />
        <Stat label="Products" value={t.products} />
        <Stat label="Low-stock variants" value={d.lowStock.length} />
      </div>
      <Panel title="Sales trend · last 30 days"><BarChart data={d.trend.map((x) => ({ label: x.date.slice(5), value: x.value }))} format={formatINR} /></Panel>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Recent orders" actions={<Link to="/admin/orders" className="text-[12px] link">All orders</Link>}>
          <Table head={['Order', 'Customer', 'Status', 'Payment', 'Total', 'Date']} empty={!d.recentOrders.length}>
            {d.recentOrders.map((o) => (
              <tr key={o.id} className="hover:bg-bone">
                <Td><Link to={`/admin/orders/${o.id}`} className="font-medium link">{o.orderNumber}</Link></Td><Td>{o.name}</Td><Td>{ORDER_STATUS_LABEL[o.status]}</Td>
                <Td>{o.paymentMethod.toUpperCase()} · {o.paymentStatus}</Td><Td>{formatINR(o.total)}</Td><Td>{formatDate(o.createdAt, true)}</Td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Low stock" actions={<Link to="/admin/inventory?low=1" className="text-[12px] link">Inventory</Link>}>
          {d.lowStock.length === 0 ? <p className="text-[13px] text-smoke">All variants are above the low-stock threshold.</p> : (
            <ul className="divide-y divide-line text-[13px]">{d.lowStock.slice(0, 15).map((v) => <li key={v.id} className="flex justify-between py-2"><span>{v.sku}</span><span className={v.stock === 0 ? 'font-semibold text-sale' : ''}>{v.stock === 0 ? 'Out of stock' : `${v.stock} left`}</span></li>)}</ul>
          )}
        </Panel>
      </div>
    </AdminPage>
  );
}
