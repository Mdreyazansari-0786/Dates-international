import { onRequest } from 'firebase-functions/v2/https';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { REGION, SITE_URL, cfg, db } from './lib/core';
import { effectivePrice, responsiveSources, type Category, type Product } from '../../../shared';

// The built SPA shell (frontend/dist/index.html) is copied next to the bundle at build time.
const here = path.dirname(fileURLToPath(import.meta.url));
const shellPath = path.join(here, 'shell.html');
const SHELL = existsSync(shellPath)
  ? readFileSync(shellPath, 'utf8')
  : '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>DATES</title></head><body><div id="root"></div></body></html>';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const abs = (u: string) => (u.startsWith('http') ? u : `${cfg(SITE_URL)}${u}`);

// Same sizes as the product gallery's main photo (frontend/src/pages/Product.tsx), so the preload and the fallback
// picture fetch exactly the file the app then shows (no second download).
const HERO_SIZES = '(min-width: 1024px) 55vw, 100vw';

/** Starts downloading the main product photo with the HTML, instead of after the app and Firestore load. */
function heroPreload(url?: string) {
  if (!url) return '';
  const src = responsiveSources(url);
  return src
    ? `<link rel="preload" as="image" type="image/avif" imagesrcset="${esc(src.avif)}" imagesizes="${HERO_SIZES}" fetchpriority="high">`
    : `<link rel="preload" as="image" href="${esc(abs(url))}" fetchpriority="high">`;
}

/** Crawlable photo in the fallback content, using the optimised AVIF/WebP files where they exist. */
function heroPicture(url: string | undefined, alt: string) {
  if (!url) return '';
  const src = responsiveSources(url);
  const img = `<img src="${esc(abs(url))}" alt="${esc(alt)}" width="1200" height="1500" style="max-width:600px;height:auto" fetchpriority="high">`;
  return src
    ? `<picture><source type="image/avif" srcset="${esc(src.avif)}" sizes="${HERO_SIZES}"><source type="image/webp" srcset="${esc(src.webp)}" sizes="${HERO_SIZES}">${img}</picture>`
    : img;
}

function inject(head: string, body = '') {
  // replace the default <title> and description in the shell, then add our tags
  let html = SHELL.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<meta name="description"[^>]*>/, '');
  html = html.replace('</head>', `${head}\n</head>`);
  if (body) html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  return html;
}

/** Server-rendered meta, Open Graph, canonical and Product/Breadcrumb JSON-LD for product pages. */
export const seoProduct = onRequest({ region: REGION, memory: '256MiB' }, async (req, res) => {
  const slug = decodeURIComponent(req.path.split('/').filter(Boolean)[1] || '');
  const snap = slug ? await db.collection('products').where('slug', '==', slug).where('published', '==', true).limit(1).get() : null;
  res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
  if (!snap || snap.empty) {
    res.status(404).send(inject('<title>Not found · DATES</title><meta name="robots" content="noindex">'));
    return;
  }
  const p = { id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Product, 'id'>) } as Product;
  const vs = await db.collection('productVariants').where('productId', '==', p.id).get();
  const inStock = vs.docs.some((d) => (d.data().stock as number) > 0);
  const cat = await db.collection('categories').doc(p.categoryId).get();
  const c = cat.data() as Category | undefined;
  const url = `${cfg(SITE_URL)}/product/${p.slug}`;
  const title = p.seoTitle || `${p.name} · ${p.gender === 'kids' ? 'Kids' : p.gender === 'men' ? 'Men' : 'Women'} · DATES`;
  const desc = p.seoDescription || p.description.slice(0, 155);
  const price = (effectivePrice(p) / 100).toFixed(2);
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku, description: p.description,
    image: p.images.map((i) => abs(i.url)), brand: { '@type': 'Brand', name: 'DATES' }, color: p.colours.map((x) => x.name).join(', '),
    material: p.material,
    offers: { '@type': 'Offer', url, priceCurrency: 'INR', price, availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', itemCondition: 'https://schema.org/NewCondition' },
    ...(p.ratingCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg, reviewCount: p.ratingCount } } : {}),
  };
  const crumbs = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: cfg(SITE_URL) },
      { '@type': 'ListItem', position: 2, name: p.gender[0].toUpperCase() + p.gender.slice(1), item: `${cfg(SITE_URL)}/shop/${p.gender}` },
      ...(c ? [{ '@type': 'ListItem', position: 3, name: c.name, item: `${cfg(SITE_URL)}/shop/${p.gender}/${c.slug}` }] : []),
      { '@type': 'ListItem', position: c ? 4 : 3, name: p.name, item: url },
    ],
  };
  const head = `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="product"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${abs(p.images[0]?.url ?? '')}">
<meta property="product:price:amount" content="${price}"><meta property="product:price:currency" content="INR">
<meta name="twitter:card" content="summary_large_image">
${heroPreload(p.images[0]?.url)}
<script type="application/ld+json">${JSON.stringify(productLd).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify(crumbs).replace(/</g, '\\u003c')}</script>`;
  // crawlable fallback content; React replaces it on hydration
  const body = `<main style="font-family:Helvetica,Arial,sans-serif;padding:40px"><h1>${esc(p.name)}</h1><p>₹${price}</p><p>${esc(p.description)}</p>${heroPicture(p.images[0]?.url, p.name)}</main>`;
  res.status(200).send(inject(head, body));
});

export const sitemap = onRequest({ region: REGION, memory: '256MiB' }, async (_req, res) => {
  const site = cfg(SITE_URL);
  const [products, categories] = await Promise.all([
    db.collection('products').where('published', '==', true).select('slug', 'updatedAt').get(),
    db.collection('categories').where('active', '==', true).get(),
  ]);
  const urls: { loc: string; lastmod?: number; priority: string }[] = [
    { loc: `${site}/`, priority: '1.0' },
    ...['men', 'women', 'kids'].map((g) => ({ loc: `${site}/shop/${g}`, priority: '0.9' })),
    ...categories.docs.filter((d) => d.data().parentId).map((d) => ({ loc: `${site}/shop/${d.data().gender}/${d.data().slug}`, priority: '0.8' })),
    ...products.docs.map((d) => ({ loc: `${site}/product/${d.data().slug}`, lastmod: d.data().updatedAt as number | undefined, priority: '0.7' })),
    ...['new', 'bestsellers', 'featured', 'trending', 'sale', 'seasonal'].map((c) => ({ loc: `${site}/collections/${c}`, priority: '0.6' })),
    ...['about', 'help/shipping', 'help/returns', 'help/size-guide', 'help/faq', 'help/contact', 'help/privacy', 'help/terms'].map((p) => ({ loc: `${site}/${p}`, priority: '0.3' })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}<priority>${u.priority}</priority></url>`)
    .join('\n')}\n</urlset>`;
  res.set('Content-Type', 'application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
});

export const robots = onRequest({ region: REGION }, async (_req, res) => {
  res.set('Content-Type', 'text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /checkout\nDisallow: /cart\nDisallow: /unsubscribe\nSitemap: ${cfg(SITE_URL)}/sitemap.xml\n`);
});
