import { SITE_URL } from '@/lib/firebase';
import { useSite } from '@/context/Settings';

/**
 * Per-page head tags. React 19 hoists <title>/<meta>/<link> into <head>.
 * Product pages are additionally server-rendered by the seoProduct function for crawlers.
 */
export function Seo({ title, description, path, image, noindex, jsonLd, type = 'website' }: {
  title?: string; description?: string; path?: string; image?: string; noindex?: boolean; jsonLd?: object | object[]; type?: string;
}) {
  const { settings } = useSite();
  const t = title ? `${title} · DATES` : settings.seo.defaultTitle;
  const d = description || settings.seo.defaultDescription;
  const url = `${SITE_URL}${path ?? (typeof location !== 'undefined' ? location.pathname : '/')}`;
  const img = image || settings.seo.ogImage;
  const abs = img.startsWith('http') ? img : `${SITE_URL}${img}`;
  const lds = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];
  return (
    <>
      <title>{t}</title>
      <meta name="description" content={d} />
      <link rel="canonical" href={url} />
      {noindex && <meta name="robots" content="noindex,nofollow" />}
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content="DATES" />
      <meta property="og:title" content={t} />
      <meta property="og:description" content={d} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={abs} />
      <meta name="twitter:card" content="summary_large_image" />
      {lds.map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      ))}
    </>
  );
}

export const breadcrumbLd = (items: { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: `${SITE_URL}${it.path}` })),
});
