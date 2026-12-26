import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import type { Category, ColourOption, Gender, Product, ProductImage, ProductVariant } from '@shared';
import { slugify } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { storage } from '@/lib/storage';
import { clearCatalogCache } from '@/lib/catalog';
import { useToast } from '@/context/Toast';
import { adminApi } from './adminApi';
import { AdminPage, Field, Panel, btn, btnDanger, btnGhost, inputCls, toPaise, toRupees } from './ui';

type Form = Omit<Product, 'id' | 'ratingAvg' | 'ratingCount' | 'totalStock' | 'soldCount' | 'createdAt' | 'updatedAt'>;
const blank = (): Form => ({
  slug: '', sku: '', name: '', description: '', gender: 'women', categoryId: '', price: 0, salePrice: null, images: [], videoUrl: null,
  sizes: [], colours: [], material: '', specifications: [], care: [], tags: [], featured: false, newArrival: true, bestSeller: false,
  published: false, seoTitle: '', seoDescription: '',
});
const SIZE_PRESETS: Record<string, string[]> = { Apparel: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], 'Waist (men)': ['28', '30', '32', '34', '36'], 'Waist (women)': ['26', '28', '30', '32', '34'], Kids: ['2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y'], 'One size': ['One size'] };

export default function ProductEditor() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const toast = useToast();
  // All subcategories, hidden ones included: a hidden type (e.g. Capri before its first product) must be choosable here.
  const [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    getDocs(collection(db, 'categories')).then((s) => setCategories(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }) as Category).sort((a, b) => a.order - b.order)));
  }, []);
  const [f, setF] = useState<Form>(blank);
  const [priceStr, setPriceStr] = useState('');
  const [saleStr, setSaleStr] = useState('');
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [loaded, setLoaded] = useState(isNew);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [productId] = useState(() => (isNew ? doc(collection(db, 'products')).id : id));

  const loadVariants = () => getDocs(query(collection(db, 'productVariants'), where('productId', '==', productId)))
    .then((s) => setVariants(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductVariant, 'id'>) })).sort((a, b) => a.colour.localeCompare(b.colour) || a.size.localeCompare(b.size))));
  useEffect(() => {
    if (isNew) return;
    getDoc(doc(db, 'products', id)).then((s) => {
      if (!s.exists()) { toast('Product not found', 'error'); nav('/admin/products'); return; }
      // Counters the server maintains (stock, ratings, sales) stay out of the form, so Save never writes back a stale copy.
      const { ratingAvg: _r, ratingCount: _c, totalStock: _t, soldCount: _s, createdAt: _a, ...d } = s.data() as Product;
      setF({ ...blank(), ...d });
      setPriceStr(toRupees(d.price)); setSaleStr(toRupees(d.salePrice));
      setLoaded(true);
    });
    void loadVariants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const subcats = categories.filter((c) => c.parentId === f.gender);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const price = toPaise(priceStr);
    const salePrice = saleStr.trim() ? toPaise(saleStr) : null;
    if (!f.name.trim() || !f.sku.trim()) return toast('Name and SKU are required.', 'error');
    if (!price || price <= 0) return toast('Enter a valid price.', 'error');
    if (salePrice != null && (salePrice <= 0 || salePrice >= price)) return toast('Sale price must be lower than the regular price.', 'error');
    if (!f.categoryId) return toast('Choose a category.', 'error');
    const slug = slugify(f.slug || `${f.name}-${f.gender}`);
    setBusy(true);
    try {
      const clash = await getDocs(query(collection(db, 'products'), where('slug', '==', slug)));
      if (clash.docs.some((d) => d.id !== productId)) throw new Error('Another product already uses this URL slug.');
      const data = {
        ...f, slug, name: f.name.trim(), sku: f.sku.trim().toUpperCase(), price, salePrice,
        tags: [...new Set([f.gender, f.categoryId.replace(`${f.gender}-`, ''), ...f.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)])],
        updatedAt: Date.now(),
      };
      if (isNew) await setDoc(doc(db, 'products', productId), { ...data, ratingAvg: 0, ratingCount: 0, totalStock: 0, soldCount: 0, createdAt: Date.now() });
      else await updateDoc(doc(db, 'products', productId), data);
      // Publishing into a hidden category makes that category visible in the shop navigation.
      const cat = categories.find((c) => c.id === f.categoryId);
      let shown = '';
      if (f.published && cat && cat.active === false) {
        await updateDoc(doc(db, 'categories', cat.id), { active: true });
        setCategories((cs) => cs.map((c) => (c.id === cat.id ? { ...c, active: true } : c)));
        shown = ` · ${cat.name} is now visible in the shop`;
      }
      clearCatalogCache();
      toast(`Product saved${shown}`, 'ok');
      if (isNew) nav(`/admin/products/${productId}`, { replace: true });
    } catch (e2) { toast(errorMessage(e2), 'error'); } finally { setBusy(false); }
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const added: ProductImage[] = [];
      for (const file of Array.from(files)) {
        if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) { toast(`${file.name}: use JPG, PNG, WebP or AVIF`, 'error'); continue; }
        if (file.size > 10 * 1024 * 1024) { toast(`${file.name} is over 10 MB`, 'error'); continue; }
        const r = ref(storage, `products/${productId}/${Date.now()}-${slugify(file.name.replace(/\.[^.]+$/, ''))}.${file.name.split('.').pop()}`);
        await uploadBytes(r, file, { contentType: file.type, cacheControl: 'public,max-age=31536000' });
        added.push({ url: await getDownloadURL(r), alt: f.name || 'Product image', colour: f.colours[0]?.name ?? null });
      }
      setF((x) => ({ ...x, images: [...x.images, ...added] }));
      if (added.length) toast(`${added.length} image(s) uploaded — save the product to publish them`, 'ok');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setUploading(false); }
  };
  const uploadVideo = async (file: File | undefined) => {
    if (!file) return;
    if (!/^video\/(mp4|webm)$/.test(file.type) || file.size > 60 * 1024 * 1024) return toast('Use an MP4/WebM video under 60 MB.', 'error');
    setUploading(true);
    try { const r = ref(storage, `products/${productId}/video-${Date.now()}.${file.type.split('/')[1]}`); await uploadBytes(r, file, { contentType: file.type }); set('videoUrl', await getDownloadURL(r)); toast('Video uploaded — save to apply', 'ok'); }
    catch (e) { toast(errorMessage(e), 'error'); } finally { setUploading(false); }
  };
  const removeImage = async (i: number) => {
    const img = f.images[i];
    setF((x) => ({ ...x, images: x.images.filter((_, k) => k !== i) }));
    if (img.url.includes('firebasestorage') || img.url.includes('/o/products')) await deleteObject(ref(storage, img.url)).catch(() => {});
  };
  const makeMain = (i: number) => setF((x) => { const a = [...x.images]; const [m] = a.splice(i, 1); return { ...x, images: [m, ...a] }; });
  const moveImage = (i: number, d: -1 | 1) => setF((x) => { const a = [...x.images]; const j = i + d; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, images: a }; });

  const remove = async () => {
    if (!confirm(`Delete “${f.name}” and all its variants? Existing orders keep their copy of the item. Consider unpublishing instead.`)) return;
    setBusy(true);
    try {
      const b = writeBatch(db);
      variants.forEach((v) => b.delete(doc(db, 'productVariants', v.id)));
      b.delete(doc(db, 'products', productId));
      await b.commit();
      clearCatalogCache();
      toast('Product deleted', 'ok'); nav('/admin/products');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  // Demo catalogue products carry isDemo: their page tells customers the price, sizes and stock are placeholders, and
  // `seed.mjs --purge-demo` deletes them. Once the owner has entered the real details, this keeps the product for good.
  const markReal = async () => {
    if (!confirm(`Mark “${f.name}” as a real product?\n\nThe “Demo listing” note disappears from its page, and the demo clean-up will keep this product, its sizes and its category. Check its price, sizes and stock first.`)) return;
    setBusy(true);
    try {
      const b = writeBatch(db);
      b.update(doc(db, 'products', productId), { isDemo: false, updatedAt: Date.now() });
      const vs = await getDocs(query(collection(db, 'productVariants'), where('productId', '==', productId)));
      vs.docs.forEach((v) => { if (v.data().isDemo) b.update(v.ref, { isDemo: false }); });
      const demoCats = categories.filter((c) => (c.id === f.categoryId || c.id === f.gender) && (c as Category & { isDemo?: boolean }).isDemo);
      demoCats.forEach((c) => b.update(doc(db, 'categories', c.id), { isDemo: false }));
      await b.commit();
      set('isDemo', false);
      setCategories((cs) => cs.map((c) => (demoCats.some((d) => d.id === c.id) ? { ...c, isDemo: false } : c)));
      clearCatalogCache();
      void loadVariants();
      toast(`“${f.name}” is now a real product`, 'ok');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  if (!loaded) return <p>Loading…</p>;
  return (
    <AdminPage title={isNew ? 'New product' : f.name || 'Edit product'} subtitle={isNew ? 'Save the product first, then add variants and stock.' : `ID ${productId}${f.isDemo ? ' · demo data' : ''}`}
      actions={<>{!isNew && f.published && <a href={`/product/${f.slug}`} target="_blank" rel="noreferrer" className={btnGhost}>View ↗</a>}<button type="button" className={btnGhost} onClick={() => nav('/admin/products')}>Back</button><button type="button" className={btn} onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form onSubmit={save} className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Panel title="Basics">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name"><input className={inputCls} value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={120} /></Field>
              <Field label="SKU (style code)"><input className={inputCls} value={f.sku} onChange={(e) => set('sku', e.target.value)} maxLength={40} /></Field>
              <Field label="URL slug" hint={`/product/${slugify(f.slug || `${f.name}-${f.gender}`)}`}><input className={inputCls} value={f.slug} onChange={(e) => set('slug', e.target.value)} placeholder="auto from name" /></Field>
              <Field label="Gender"><select className={inputCls} value={f.gender} onChange={(e) => { set('gender', e.target.value as Gender); set('categoryId', ''); }}><option value="women">Women</option><option value="men">Men</option><option value="kids">Kids</option></select></Field>
              <Field label="Category"><select className={inputCls} value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}><option value="">Choose…</option>{subcats.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active === false ? ' (hidden until it has a published product)' : ''}</option>)}</select></Field>
              <Field label="Material"><input className={inputCls} value={f.material} onChange={(e) => set('material', e.target.value)} /></Field>
              <Field label="Regular price (₹)"><input className={inputCls} inputMode="decimal" value={priceStr} onChange={(e) => setPriceStr(e.target.value)} /></Field>
              <Field label="Sale price (₹, optional)"><input className={inputCls} inputMode="decimal" value={saleStr} onChange={(e) => setSaleStr(e.target.value)} /></Field>
            </div>
            <div className="mt-4"><Field label="Description"><textarea className="field-area text-[14px]" rows={5} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field></div>
          </Panel>
          <Panel title="Images & video">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {f.images.map((im, i) => (
                <div key={im.url + i} className="space-y-1.5 text-[12px]">
                  <div className="relative">
                    <img src={im.url} alt={im.alt} className="aspect-[4/5] w-full object-cover" />
                    {i === 0
                      ? <span className="absolute left-1 top-1 bg-ink px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">Main</span>
                      : <button type="button" onClick={() => makeMain(i)} className="absolute left-1 top-1 bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider hover:bg-white">Set as main</button>}
                  </div>
                  <input className="field h-8 px-2 text-[12px]" value={im.alt} onChange={(e) => setF((x) => ({ ...x, images: x.images.map((m, k) => (k === i ? { ...m, alt: e.target.value } : m)) }))} aria-label="Alt text" placeholder="Alt text" />
                  <select className="field h-8 px-1 text-[12px]" value={im.colour ?? ''} onChange={(e) => setF((x) => ({ ...x, images: x.images.map((m, k) => (k === i ? { ...m, colour: e.target.value || null } : m)) }))} aria-label="Colour"><option value="">Any colour</option>{f.colours.map((c) => <option key={c.key}>{c.name}</option>)}</select>
                  <div className="flex justify-between"><button type="button" onClick={() => moveImage(i, -1)} aria-label="Move left">←</button><button type="button" className="text-sale" onClick={() => void removeImage(i)}>Remove</button><button type="button" onClick={() => moveImage(i, 1)} aria-label="Move right">→</button></div>
                </div>
              ))}
              <label className="grid aspect-[4/5] cursor-pointer place-items-center border border-dashed border-line text-center text-[12px] text-smoke hover:border-ink">
                {uploading ? 'Uploading…' : <>+ Upload images<br />JPG/PNG/WebP · max 10 MB</>}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple className="sr-only" onChange={(e) => void upload(e.target.files)} disabled={uploading} />
              </label>
            </div>
            <p className="mt-3 text-[12px] text-smoke">The main image is used in search results, the bag, orders and social sharing. On product cards, the first image tagged with each colour is shown and the second appears on hover. Use ← → to reorder, and tag each image with its colour. Remove deletes the uploaded file; save the product to publish changes.</p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <Field label="Video URL (optional)"><input className={`${inputCls} w-96`} value={f.videoUrl ?? ''} onChange={(e) => set('videoUrl', e.target.value || null)} /></Field>
              <label className={btnGhost}>Upload video<input type="file" accept="video/mp4,video/webm" className="sr-only" onChange={(e) => void uploadVideo(e.target.files?.[0])} /></label>
            </div>
          </Panel>
          <Panel title="Colours & sizes"><ColoursSizes f={f} set={set} /></Panel>
          {!isNew && <Panel title="Variants & stock"><Variants productId={productId} product={f} variants={variants} reload={loadVariants} /></Panel>}
        </div>
        <div className="space-y-6">
          {!isNew && f.isDemo && (
            <Panel title="Demo product">
              <p className="text-[13px] leading-relaxed text-smoke">This product came from the demo catalogue. Its page tells customers that the price, sizes and stock are placeholder data, and removing the demo catalogue would delete it.</p>
              <p className="mt-2 text-[13px] leading-relaxed text-smoke">Once its price, sizes and stock are real, mark it as a real product.</p>
              <button type="button" className={`${btn} mt-4`} onClick={() => void markReal()} disabled={busy}>Mark as a real product</button>
            </Panel>
          )}
          <Panel title="Visibility">
            <div className="space-y-3 text-[14px]">
              {([['published', 'Published (visible in store)'], ['featured', 'Featured'], ['newArrival', 'New arrival'], ['bestSeller', 'Best seller']] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-3"><input type="checkbox" className="accent-ink" checked={Boolean(f[k])} onChange={(e) => set(k, e.target.checked)} />{l}</label>
              ))}
            </div>
          </Panel>
          <Panel title="Tags">
            <Field label="Comma-separated" hint="Used for search and collections. Add “seasonal” to include in the seasonal edit."><input className={inputCls} value={f.tags.join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((t) => t.trim()))} /></Field>
          </Panel>
          <Panel title="Specifications & care">
            <Field label="Specifications (Label: value, one per line)"><textarea className="field-area text-[13px]" rows={4} value={f.specifications.map((s) => `${s.label}: ${s.value}`).join('\n')} onChange={(e) => set('specifications', e.target.value.split('\n').map((l) => { const [label, ...v] = l.split(':'); return { label: label.trim(), value: v.join(':').trim() }; }).filter((s) => s.label))} /></Field>
            <div className="mt-3"><Field label="Care instructions (one per line)"><textarea className="field-area text-[13px]" rows={4} value={f.care.join('\n')} onChange={(e) => set('care', e.target.value.split('\n'))} /></Field></div>
          </Panel>
          <Panel title="SEO">
            <Field label="SEO title" hint={`${(f.seoTitle ?? '').length}/60 · blank uses the product name`}><input className={inputCls} value={f.seoTitle ?? ''} onChange={(e) => set('seoTitle', e.target.value)} maxLength={70} /></Field>
            <div className="mt-3"><Field label="Meta description" hint={`${(f.seoDescription ?? '').length}/155 · blank uses the description`}><textarea className="field-area text-[13px]" rows={3} value={f.seoDescription ?? ''} onChange={(e) => set('seoDescription', e.target.value)} maxLength={170} /></Field></div>
          </Panel>
          {!isNew && <button type="button" className={btnDanger} onClick={() => void remove()} disabled={busy}>Delete product</button>}
        </div>
      </form>
    </AdminPage>
  );
}

function ColoursSizes({ f, set }: { f: Form; set: <K extends keyof Form>(k: K, v: Form[K]) => void }) {
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#111111');
  const [size, setSize] = useState('');
  const addColour = () => { if (!name.trim()) return; const c: ColourOption = { key: slugify(name), name: name.trim(), hex }; if (!f.colours.some((x) => x.key === c.key)) set('colours', [...f.colours, c]); setName(''); };
  return (
    <div className="space-y-5 text-[14px]">
      <div>
        <p className="label">Colours</p>
        <div className="flex flex-wrap gap-2">{f.colours.map((c) => <span key={c.key} className="inline-flex items-center gap-2 border border-line px-2 py-1"><span className="h-4 w-4 rounded-full border" style={{ background: c.hex }} />{c.name}<button type="button" aria-label={`Remove ${c.name}`} onClick={() => set('colours', f.colours.filter((x) => x.key !== c.key))}>×</button></span>)}</div>
        <div className="mt-2 flex gap-2"><input className={`${inputCls} w-40`} placeholder="Colour name" value={name} onChange={(e) => setName(e.target.value)} /><input type="color" value={hex} onChange={(e) => setHex(e.target.value)} className="h-10 w-12 border border-line" aria-label="Colour swatch" /><button type="button" className={btnGhost} onClick={addColour}>Add</button></div>
      </div>
      <div>
        <p className="label">Sizes</p>
        <div className="flex flex-wrap gap-2">{f.sizes.map((s) => <span key={s} className="inline-flex items-center gap-2 border border-line px-2 py-1">{s}<button type="button" aria-label={`Remove ${s}`} onClick={() => set('sizes', f.sizes.filter((x) => x !== s))}>×</button></span>)}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${inputCls} w-28`} placeholder="Size" value={size} onChange={(e) => setSize(e.target.value)} />
          <button type="button" className={btnGhost} onClick={() => { if (size.trim() && !f.sizes.includes(size.trim())) set('sizes', [...f.sizes, size.trim()]); setSize(''); }}>Add</button>
          {Object.entries(SIZE_PRESETS).map(([k, v]) => <button key={k} type="button" className="text-[12px] link" onClick={() => set('sizes', v)}>{k}</button>)}
        </div>
      </div>
    </div>
  );
}

function Variants({ productId, product, variants, reload }: { productId: string; product: Form; variants: ProductVariant[]; reload: () => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const missing = product.colours.flatMap((c) => product.sizes.map((s) => ({ colour: c.name, colourKey: c.key, size: s }))).filter((m) => !variants.some((v) => v.colour === m.colour && v.size === m.size));
  const generate = async () => {
    setBusy(true);
    try {
      const b = writeBatch(db);
      for (const m of missing) {
        const sku = `${product.sku}-${m.colourKey.toUpperCase().slice(0, 6)}-${m.size}`.replace(/\s+/g, '').toUpperCase();
        b.set(doc(db, 'productVariants', sku), { productId, sku, size: m.size, colour: m.colour, stock: 0, active: true });
      }
      await b.commit(); await reload(); toast(`${missing.length} variant(s) created with 0 stock`, 'ok');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {missing.length > 0 && <div className="flex items-center justify-between bg-bone p-3 text-[13px]"><span>{missing.length} colour/size combinations have no variant yet.</span><button type="button" className={btn} onClick={() => void generate()} disabled={busy}>Create variants</button></div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="bg-bone"><tr>{['Variant SKU', 'Colour', 'Size', 'Stock', 'Adjust', 'Active'].map((h) => <th key={h} className="px-2 py-2 text-[11px] uppercase tracking-wider text-smoke">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{variants.map((v) => <VariantRow key={v.id} v={v} reload={reload} />)}</tbody>
        </table>
      </div>
      <p className="text-[12px] text-smoke">Stock changes go through an audited server function and appear in Inventory history.</p>
    </div>
  );
}

function VariantRow({ v, reload }: { v: ProductVariant; reload: () => Promise<void> }) {
  const toast = useToast();
  const [delta, setDelta] = useState('');
  const apply = async (mode: 'set' | 'delta') => {
    const n = Number(delta);
    if (!Number.isInteger(n) || (mode === 'set' && n < 0)) return toast('Enter a whole number', 'error');
    try { await adminApi.adjustStock({ variantId: v.id, mode, value: n, note: 'Product editor' }); setDelta(''); await reload(); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };
  return (
    <tr>
      <td className="px-2 py-2 font-mono text-[12px]">{v.sku}</td><td className="px-2">{v.colour}</td><td className="px-2">{v.size}</td>
      <td className={`px-2 font-semibold ${v.stock <= 0 ? 'text-sale' : ''}`}>{v.stock}</td>
      <td className="px-2"><div className="flex gap-1"><input className="field h-8 w-20 px-2 text-[12px]" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="±n / n" aria-label={`Stock for ${v.sku}`} /><button type="button" className="border border-line px-2 text-[11px] hover:border-ink" onClick={() => void apply('delta')}>+/−</button><button type="button" className="border border-line px-2 text-[11px] hover:border-ink" onClick={() => void apply('set')}>Set</button></div></td>
      <td className="px-2"><input type="checkbox" className="accent-ink" checked={v.active !== false} onChange={(e) => updateDoc(doc(db, 'productVariants', v.id), { active: e.target.checked }).then(reload).catch((er) => toast(errorMessage(er), 'error'))} aria-label="Active" /></td>
    </tr>
  );
}

