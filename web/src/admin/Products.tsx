import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import type { Product } from '@shared';
import { formatINR, effectivePrice } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useSite } from '@/context/Settings';
import { AdminPage, Table, Td, btn, inputCls } from './ui';

export default function Products() {
  const [items, setItems] = useState<Product[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [vis, setVis] = useState('');
  const { categories } = useSite();
  const nav = useNavigate();
  useEffect(() => {
    // Admins can read unpublished products (rules: isAdmin()).
    getDocs(query(collection(db, 'products'), orderBy('createdAt', 'desc')))
      .then((s) => setItems(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }) as Product))).catch((e) => setErr(errorMessage(e)));
  }, []);
  const shown = (items ?? []).filter((p) =>
    (!q || `${p.name} ${p.sku} ${p.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())) &&
    (!cat || p.categoryId === cat || p.gender === cat) &&
    (!vis || (vis === 'published' ? p.published : !p.published)));
  return (
    <AdminPage title="Products" subtitle={items ? `${items.length} products · ${items.filter((p) => p.isDemo).length} demo` : undefined} actions={<button type="button" className={btn} onClick={() => nav('/admin/products/new')}>Add product</button>}>
      <div className="flex flex-wrap gap-3">
        <input className={`${inputCls} w-64`} placeholder="Search name, SKU, tag" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        <select className={`${inputCls} w-56`} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.parentId ? `${c.parentId} › ${c.name}` : c.name}</option>)}
        </select>
        <select className={`${inputCls} w-40`} value={vis} onChange={(e) => setVis(e.target.value)} aria-label="Visibility"><option value="">Any visibility</option><option value="published">Published</option><option value="hidden">Hidden</option></select>
      </div>
      {err && <p className="text-sale">{err}</p>}
      <Table head={['', 'Product', 'SKU', 'Category', 'Price', 'Stock', 'Sold', 'Flags', 'Status']} empty={items !== null && !shown.length}>
        {shown.map((p) => (
          <tr key={p.id} className="hover:bg-bone">
            <Td><img src={p.images[0]?.url} alt="" className="h-12 w-10 object-cover" /></Td>
            <Td><Link to={`/admin/products/${p.id}`} className="font-medium link">{p.name}</Link>{p.isDemo && <span className="ml-1 text-[10px] text-smoke">DEMO</span>}</Td>
            <Td>{p.sku}</Td><Td>{p.categoryId}</Td>
            <Td>{formatINR(effectivePrice(p))}{p.salePrice != null && <s className="ml-1 text-[11px] text-smoke">{formatINR(p.price)}</s>}</Td>
            <Td className={p.totalStock <= 0 ? 'font-semibold text-sale' : ''}>{p.totalStock}</Td><Td>{p.soldCount}</Td>
            <Td>{[p.featured && 'Featured', p.newArrival && 'New', p.bestSeller && 'Best'].filter(Boolean).join(' · ')}</Td>
            <Td>{p.published ? 'Published' : <span className="text-smoke">Hidden</span>}</Td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
