import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { formatINR } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { downloadCsv, formatDate } from '@/lib/util';
import { AdminPage, Stat, Table, Td, btnGhost } from './ui';

interface Payment { id: string; orderId: string; orderNumber?: string; amount: number; status: string; method: string | null; source: string; flag?: string; createdAt: number }
interface Attempt { id: string; orderId: string; orderNumber?: string; amount?: number | null; method?: string | null; reason: string | null; at: number }
interface Refund { id: string; orderId: string; orderNumber?: string; amount: number; status: string; provider: string; providerRefundId: string | null; full?: boolean; by: string; note?: string | null; createdAt: number }

const TABS = [['payments', 'Payments received'], ['flagged', 'Flagged'], ['failed', 'Failed attempts'], ['refunds', 'Refunds']] as const;
type Tab = (typeof TABS)[number][0];
const FLAG: Record<string, string> = { amount_mismatch: 'Wrong amount — refund', duplicate_payment: 'Paid twice — refund' };
const orderLink = (id: string, num?: string) => <Link className="link" to={`/admin/orders/${id}`}>{num ?? 'Open order'}</Link>;

/** Razorpay payments, failed attempts and refunds (newest 200 of each). Card data is never stored. */
export default function Payments() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') ?? 'payments') as Tab;
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    const load = <T,>(c: string, field: string) => getDocs(query(collection(db, c), orderBy(field, 'desc'), limit(200))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }) as T));
    Promise.all([load<Payment>('payments', 'createdAt'), load<Attempt>('paymentAttempts', 'at'), load<Refund>('refunds', 'createdAt')])
      .then(([p, a, r]) => { setPayments(p); setAttempts(a); setRefunds(r); })
      .catch((e) => setErr(errorMessage(e)));
  }, []);

  const flagged = (payments ?? []).filter((p) => p.flag);
  const ok = (payments ?? []).filter((p) => !p.flag);
  const refunded = refunds.filter((r) => r.status === 'processed').reduce((s, r) => s + r.amount, 0);
  const pending = refunds.filter((r) => r.status !== 'processed' && r.status !== 'failed');

  const exportCsv = () => {
    const day = new Date().toISOString().slice(0, 10);
    if (tab === 'failed') return downloadCsv(`dates-failed-payments-${day}.csv`, [['Date', 'Order', 'Payment id', 'Amount', 'Method', 'Reason'], ...attempts.map((a) => [new Date(a.at).toISOString(), a.orderNumber ?? a.orderId, a.id, a.amount != null ? a.amount / 100 : '', a.method ?? '', a.reason ?? ''])]);
    if (tab === 'refunds') return downloadCsv(`dates-refunds-${day}.csv`, [['Date', 'Order', 'Amount', 'Status', 'Provider', 'Provider id', 'By', 'Note'], ...refunds.map((r) => [new Date(r.createdAt).toISOString(), r.orderNumber ?? r.orderId, r.amount / 100, r.status, r.provider, r.providerRefundId ?? '', r.by, r.note ?? ''])]);
    const rows = tab === 'flagged' ? flagged : ok;
    return downloadCsv(`dates-payments-${day}.csv`, [['Date', 'Order', 'Payment id', 'Amount', 'Method', 'Status', 'Confirmed by', 'Flag'], ...rows.map((p) => [new Date(p.createdAt).toISOString(), p.orderNumber ?? p.orderId, p.id, p.amount / 100, p.method ?? '', p.status, p.source, p.flag ?? ''])]);
  };

  return (
    <AdminPage title="Payments" subtitle="Razorpay payments verified by the server, failed attempts and refunds. COD is collected by the courier and shows on each order."
      actions={<button type="button" className={btnGhost} onClick={exportCsv} disabled={!payments}>Export CSV</button>}>
      {err && <p className="text-sale">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Received (latest 200)" value={formatINR(ok.reduce((s, p) => s + p.amount, 0))} hint={`${ok.length} payments`} />
        <Stat label="Flagged for refund" value={String(flagged.length)} hint={flagged.length ? formatINR(flagged.reduce((s, p) => s + p.amount, 0)) : 'none'} />
        <Stat label="Failed attempts" value={String(attempts.length)} />
        <Stat label="Refunded" value={formatINR(refunded)} hint={pending.length ? `${pending.length} in progress` : undefined} />
      </div>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setSp(k === 'payments' ? {} : { tab: k })}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] ${tab === k ? 'border-ink font-semibold' : 'border-transparent text-smoke hover:text-ink'}`}>
            {label}{k === 'flagged' && flagged.length ? ` (${flagged.length})` : ''}
          </button>
        ))}
      </div>
      {payments === null && !err && <p className="text-smoke">Loading…</p>}
      {payments && (tab === 'payments' || tab === 'flagged') && (
        <Table head={['Date', 'Order', 'Amount', 'Method', 'Status', 'Confirmed by', 'Razorpay id']} empty={!(tab === 'flagged' ? flagged : ok).length}>
          {(tab === 'flagged' ? flagged : ok).map((p) => (
            <tr key={p.id} className="hover:bg-bone">
              <Td>{formatDate(p.createdAt, true)}</Td><Td>{orderLink(p.orderId, p.orderNumber)}</Td><Td>{formatINR(p.amount)}</Td>
              <Td>{p.method ?? '—'}</Td>
              <Td>{p.flag ? <span className="text-sale">{FLAG[p.flag] ?? p.flag}</span> : p.status}</Td>
              <Td>{p.source === 'checkout' ? 'Browser + server check' : p.source === 'webhook' ? 'Razorpay webhook' : 'Reconciliation'}</Td>
              <Td className="font-mono text-[12px]">{p.id}</Td>
            </tr>
          ))}
        </Table>
      )}
      {payments && tab === 'flagged' && flagged.length > 0 && <p className="text-[13px] text-smoke">These payments were received but not used to confirm an order. Refund each one in the Razorpay dashboard, then open the order and use <strong>Mark resolved</strong> with the refund reference.</p>}
      {payments && tab === 'failed' && (
        <Table head={['Date', 'Order', 'Amount', 'Method', 'Reason', 'Razorpay id']} empty={!attempts.length}>
          {attempts.map((a) => <tr key={a.id} className="hover:bg-bone"><Td>{formatDate(a.at, true)}</Td><Td>{orderLink(a.orderId, a.orderNumber)}</Td><Td>{a.amount != null ? formatINR(a.amount) : '—'}</Td><Td>{a.method ?? '—'}</Td><Td>{a.reason ?? '—'}</Td><Td className="font-mono text-[12px]">{a.id}</Td></tr>)}
        </Table>
      )}
      {payments && tab === 'refunds' && (
        <Table head={['Date', 'Order', 'Amount', 'Status', 'Via', 'By']} empty={!refunds.length}>
          {refunds.map((r) => (
            <tr key={r.id} className="hover:bg-bone">
              <Td>{formatDate(r.createdAt, true)}</Td><Td>{orderLink(r.orderId, r.orderNumber)}</Td><Td>{formatINR(r.amount)}{r.full ? ' (full)' : ''}</Td>
              <Td className={r.status === 'failed' ? 'text-sale' : ''}>{r.status}</Td>
              <Td>{r.provider === 'manual' ? 'Manual (bank/UPI)' : `Razorpay ${r.providerRefundId ?? ''}`}</Td><Td>{r.by}{r.note ? ` — ${r.note}` : ''}</Td>
            </tr>
          ))}
        </Table>
      )}
    </AdminPage>
  );
}
