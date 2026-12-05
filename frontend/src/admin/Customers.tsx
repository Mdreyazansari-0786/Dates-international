import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import type { Order } from '@shared';
import { ORDER_STATUS_LABEL, formatINR } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import type { Profile } from '@/context/Auth';
import { formatAddress } from '@/components/AddressForm';
import { downloadCsv, formatDate } from '@/lib/util';
import { AdminPage, Panel, Table, Td, btnGhost, inputCls } from './ui';

type Row = Profile & { id: string };

export default function Customers() {
  const [sp, setSp] = useSearchParams();
  const uid = sp.get('uid');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(1000)))
      .then((s) => setRows(s.docs.map((d) => ({ id: d.id, ...(d.data() as Profile) })))).catch((e) => setErr(errorMessage(e)));
  }, []);
  if (uid) return <CustomerDetail uid={uid} onBack={() => setSp({})} />;
  const shown = (rows ?? []).filter((r) => !q || `${r.name} ${r.email} ${r.phone}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <AdminPage title="Customers" subtitle={rows ? `${rows.length} accounts · ${rows.filter((r) => r.marketingConsent).length} opted in to marketing` : undefined}
      actions={<button type="button" className={btnGhost} disabled={!shown.length} onClick={() => downloadCsv('dates-customers.csv', [['Name', 'Email', 'Phone', 'Marketing consent', 'Joined'], ...shown.map((r) => [r.name, r.email, r.phone, r.marketingConsent ? 'yes' : 'no', r.createdAt ? new Date(r.createdAt).toISOString() : ''])])}>Export CSV</button>}>
      <input className={`${inputCls} w-72`} placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
      {err && <p className="text-sale">{err}</p>}
      <Table head={['Name', 'Email', 'Phone', 'Addresses', 'Marketing', 'Joined']} empty={rows !== null && !shown.length}>
        {shown.slice(0, 300).map((r) => (
          <tr key={r.id} className="hover:bg-bone">
            <Td><button type="button" className="font-medium link" onClick={() => setSp({ uid: r.id })}>{r.name || '—'}</button></Td>
            <Td>{r.email ?? '—'}</Td><Td>{r.phone ?? '—'}</Td><Td>{r.addresses?.length ?? 0}</Td><Td>{r.marketingConsent ? 'Yes' : 'No'}</Td><Td>{r.createdAt ? formatDate(r.createdAt) : '—'}</Td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}

function CustomerDetail({ uid, onBack }: { uid: string; onBack: () => void }) {
  const [p, setP] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    getDoc(doc(db, 'users', uid)).then((s) => setP((s.data() as Profile) ?? null));
    getDocs(query(collection(db, 'orders'), where('userId', '==', uid), orderBy('createdAt', 'desc'))).then((s) => setOrders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }) as Order)));
  }, [uid]);
  const spent = orders.filter((o) => (o as Order & { countsAsOrder?: boolean }).countsAsOrder && o.status !== 'cancelled').reduce((s, o) => s + o.pricing.total, 0);
  return (
    <AdminPage title={p?.name || 'Customer'} subtitle={`${p?.email ?? ''} ${p?.phone ? `· ${p.phone}` : ''}`} actions={<button type="button" className={btnGhost} onClick={onBack}>← Customers</button>}>
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <Panel title="Profile">
          <dl className="space-y-2 text-[14px]"><div><dt className="text-smoke">Orders</dt><dd>{orders.length} · {formatINR(spent)} confirmed spend</dd></div><div><dt className="text-smoke">Marketing consent</dt><dd>{p?.marketingConsent ? 'Yes' : 'No'}</dd></div><div><dt className="text-smoke">Joined</dt><dd>{p?.createdAt ? formatDate(p.createdAt) : '—'}</dd></div></dl>
          <p className="label mt-5">Addresses</p>
          <ul className="space-y-2 text-[13px]">{p?.addresses?.map((a, i) => <li key={i}>{a.name} · {formatAddress(a)} · {a.phone}</li>)}</ul>
        </Panel>
        <Panel title="Orders">
          <Table head={['Order', 'Date', 'Status', 'Total']} empty={!orders.length}>
            {orders.map((o) => <tr key={o.id}><Td><Link className="link" to={`/admin/orders/${o.id}`}>{o.orderNumber}</Link></Td><Td>{formatDate(o.createdAt)}</Td><Td>{ORDER_STATUS_LABEL[o.status]}</Td><Td>{formatINR(o.pricing.total)}</Td></tr>)}
          </Table>
        </Panel>
      </div>
    </AdminPage>
  );
}
