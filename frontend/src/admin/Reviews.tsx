import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { collection, doc, getDocs, limit, orderBy, query, updateDoc, where } from 'firebase/firestore';
import type { Review } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { Stars } from '@/components/Stars';
import { formatDate } from '@/lib/util';
import { getProductsByIds } from '@/lib/catalog';
import { AdminPage, btn, btnGhost, inputCls } from './ui';

export default function Reviews() {
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState<Review['status']>('pending');
  const [rows, setRows] = useState<Review[] | null>(null);
  const [names, setNames] = useState<Record<string, { name: string; slug: string }>>({});
  const load = async () => {
    const s = await getDocs(query(collection(db, 'reviews'), where('status', '==', status), orderBy('createdAt', 'desc'), limit(100)));
    const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }) as Review);
    setRows(list);
    const ps = await getProductsByIds(list.map((r) => r.productId));
    setNames(Object.fromEntries(ps.map((p) => [p.id, { name: p.name, slug: p.slug }])));
  };
  useEffect(() => { void load().catch((e) => toast(errorMessage(e), 'error')); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [status]);
  const moderate = async (r: Review, to: Review['status']) => {
    try { await updateDoc(doc(db, 'reviews', r.id), { status: to, moderatedAt: Date.now(), moderatedBy: user?.uid ?? null }); toast(`Review ${to}`, 'ok'); setRows((x) => x?.filter((y) => y.id !== r.id) ?? null); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };
  return (
    <AdminPage title="Reviews" subtitle="Only approved reviews are public. The product rating updates automatically.">
      <select className={`${inputCls} w-48`} value={status} onChange={(e) => setStatus(e.target.value as Review['status'])} aria-label="Status"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
      {rows?.length === 0 && <p className="text-smoke">No {status} reviews.</p>}
      <ul className="space-y-3">
        {rows?.map((r) => (
          <li key={r.id} className="border border-line bg-paper p-4">
            <div className="flex flex-wrap items-center gap-3"><Stars value={r.rating} />{names[r.productId] ? <Link to={`/product/${names[r.productId].slug}`} target="_blank" className="text-[13px] link">{names[r.productId].name}</Link> : <span className="text-[13px] text-smoke">{r.productId}</span>}{r.verifiedPurchase && <span className="text-[12px] text-ok">✓ Verified purchase</span>}</div>
            <p className="mt-2 font-medium">{r.title}</p><p className="text-[14px] text-smoke">{r.body}</p>
            <p className="mt-2 text-[12px] text-smoke">{r.userName} · {formatDate(r.createdAt, true)}</p>
            <div className="mt-3 flex gap-2">
              {r.status !== 'approved' && <button type="button" className={btn} onClick={() => void moderate(r, 'approved')}>Approve</button>}
              {r.status !== 'rejected' && <button type="button" className={btnGhost} onClick={() => void moderate(r, 'rejected')}>Reject</button>}
            </div>
          </li>
        ))}
      </ul>
    </AdminPage>
  );
}
