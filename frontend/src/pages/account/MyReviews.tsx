import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { collection, getDocs, query, where } from 'firebase/firestore';
import type { Review } from '@shared';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { Stars } from '@/components/Stars';
import { formatDate } from '@/lib/util';
import { getProductsByIds } from '@/lib/catalog';

export default function MyReviews() {
  const { user } = useAuth();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [slugs, setSlugs] = useState<Record<string, { slug: string; name: string }>>({});
  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, 'reviews'), where('userId', '==', user.uid))).then(async (s) => {
      const rs = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }) as Review).sort((a, b) => b.createdAt - a.createdAt);
      setReviews(rs);
      const ps = await getProductsByIds(rs.map((r) => r.productId));
      setSlugs(Object.fromEntries(ps.map((p) => [p.id, { slug: p.slug, name: p.name }])));
    }).catch(() => setReviews([]));
  }, [user]);
  return (
    <div>
      <h1 className="display mb-8 text-4xl">My reviews</h1>
      {reviews === null ? <div className="skeleton h-20" /> : reviews.length === 0 ? <p className="text-smoke">You have not written any reviews yet. You can review items from their product page.</p> : (
        <ul className="divide-y divide-line border-y border-line">
          {reviews.map((r) => (
            <li key={r.id} className="py-5 text-[14px]">
              <div className="flex flex-wrap items-center gap-3"><Stars value={r.rating} />{slugs[r.productId] ? <Link className="font-medium link" to={`/product/${slugs[r.productId].slug}`}>{slugs[r.productId].name}</Link> : <span className="font-medium">Product</span>}
                <span className="bg-bone px-2 py-0.5 text-[11px] uppercase tracking-wider">{r.status === 'pending' ? 'Awaiting approval' : r.status}</span></div>
              <p className="mt-2 font-medium">{r.title}</p><p className="text-smoke">{r.body}</p><p className="mt-1 text-[12px] text-smoke">{formatDate(r.createdAt)}{r.verifiedPurchase ? ' · Verified purchase' : ''}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
