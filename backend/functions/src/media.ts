import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getStorage } from 'firebase-admin/storage';
import { z } from 'zod';
import { REGION, db, parse, requireAdmin, logger } from './lib/core';

const PREFIXES = ['products/', 'content/'];
type Use = { type: 'product' | 'category' | 'settings'; id: string; label: string; field: string };

function bucket() {
  try { return getStorage().bucket(); } catch {
    return getStorage().bucket(`${process.env.GCLOUD_PROJECT}.appspot.com`);
  }
}

/** Storage object path from a Firebase download URL (…/o/<encoded path>?alt=media…); null for site files and other hosts. */
export function storagePath(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/o\/([^?#]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/** Every image and video the store currently uses, and where. */
async function references() {
  const refs = new Map<string, Use[]>();
  const add = (url: string | null | undefined, use: Use) => { if (url) refs.set(url, [...(refs.get(url) ?? []), use]); };
  const issues: { severity: 'error' | 'warning'; text: string; link: string }[] = [];
  const [products, categories, settings] = await Promise.all([
    db.collection('products').get(), db.collection('categories').get(), db.doc('settings/site').get(),
  ]);
  for (const d of products.docs) {
    const raw = d.data() as { name?: string; published?: boolean; images?: { url: string; alt?: string; colour?: string | null }[]; videoUrl?: string | null; colours?: { name: string }[] };
    const p = { ...raw, name: raw.name?.trim() || `Unnamed product ${d.id}` };
    const images = p.images ?? [];
    images.forEach((im, i) => add(im.url, { type: 'product', id: d.id, label: p.name, field: i === 0 ? 'main image' : `image ${i + 1}` }));
    add(p.videoUrl, { type: 'product', id: d.id, label: p.name, field: 'video' });
    const link = `/admin/products/${d.id}`;
    if (!images.length) issues.push({ severity: p.published ? 'error' : 'warning', text: `${p.name}: no photos${p.published ? ' (published!)' : ''}`, link });
    const noAlt = images.filter((im) => !im.alt?.trim()).length;
    if (noAlt) issues.push({ severity: 'warning', text: `${p.name}: ${noAlt} image(s) without alt text (needed for accessibility and SEO)`, link });
    if ((p.colours?.length ?? 0) > 1) {
      const missing = (p.colours ?? []).filter((c) => !images.some((im) => im.colour === c.name)).map((c) => c.name);
      if (missing.length) issues.push({ severity: 'warning', text: `${p.name}: no photo tagged ${missing.join(', ')} — shoppers see another colour's photo`, link });
    }
  }
  for (const d of categories.docs) add(d.data().image, { type: 'category', id: d.id, label: d.data().name ?? d.id, field: 'image' });
  const s = settings.data() ?? {};
  const st = (field: string, url?: string) => add(url, { type: 'settings', id: 'site', label: 'Homepage & SEO', field });
  st('hero video', s.hero?.videoUrl); st('hero video (phones)', s.hero?.mobileVideoUrl); st('hero poster', s.hero?.posterUrl);
  st('promo banner', s.promo?.image); st('seasonal image', s.seasonal?.image); st('social sharing image', s.seo?.ogImage);
  // homepage campaigns edited in Settings: a photo they show must never be deleted as "unused"
  type Look = { image?: { src?: string } };
  const camp = (field: string, url?: string) => add(url, { type: 'settings', id: 'site', label: 'Homepage campaigns', field });
  const hero = Array.isArray(s.campaigns?.hero) ? (s.campaigns.hero as { collection?: string; looks?: Look[] }[]) : [];
  hero.forEach((c, i) => (c?.looks ?? []).forEach((l, j) => camp(`${c?.collection || `campaign ${i + 1}`} photo ${j + 1}`, l?.image?.src)));
  const layers = (Array.isArray(s.campaigns?.layers?.looks) ? s.campaigns.layers.looks : []) as Look[];
  layers.forEach((l, j) => camp(`Winter Layers photo ${j + 1}`, l?.image?.src));
  return { refs, issues };
}

/** Admin: the media library — files in Storage, what uses each, broken references and photo problems. */
export const adminMediaAudit = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const b = bucket();
  const lists = await Promise.all(PREFIXES.map((prefix) => b.getFiles({ prefix }).then(([f]) => f).catch((e) => { logger.warn('listing failed', e); return []; })));
  const files = lists.flat().filter((f) => !f.name.endsWith('/'));
  const { refs, issues } = await references();
  const byPath = new Map<string, Use[]>();
  for (const [url, uses] of refs) { const p = storagePath(url); if (p) byPath.set(p, [...(byPath.get(p) ?? []), ...uses]); }
  const names = new Set(files.map((f) => f.name));
  const missing = [...byPath.entries()].filter(([p]) => PREFIXES.some((x) => p.startsWith(x)) && !names.has(p));
  for (const [p, uses] of missing) for (const u of uses)
    issues.push({ severity: 'error', text: `${u.label}: ${u.field} points to a file that no longer exists (${p})`, link: u.type === 'product' ? `/admin/products/${u.id}` : u.type === 'category' ? '/admin/categories' : '/admin/settings' });
  return {
    files: files.map((f) => ({
      path: f.name, size: Number(f.metadata.size ?? 0), contentType: String(f.metadata.contentType ?? ''), updated: f.metadata.updated ?? null,
      usedBy: byPath.get(f.name) ?? [],
    })).sort((x, y) => String(y.updated).localeCompare(String(x.updated))),
    inUse: [...refs.entries()].map(([url, usedBy]) => ({ url, usedBy, stored: Boolean(storagePath(url)) })),
    issues: issues.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'error' ? -1 : 1)),
  };
});

/** Admin: delete uploaded files that nothing uses. Files still in use are refused (checked again here). */
export const adminMediaDelete = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const { paths } = parse(z.object({ paths: z.array(z.string().min(1).max(500)).min(1).max(200) }), req.data);
  if (paths.some((p) => !PREFIXES.some((x) => p.startsWith(x)) || p.includes('..'))) throw new HttpsError('invalid-argument', 'Only uploaded product and content files can be deleted.');
  const { refs } = await references();
  const used = new Set([...refs.keys()].map(storagePath).filter(Boolean));
  const inUse = paths.filter((p) => used.has(p));
  if (inUse.length) throw new HttpsError('failed-precondition', `Still in use, not deleted: ${inUse.join(', ')}`);
  const b = bucket();
  await Promise.all(paths.map((p) => b.file(p).delete({ ignoreNotFound: true })));
  return { deleted: paths.length };
});
