import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { formatINR, shiprocketException, mapShiprocketStatus, type Order } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { adminApi } from './adminApi';
import { AdminPage, Stat, Table, Td, btnGhost, StatusBadge } from './ui';

interface Shipment {
  id: string; orderNumber: string; awb?: string; courierName?: string; status?: string; lastStatus?: string | null; active?: boolean;
  trackingUrl?: string; updatedAt: number; pickupRequestedAt?: number; labelUrl?: string;
}
const FILTERS = [['ready', 'Ready to ship'], ['pickup', 'Awaiting pickup'], ['transit', 'In transit'], ['problems', 'Problems'], ['rto', 'RTO'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']] as const;
type Filter = (typeof FILTERS)[number][0];

function bucket(s: Shipment): Filter {
  const raw = (s.lastStatus ?? '').toUpperCase();
  if (s.status === 'cancelled') return 'cancelled';
  if (raw.startsWith('RTO')) return 'rto';
  if (raw === 'DELIVERED') return 'delivered';
  if (raw && shiprocketException(raw)) return 'problems';
  if (raw && mapShiprocketStatus(raw)) return 'transit';
  return 'pickup';
}

/** Every shipment at a glance: what to pack, what awaits pickup, what is moving, and what went wrong. */
export default function Shipping() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const filter = (sp.get('f') ?? 'ready') as Filter;
  const [ready, setReady] = useState<Order[] | null>(null);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => Promise.all([
    getDocs(query(collection(db, 'orders'), where('status', 'in', ['payment_confirmed', 'cod_confirmed', 'processing', 'packed']), orderBy('createdAt', 'desc'), limit(100))),
    getDocs(query(collection(db, 'shipments'), orderBy('updatedAt', 'desc'), limit(200))),
  ]).then(([o, s]) => {
    const ships = s.docs.map((d) => ({ id: d.id, ...d.data() }) as Shipment);
    const live = new Set(ships.filter((x) => x.awb && x.status !== 'cancelled').map((x) => x.id));
    setReady(o.docs.map((d) => ({ id: d.id, ...d.data() }) as Order).filter((x) => !live.has(x.id)));
    setShipments(ships.filter((x) => x.awb || x.status === 'cancelled'));
  }).catch((e) => setErr(errorMessage(e)));
  useEffect(() => { void load(); }, []);

  const counts = Object.fromEntries(FILTERS.map(([k]) => [k, k === 'ready' ? (ready?.length ?? 0) : shipments.filter((s) => bucket(s) === k).length])) as Record<Filter, number>;
  const rows = shipments.filter((s) => bucket(s) === filter);
  const refresh = async (ids: string[]) => {
    setBusy(ids.length > 1 ? 'all' : ids[0]);
    let failed = 0;
    for (const id of ids) { try { await adminApi.shipmentAction({ orderId: id, action: 'track' }); } catch { failed++; } }
    await load();
    setBusy('');
    toast(failed ? `${failed} of ${ids.length} could not be refreshed` : 'Tracking refreshed', failed ? 'error' : 'ok');
  };
  const activeIds = shipments.filter((s) => s.active).map((s) => s.id);

  return (
    <AdminPage title="Shipping & tracking" subtitle="Shiprocket shipments from Ludhiana (141008). Courier updates arrive by webhook and are re-checked every 3 hours."
      actions={<button type="button" className={btnGhost} disabled={Boolean(busy) || !activeIds.length} onClick={() => void refresh(activeIds)}>{busy === 'all' ? 'Refreshing…' : `Refresh ${activeIds.length} active`}</button>}>
      {err && <p className="text-sale">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Ready to ship" value={String(counts.ready)} hint="Confirmed, no AWB yet" />
        <Stat label="Awaiting pickup" value={String(counts.pickup)} />
        <Stat label="In transit" value={String(counts.transit)} />
        <Stat label="Problems / RTO" value={String(counts.problems + counts.rto)} />
      </div>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setSp(k === 'ready' ? {} : { f: k })}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] ${filter === k ? 'border-ink font-semibold' : 'border-transparent text-smoke hover:text-ink'}`}>
            {label} ({counts[k]})
          </button>
        ))}
      </div>
      {ready === null && !err && <p className="text-smoke">Loading…</p>}
      {ready && filter === 'ready' && (
        <Table head={['Order', 'Placed', 'Ship to', 'Delivery', 'Payment', 'Total', 'Status']} empty={!ready.length}>
          {ready.map((o) => (
            <tr key={o.id} className="hover:bg-bone">
              <Td><Link className="font-medium link" to={`/admin/orders/${o.id}`}>{o.orderNumber}</Link></Td>
              <Td>{formatDate(o.createdAt, true)}</Td>
              <Td>{o.shippingAddress.city} {o.shippingAddress.pincode}</Td>
              <Td>{o.shippingMethod === 'express' ? <strong>Express</strong> : 'Standard'}</Td>
              <Td>{o.paymentMethod === 'cod' ? 'COD' : 'Prepaid'}</Td>
              <Td>{formatINR(o.pricing.total)}</Td>
              <Td><StatusBadge status={o.status} />{o.needsAttention ? <span className="mt-1 block text-[11px] text-sale">needs attention</span> : null}</Td>
            </tr>
          ))}
        </Table>
      )}
      {ready && filter !== 'ready' && (
        <Table head={['Order', 'Courier', 'AWB', 'Latest courier status', 'Updated', '']} empty={!rows.length}>
          {rows.map((s) => (
            <tr key={s.id} className="hover:bg-bone">
              <Td><Link className="font-medium link" to={`/admin/orders/${s.id}`}>{s.orderNumber}</Link></Td>
              <Td>{s.courierName ?? '—'}</Td>
              <Td className="font-mono text-[12px]">{s.awb ? (s.trackingUrl ? <a className="link" href={s.trackingUrl} target="_blank" rel="noreferrer noopener">{s.awb}</a> : s.awb) : '—'}</Td>
              <Td className={bucket(s) === 'problems' || bucket(s) === 'rto' ? 'text-sale' : ''}>
                {s.lastStatus ?? (s.pickupRequestedAt ? 'Pickup requested' : s.status === 'cancelled' ? 'Cancelled' : 'AWB assigned')}
                {s.lastStatus && shiprocketException(s.lastStatus) ? <span className="block text-[11px]">{shiprocketException(s.lastStatus)}</span> : null}
              </Td>
              <Td>{formatDate(s.updatedAt, true)}</Td>
              <Td>{s.active && <button type="button" className="text-[12px] link" disabled={Boolean(busy)} onClick={() => void refresh([s.id])}>{busy === s.id ? 'Refreshing…' : 'Refresh'}</button>}</Td>
            </tr>
          ))}
        </Table>
      )}
    </AdminPage>
  );
}
