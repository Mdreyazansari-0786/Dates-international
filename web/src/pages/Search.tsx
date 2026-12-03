import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { Product } from '@shared';
import { searchProducts } from '@/lib/catalog';
import { track } from '@/lib/analytics';
import { Listing } from '@/components/Listing';
import { Seo } from '@/components/Seo';
import { IconSearch } from '@/components/Icons';

export default function Search() {
  const [sp] = useSearchParams();
  const q = sp.get('q') ?? '';
  const nav = useNavigate();
  const [input, setInput] = useState(q);
  const [state, setState] = useState<{ products: Product[]; loading: boolean }>({ products: [], loading: true });
  useEffect(() => {
    setInput(q);
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    if (q.trim()) track('search', { search_term: q.trim() });
    searchProducts(q).then((products) => live && setState({ products, loading: false })).catch(() => live && setState({ products: [], loading: false }));
    return () => { live = false; };
  }, [q]);
  return (
    <>
      <Seo title={q ? `Search: ${q}` : 'Search'} noindex />
      <div className="container-x pb-8 pt-10 md:pt-14">
        <h1 className="sr-only">Search results</h1>
        <form role="search" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(input.trim())}`); }} className="flex max-w-3xl items-center gap-4 border-b border-ink pb-3">
          <IconSearch size={24} />
          <label htmlFor="q" className="sr-only">Search</label>
          <input id="q" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search products" className="display w-full bg-transparent text-3xl outline-none md:text-5xl" />
        </form>
        {q && !state.loading && <p className="mt-4 text-[14px] text-smoke">{state.products.length} results for “{q}”</p>}
      </div>
      {q ? <Listing products={state.products} loading={state.loading} initialSort="relevance" /> : <p className="container-x pb-24 text-smoke">Type to search the collection.</p>}
    </>
  );
}
