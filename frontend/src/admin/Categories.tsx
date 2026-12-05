import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import type { Category, Gender } from '@shared';
import { slugify } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { clearCatalogCache } from '@/lib/catalog';
import { useToast } from '@/context/Toast';
import { AdminPage, Field, Panel, btn, btnGhost, inputCls } from './ui';

export default function Categories() {
  const toast = useToast();
  const [cats, setCats] = useState<Category[]>([]);
  const [edit, setEdit] = useState<Partial<Category> | null>(null);
  const load = () => getDocs(collection(db, 'categories')).then((s) => setCats(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }) as Category).sort((a, b) => a.order - b.order)));
  useEffect(() => { void load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit?.name?.trim() || !edit.gender) return toast('Name and gender are required', 'error');
    const slug = slugify(edit.slug || edit.name);
    const id = edit.id ?? `${edit.gender}-${slug}`;
    if (!edit.id && cats.some((c) => c.id === id)) return toast('A category with this URL already exists', 'error');
    try {
      await setDoc(doc(db, 'categories', id), {
        name: edit.name.trim(), slug, gender: edit.gender, parentId: edit.gender, order: Number(edit.order ?? 0), active: edit.active !== false,
        description: edit.description ?? '', image: edit.image ?? null, seoTitle: edit.seoTitle ?? '', seoDescription: edit.seoDescription ?? '',
      }, { merge: true });
      clearCatalogCache(); setEdit(null); await load(); toast('Category saved', 'ok');
    } catch (e2) { toast(errorMessage(e2), 'error'); }
  };
  const remove = async (c: Category) => {
    const used = await getDocs(query(collection(db, 'products'), where('categoryId', '==', c.id)));
    if (!used.empty) return toast(`${used.size} product(s) use this category — move them first, or hide the category.`, 'error');
    if (!confirm(`Delete ${c.name}?`)) return;
    await deleteDoc(doc(db, 'categories', c.id)); clearCatalogCache(); await load();
  };

  return (
    <AdminPage title="Categories" subtitle="Top-level Men / Women / Kids are fixed; manage their subcategories here." actions={<button type="button" className={btn} onClick={() => setEdit({ gender: 'women', active: true, order: 99 })}>Add category</button>}>
      {edit && (
        <Panel title={edit.id ? `Edit ${edit.name}` : 'New category'}>
          <form onSubmit={save} className="grid gap-4 md:grid-cols-3">
            <Field label="Name"><input className={inputCls} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Gender"><select className={inputCls} value={edit.gender} disabled={Boolean(edit.id)} onChange={(e) => setEdit({ ...edit, gender: e.target.value as Gender })}><option value="women">Women</option><option value="men">Men</option><option value="kids">Kids</option></select></Field>
            <Field label="URL slug"><input className={inputCls} value={edit.slug ?? ''} disabled={Boolean(edit.id)} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} placeholder="auto" /></Field>
            <Field label="Sort order"><input className={inputCls} type="number" value={edit.order ?? 0} onChange={(e) => setEdit({ ...edit, order: Number(e.target.value) })} /></Field>
            <Field label="Image URL"><input className={inputCls} value={edit.image ?? ''} onChange={(e) => setEdit({ ...edit, image: e.target.value })} /></Field>
            <label className="flex items-center gap-3 pt-6 text-[14px]"><input type="checkbox" className="accent-ink" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Visible</label>
            <div className="md:col-span-3"><Field label="Description"><textarea className="field-area text-[14px]" rows={2} value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field></div>
            <Field label="SEO title"><input className={inputCls} value={edit.seoTitle ?? ''} onChange={(e) => setEdit({ ...edit, seoTitle: e.target.value })} /></Field>
            <div className="md:col-span-2"><Field label="SEO description"><input className={inputCls} value={edit.seoDescription ?? ''} onChange={(e) => setEdit({ ...edit, seoDescription: e.target.value })} /></Field></div>
            <div className="flex gap-2"><button className={btn}>Save</button><button type="button" className={btnGhost} onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </Panel>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        {(['women', 'men', 'kids'] as const).map((g) => (
          <Panel key={g} title={g}>
            <ul className="divide-y divide-line text-[14px]">
              {cats.filter((c) => c.parentId === g).map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2">
                  <span>{c.name}{c.active === false && <span className="ml-2 text-[11px] text-smoke">hidden</span>}</span>
                  <span className="flex gap-3 text-[12px]"><button type="button" className="link" onClick={() => setEdit(c)}>Edit</button><button type="button" className="text-sale" onClick={() => void remove(c)}>Delete</button></span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
      <p className="text-[12px] text-smoke">Deleting is blocked while products use a category.</p>
    </AdminPage>
  );
}
