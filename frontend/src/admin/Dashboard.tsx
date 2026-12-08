import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { collection, getCountFromServer } from 'firebase/firestore';
import { formatINR } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { formatDate } from '@/lib/util';
import { adminApi, type DashboardData } from './adminApi';
import { AdminPage, BarChart, HBarChart, Panel, Stat, StatusBadge, Table, Td, btnGhost } from './ui';
import { AdminIcon } from './icons';

/** Axis ticks for rupee amounts held in paise: in full under ₹10,000, compact (₹12.5K, ₹1.2L) above. */
const compactINR = (paise: number) => {
  const r = paise / 100;
  if (r >= 100000) return `₹${+(r / 100000).toFixed(1)}L`;
  if (r >= 10000) return `₹${+(r / 1000).toFixed(1)}K`;
  return `₹${Math.round(r).toLocaleString('en-IN')}`;
};

/**
 * Every figure on this page comes from the backend: adminDashboard (Cloud Function, admin only) for orders, sales,
 * stock and products, and a Firestore count of the `users` collection (admin-readable under the rules) for customer
 * accounts. Nothing is estimated or filled in: while a figure loads it shows a dash, and if it fails it says so.
 */
export default function Dashboard() {
  const [d, setD] = useState<DashboardData | null>(null);
  const [err, setErr] = useState('');
  const [customers, setCustomers] = useState<number | null | 'error'>(null);
  const load = () => {
    setErr('');
    adminApi.dashboard().then(setD).catch((e) => setErr(errorMessage(e)));
    setCustomers(null);
    getCountFromServer(collection(db, 'users')).then((s) => setCustomers(s.data().count), () => setCustomers('error'));
  };
  useEffect(load, []);
  if (err) return <AdminPage title="Dashboard"><p role="alert" className="border-l-2 border-sale bg-sale/5 px-3 py-2.5 text-sale">{err}</p><button type="button" className="btn-outline mt-4" onClick={load}>Try again</button></AdminPage>;
  if (!d) return <AdminPage title="Dashboard"><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-[118px] rounded-xl !bg-cream" />)}</div><div className="skeleton h-64 rounded-xl !bg-cream" /></AdminPage>;
  const t = d.totals;
  const i = (n: number) => ({ '--i': n }) as CSSProperties;
  return (
    <AdminPage title="Dashboard" subtitle="Live figures from confirmed orders (paid or COD-confirmed)."
      actions={<button type="button" className={btnGhost} onClick={load}><AdminIcon name="reports" size={14} />Refresh</button>}>
      {d.attention.length > 0 && (
        <Panel title="Needs attention" className="border-sale/40 bg-[#fdf6f5]">
          <ul className="space-y-2 text-[14px]">{d.attention.map((a) => <li key={a.id} className="flex items-start gap-2.5"><AdminIcon name="alert" size={16} className="mt-0.5 shrink-0 text-sale" /><span><Link to={`/admin/orders/${a.id}`} className="font-medium link">{a.orderNumber}</Link> — {a.note}</span></li>)}</ul>
        </Panel>
      )}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat style={i(0)} tone="dark" icon={<AdminIcon name="revenue" />} label="Sales · last 30 days" value={formatINR(t.sales30)} hint="Confirmed orders, excluding cancelled" />
        <Stat style={i(1)} icon={<AdminIcon name="today" />} label="Today's sales" value={formatINR(t.todaySales)} hint={`${t.todayOrders} order(s) created today`} />
        <Stat style={i(2)} icon={<AdminIcon name="orders" />} label="Total orders" value={t.orders.toLocaleString('en-IN')} />
        <Stat style={i(3)} icon={<AdminIcon name="customers" />} label="Customers" value={customers === null ? '—' : customers === 'error' ? '—' : customers.toLocaleString('en-IN')} hint={customers === 'error' ? 'Could not load the count' : 'Registered accounts'} />
        <Stat style={i(4)} icon={<AdminIcon name="pending" />} label="Pending fulfilment" value={t.pending.toLocaleString('en-IN')} hint="Confirmed, processing or packed" />
        <Stat style={i(5)} icon={<AdminIcon name="delivered" />} label="Delivered" value={t.delivered.toLocaleString('en-IN')} />
        <Stat style={i(6)} icon={<AdminIcon name="products" />} label="Products" value={t.products.toLocaleString('en-IN')} />
        <Stat style={i(7)} icon={<AdminIcon name="inventory" />} label="Low-stock variants" value={d.lowStock.length} hint={d.lowStock.some((v) => v.stock === 0) ? `${d.lowStock.filter((v) => v.stock === 0).length} out of stock` : undefined} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel title="Sales trend · last 30 days"><BarChart data={d.trend.map((x) => ({ label: x.date.slice(5), value: x.value }))} format={formatINR} tickFormat={compactINR} /></Panel>
        <Panel title="Orders by status" actions={<Link to="/admin/orders" className="text-[12px] link">Orders</Link>}>
          <HBarChart rows={[
            { label: 'Pending fulfilment', value: t.pending, hint: 'Confirmed, processing or packed' },
            { label: 'Delivered', value: t.delivered },
            { label: 'Cancelled', value: t.cancelled },
          ]} />
          <p className="mt-5 border-t border-line pt-3 text-[12px] text-smoke">Counts by current status, all time. {t.orders.toLocaleString('en-IN')} confirmed orders in total.</p>
        </Panel>
      </div>
      <div className="grid gap-6 2xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Recent orders & payments" actions={<Link to="/admin/orders" className="text-[12px] link">All orders</Link>}>
          <Table head={['Order', 'Customer', 'Status', 'Payment', 'Total', 'Date']} empty={!d.recentOrders.length}>
            {d.recentOrders.map((o) => (
              <tr key={o.id}>
                <Td><Link to={`/admin/orders/${o.id}`} className="font-medium link">{o.orderNumber}</Link></Td><Td>{o.name}</Td><Td><StatusBadge status={o.status} /></Td>
                <Td className="whitespace-nowrap"><span className="font-medium">{o.paymentMethod.toUpperCase()}</span> <span className="text-smoke">· {o.paymentStatus}</span></Td><Td className="tabular-nums">{formatINR(o.total)}</Td><Td className="whitespace-nowrap text-smoke">{formatDate(o.createdAt, true)}</Td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Low stock" actions={<Link to="/admin/inventory?low=1" className="text-[12px] link">Inventory</Link>}>
          {d.lowStock.length === 0 ? <p className="text-[13px] text-smoke">All variants are above the low-stock threshold.</p> : (
            <ul className="divide-y divide-line text-[13px]">{d.lowStock.slice(0, 15).map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="truncate font-mono text-[12px]">{v.sku}</span>
                <span className={v.stock === 0 ? 'shrink-0 whitespace-nowrap rounded-full bg-[#f9e6e6] px-2.5 py-1 text-[12px] font-semibold text-[#8f1d1d]' : 'shrink-0 whitespace-nowrap rounded-full bg-[#fbf1df] px-2.5 py-1 text-[12px] font-medium text-[#7a4a06]'}>{v.stock === 0 ? 'Out of stock' : `${v.stock} left`}</span>
              </li>
            ))}</ul>
          )}
        </Panel>
      </div>
    </AdminPage>
  );
}
