import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { possessive, type Product } from '@shared';
import { listProducts } from '@/lib/catalog';
import { useSite, subcategoriesOf } from '@/context/Settings';
import { Listing, PageHead } from '@/components/Listing';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Seo, breadcrumbLd } from '@/components/Seo';
import { genderLabel, cx } from '@/lib/util';
import NotFound from './NotFound';

export default function Shop() {
  const { gender = '', sub } = useParams();
  const { categories, loaded } = useSite();
  const [state, setState] = useState<{ products: Product[]; loading: boolean }>({ products: [], loading: true });
  const valid = ['men', 'women', 'kids'].includes(gender);
  const category = sub ? categories.find((c) => c.parentId === gender && c.slug === sub) : categories.find((c) => c.id === gender);

  useEffect(() => {
    if (!valid) return;
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    const f = sub ? { kind: 'category' as const, categoryId: `${gender}-${sub}` } : { kind: 'gender' as const, gender };
    listProducts(f, 300).then((products) => live && setState({ products, loading: false })).catch(() => live && setState({ products: [], loading: false }));
    return () => { live = false; };
  }, [gender, sub, valid]);

  if (!valid || (loaded && sub && !category)) return <NotFound />;
  const g = genderLabel(gender);
  const title = sub ? `${possessive(g)} ${category?.name ?? ''}` : `${possessive(g)} Clothing`;
  const crumbs = [{ name: 'Home', path: '/' }, { name: g, path: `/shop/${gender}` }, ...(sub && category ? [{ name: category.name, path: `/shop/${gender}/${sub}` }] : [])];

  return (
    <>
      <Seo title={category?.seoTitle?.replace(/ · DATES$/, '') || title} description={category?.seoDescription || category?.description} path={`/shop/${gender}${sub ? `/${sub}` : ''}`} jsonLd={breadcrumbLd(crumbs)} image={category?.image ?? undefined} />
      <PageHead title={title} intro={category?.description}>
        <div className="mt-5"><Breadcrumbs items={crumbs} /></div>
        <nav aria-label={`${g} categories`} className="hide-scrollbar -mx-4 mt-8 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <Link to={`/shop/${gender}`} className={cx('shrink-0 border px-4 py-2 text-[13px]', !sub ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink')}>All</Link>
          {subcategoriesOf(categories, gender).map((c) => (
            <Link key={c.id} to={`/shop/${gender}/${c.slug}`} className={cx('shrink-0 border px-4 py-2 text-[13px]', sub === c.slug ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink')}>{c.name}</Link>
          ))}
        </nav>
      </PageHead>
      <Listing products={state.products} loading={state.loading} />
    </>
  );
}
