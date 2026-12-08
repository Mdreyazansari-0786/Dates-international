import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Product } from '@shared';
import { effectivePrice } from '@shared';
import { ProductGrid } from './ProductCard';
import { Modal } from './Modal';
import { IconFilter } from './Icons';
import { cx } from '@/lib/util';

const SORTS = [
  ['new', 'Newest'],
  ['popular', 'Best selling'],
  ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low'],
  ['rating', 'Top rated'],
] as const;

const PRICE_BANDS: [string, number, number][] = [
  ['Under ₹1,000', 0, 100000],
  ['₹1,000 – ₹2,000', 100000, 200000],
  ['₹2,000 – ₹3,500', 200000, 350000],
  ['Over ₹3,500', 350000, Infinity],
];
const SIZE_ORDER = ['2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '26', '28', '30', '32', '34', '36', 'One size'];

/** Filter + sort a product list. State lives in the URL so filtered views are shareable and back-button friendly. */
export function Listing({ products, loading, initialSort = 'new' }: { products: Product[]; loading: boolean; initialSort?: string }) {
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState(false);
  const sort = sp.get('sort') ?? initialSort;
  const sizes = sp.getAll('size');
  const colours = sp.getAll('colour');
  const price = sp.get('price');
  const inStock = sp.get('instock') === '1';
  const sale = sp.get('sale') === '1';

  const facets = useMemo(() => {
    const s = new Set<string>(); const c = new Map<string, string>();
    products.forEach((p) => { p.sizes.forEach((x) => s.add(x)); p.colours.forEach((x) => c.set(x.name, x.hex)); });
    return {
      sizes: [...s].sort((a, b) => (SIZE_ORDER.indexOf(a) + 1 || 99) - (SIZE_ORDER.indexOf(b) + 1 || 99)),
      colours: [...c.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [products]);

  const shown = useMemo(() => {
    let r = products.filter((p) => {
      if (sizes.length && !p.sizes.some((s) => sizes.includes(s))) return false;
      if (colours.length && !p.colours.some((c) => colours.includes(c.name))) return false;
      if (inStock && p.totalStock <= 0) return false;
      if (sale && !(p.salePrice && p.salePrice < p.price)) return false;
      if (price) {
        const band = PRICE_BANDS[Number(price)];
        const v = effectivePrice(p);
        if (band && (v < band[1] || v >= band[2])) return false;
      }
      return true;
    });
    const by: Record<string, (a: Product, b: Product) => number> = {
      new: (a, b) => Number(b.createdAt ?? 0) - Number(a.createdAt ?? 0),
      popular: (a, b) => b.soldCount - a.soldCount,
      'price-asc': (a, b) => effectivePrice(a) - effectivePrice(b),
      'price-desc': (a, b) => effectivePrice(b) - effectivePrice(a),
      rating: (a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount,
    };
    if (sort !== 'relevance') r = [...r].sort(by[sort] ?? by.new);
    // sold-out items sink to the end
    return [...r.filter((p) => p.totalStock > 0), ...r.filter((p) => p.totalStock <= 0)];
  }, [products, sizes, colours, price, inStock, sale, sort]);

  const update = (fn: (p: URLSearchParams) => void) => { const n = new URLSearchParams(sp); fn(n); setSp(n, { replace: true }); };
  const toggle = (key: string, val: string) => update((n) => { const all = n.getAll(key); n.delete(key); (all.includes(val) ? all.filter((x) => x !== val) : [...all, val]).forEach((x) => n.append(key, x)); });
  const activeCount = sizes.length + colours.length + (price ? 1 : 0) + (inStock ? 1 : 0) + (sale ? 1 : 0);
  const clear = () => update((n) => ['size', 'colour', 'price', 'instock', 'sale'].forEach((k) => n.delete(k)));

  const filters = (
    <div className="space-y-9">
      <fieldset>
        <legend className="label">Size</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {facets.sizes.map((s) => <button key={s} type="button" aria-pressed={sizes.includes(s)} onClick={() => toggle('size', s)} className={cx('chip', sizes.includes(s) ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink')}>{s}</button>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Colour</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {facets.colours.map(([name, hex]) => (
            <button key={name} type="button" aria-pressed={colours.includes(name)} onClick={() => toggle('colour', name)} className={cx('flex items-center gap-2.5 border px-3 py-2 text-left text-[13px]', colours.includes(name) ? 'border-ink' : 'border-line hover:border-ink')}>
              <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: hex }} />{name}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Price</legend>
        <div className="mt-2 space-y-2 text-[14px]">
          {PRICE_BANDS.map(([label], i) => (
            <label key={label} className="flex cursor-pointer items-center gap-3">
              <input type="radio" name="price" checked={price === String(i)} onChange={() => update((n) => n.set('price', String(i)))} className="accent-ink" />{label}
            </label>
          ))}
          {price && <button type="button" className="text-[12px] text-smoke link" onClick={() => update((n) => n.delete('price'))}>Any price</button>}
        </div>
      </fieldset>
      <fieldset className="space-y-3 text-[14px]">
        <legend className="label">Availability</legend>
        <label className="flex cursor-pointer items-center gap-3"><input type="checkbox" checked={inStock} onChange={(e) => update((n) => (e.target.checked ? n.set('instock', '1') : n.delete('instock')))} className="accent-ink" />In stock only</label>
        <label className="flex cursor-pointer items-center gap-3"><input type="checkbox" checked={sale} onChange={(e) => update((n) => (e.target.checked ? n.set('sale', '1') : n.delete('sale')))} className="accent-ink" />On sale</label>
      </fieldset>
      {activeCount > 0 && <button type="button" onClick={clear} className="btn-outline btn-sm w-full">Clear all filters</button>}
    </div>
  );

  return (
    <div className="container-x pb-24">
      <div className="sticky top-[72px] z-20 -mx-4 mb-8 flex items-center justify-between gap-4 border-y border-line bg-ivory/85 px-4 py-3 backdrop-blur-xl backdrop-saturate-150 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.2em] lg:hidden">
          <IconFilter size={18} /> Filter {activeCount > 0 && `(${activeCount})`}
        </button>
        <p className="hidden text-[13px] text-smoke lg:block" aria-live="polite">{loading ? 'Loading…' : `${shown.length} ${shown.length === 1 ? 'product' : 'products'}`}</p>
        <label className="flex items-center gap-2 text-[13px]">
          <span className="text-smoke">Sort</span>
          <select value={sort} onChange={(e) => update((n) => n.set('sort', e.target.value))} className="cursor-pointer bg-transparent pr-1 font-medium outline-none">
            {initialSort === 'relevance' && <option value="relevance">Relevance</option>}
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-10 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters">{filters}</aside>
        <div>
          {/* Keeps the heading outline in order (page h1 → products → each product's h3) for screen readers. */}
          <h2 className="sr-only">Products</h2>
          {!loading && shown.length === 0 ? (
            <div className="py-24 text-center">
              <p className="display text-2xl">No products match these filters.</p>
              {activeCount > 0 && <button type="button" onClick={clear} className="btn-outline mt-6">Clear filters</button>}
            </div>
          ) : <ProductGrid products={shown} loading={loading} cols={3} skeletons={9} />}
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Filter" side="left">
        <div className="p-6">{filters}<button type="button" className="btn-dark mt-8 w-full" onClick={() => setOpen(false)}>Show {shown.length} products</button></div>
      </Modal>
    </div>
  );
}

export function PageHead({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: string; children?: React.ReactNode }) {
  return (
    <div className="container-x pb-8 pt-10 md:pt-14">
      {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
      <h1 className="display text-4xl md:text-6xl">{title}</h1>
      {intro && <p className="mt-4 max-w-2xl text-[15px] text-smoke">{intro}</p>}
      {children}
    </div>
  );
}
