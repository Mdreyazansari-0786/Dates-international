import {
  collection, doc, getDoc, getDocs, limit as qLimit, orderBy, query, where, type QueryConstraint,
} from 'firebase/firestore/lite';
import { dbLite as db } from './db-lite';
import { DEFAULT_SETTINGS, type Category, type Product, type ProductVariant, type Review, type SiteSettings } from '@shared';

// Small in-memory cache so navigating back and forth does not refetch the same data.
const cache = new Map<string, { at: number; value: unknown }>();
const TTL = 60_000;
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}
export const clearCatalogCache = () => cache.clear();

const toProduct = (d: { id: string; data: () => unknown }) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }) as Product;

export type ProductFilter =
  | { kind: 'gender'; gender: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'flag'; flag: 'newArrival' | 'featured' }
  | { kind: 'bestSellers'; gender?: string }
  | { kind: 'trending' }
  | { kind: 'latest' }
  | { kind: 'tag'; tag: string };

/** Published products only — the security rules reject any query that could return unpublished ones. */
export function listProducts(f: ProductFilter, max = 60): Promise<Product[]> {
  return cached(`p:${JSON.stringify(f)}:${max}`, async () => {
    const c: QueryConstraint[] = [where('published', '==', true)];
    switch (f.kind) {
      case 'gender': c.push(where('gender', '==', f.gender), orderBy('createdAt', 'desc')); break;
      case 'category': c.push(where('categoryId', '==', f.categoryId), orderBy('createdAt', 'desc')); break;
      case 'flag': c.push(where(f.flag, '==', true), orderBy('createdAt', 'desc')); break;
      case 'bestSellers':
        if (f.gender) c.push(where('gender', '==', f.gender), orderBy('soldCount', 'desc'));
        else c.push(where('bestSeller', '==', true), orderBy('soldCount', 'desc'));
        break;
      case 'trending': c.push(orderBy('soldCount', 'desc')); break;
      case 'latest': c.push(orderBy('createdAt', 'desc')); break;
      case 'tag': c.push(where('tags', 'array-contains', f.tag.toLowerCase()), orderBy('createdAt', 'desc')); break;
    }
    c.push(qLimit(max));
    const snap = await getDocs(query(collection(db, 'products'), ...c));
    return snap.docs.map(toProduct);
  });
}

export function getProductBySlug(slug: string): Promise<Product | null> {
  return cached(`slug:${slug}`, async () => {
    const snap = await getDocs(query(collection(db, 'products'), where('published', '==', true), where('slug', '==', slug), qLimit(1)));
    return snap.empty ? null : toProduct(snap.docs[0]);
  });
}

/** Several published products by slug in one query (Firestore `in`: up to 30 slugs). Missing ones are simply absent. */
export function getProductsBySlugs(slugs: string[]): Promise<Product[]> {
  const unique = [...new Set(slugs)].filter(Boolean).slice(0, 30);
  return cached(`slugs:${unique.join(',')}`, async () => {
    if (!unique.length) return [];
    const snap = await getDocs(query(collection(db, 'products'), where('published', '==', true), where('slug', 'in', unique)));
    return snap.docs.map(toProduct);
  });
}

export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  const unique = [...new Set(ids)].filter(Boolean);
  const results = await Promise.all(unique.map((id) => cached(`id:${id}`, async () => {
    try {
      const s = await getDoc(doc(db, 'products', id));
      return s.exists() ? toProduct(s) : null;
    } catch { return null; } // unpublished products are not readable — treat as unavailable
  })));
  return results.filter((p): p is Product => Boolean(p));
}

export async function getVariants(productId: string, fresh = false): Promise<ProductVariant[]> {
  const load = async () => {
    const snap = await getDocs(query(collection(db, 'productVariants'), where('productId', '==', productId)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductVariant, 'id'>) })).filter((v) => v.active !== false);
  };
  if (fresh) { const v = await load(); cache.set(`v:${productId}`, { at: Date.now(), value: v }); return v; }
  return cached(`v:${productId}`, load);
}

export async function getVariantsByIds(ids: string[]): Promise<Map<string, ProductVariant>> {
  const out = new Map<string, ProductVariant>();
  await Promise.all([...new Set(ids)].map(async (id) => {
    const s = await getDoc(doc(db, 'productVariants', id));
    if (s.exists()) out.set(id, { id, ...(s.data() as Omit<ProductVariant, 'id'>) });
  }));
  return out;
}

export function getCategories(): Promise<Category[]> {
  return cached('categories', async () => {
    const snap = await getDocs(collection(db, 'categories'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }) as Category)
      .filter((c) => c.active !== false)
      .sort((a, b) => a.order - b.order);
  });
}

export function getSettings(): Promise<SiteSettings> {
  return cached('settings', async () => {
    try {
      const s = await getDoc(doc(db, 'settings', 'site'));
      const d = (s.data() ?? {}) as Partial<SiteSettings>;
      return {
        ...DEFAULT_SETTINGS, ...d,
        hero: { ...DEFAULT_SETTINGS.hero, ...(d.hero ?? {}) },
        promo: { ...DEFAULT_SETTINGS.promo, ...(d.promo ?? {}) },
        seasonal: { ...DEFAULT_SETTINGS.seasonal, ...(d.seasonal ?? {}) },
        seo: { ...DEFAULT_SETTINGS.seo, ...(d.seo ?? {}) },
        social: { ...DEFAULT_SETTINGS.social, ...(d.social ?? {}) },
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
}

export function getApprovedReviews(productId: string, max = 30): Promise<Review[]> {
  return cached(`r:${productId}`, async () => {
    const snap = await getDocs(query(collection(db, 'reviews'), where('productId', '==', productId), where('status', '==', 'approved'), orderBy('createdAt', 'desc'), qLimit(max)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }) as Review);
  });
}

/**
 * Catalogue search. Firestore has no full-text search, so we match against the published catalogue
 * in the browser (fine for a boutique catalogue of a few hundred products). For thousands of
 * products, plug in Algolia/Typesense — see docs/KNOWN_LIMITATIONS.md.
 */
export async function searchProducts(q: string): Promise<Product[]> {
  const all = await listProducts({ kind: 'latest' }, 500);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean).map((t) => t.replace(/s$/, ''));
  if (!terms.length) return [];
  const scored = all.map((p) => {
    const hay = [p.name, p.description, p.material, p.gender, p.categoryId, ...p.tags, ...p.colours.map((c) => c.name)].join(' ').toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (!hay.includes(t)) return { p, score: -1 };
      if (p.name.toLowerCase().includes(t)) score += 3;
      if (p.tags.some((x) => x.startsWith(t))) score += 2;
      score += 1;
    }
    return { p, score };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).map((s) => s.p);
}
