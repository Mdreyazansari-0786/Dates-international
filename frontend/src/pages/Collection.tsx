import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import type { Product } from '@shared';
import { listProducts } from '@/lib/catalog';
import { Listing, PageHead } from '@/components/Listing';
import { Seo } from '@/components/Seo';
import { useSite } from '@/context/Settings';
import { genderLabel } from '@/lib/util';
import NotFound from './NotFound';

const COLLECTIONS: Record<string, { title: string; intro: string; sort?: string }> = {
  new: { title: 'New Arrivals', intro: 'The latest pieces from the DATES studio.' },
  featured: { title: 'Featured', intro: 'Editor’s picks from the current DATES collection.' },
  bestsellers: { title: 'Best Sellers', intro: 'The pieces our customers come back for.', sort: 'popular' },
  trending: { title: 'Trending Now', intro: 'What is moving fastest this week.', sort: 'popular' },
  sale: { title: 'Sale', intro: 'Selected styles at reduced prices, while stock lasts.' },
  seasonal: { title: 'Seasonal Edit', intro: '' },
};

export default function Collection() {
  const { slug = '' } = useParams();
  const [sp] = useSearchParams();
  const gender = sp.get('gender');
  const { settings } = useSite();
  const meta = COLLECTIONS[slug];
  const [state, setState] = useState<{ products: Product[]; loading: boolean }>({ products: [], loading: true });

  useEffect(() => {
    if (!meta) return;
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    const load = async () => {
      switch (slug) {
        case 'new': return listProducts({ kind: 'flag', flag: 'newArrival' }, 200);
        case 'featured': return listProducts({ kind: 'flag', flag: 'featured' }, 200);
        case 'bestsellers': return listProducts({ kind: 'bestSellers' }, 200);
        case 'trending': return listProducts({ kind: 'trending' }, 60);
        case 'seasonal': return listProducts({ kind: 'tag', tag: 'seasonal' }, 200);
        case 'sale': return (await listProducts({ kind: 'latest' }, 500)).filter((p) => p.salePrice != null && p.salePrice < p.price);
        default: return [];
      }
    };
    load().then((ps) => live && setState({ products: gender ? ps.filter((p) => p.gender === gender) : ps, loading: false }))
      .catch(() => live && setState({ products: [], loading: false }));
    return () => { live = false; };
  }, [slug, gender, meta]);

  if (!meta) return <NotFound />;
  const title = slug === 'seasonal' ? settings.seasonal.title : meta.title;
  const intro = slug === 'seasonal' ? settings.seasonal.subtitle : meta.intro;
  return (
    <>
      <Seo title={gender ? `${title} · ${genderLabel(gender)}` : title} description={intro} path={`/collections/${slug}`} />
      <PageHead eyebrow={gender ? genderLabel(gender) : 'Collection'} title={title} intro={intro} />
      <Listing products={state.products} loading={state.loading} initialSort={meta.sort} />
    </>
  );
}
