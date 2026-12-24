import { useEffect, useState, type ReactNode } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import type { CampaignLook, HeroCampaign, HomeCampaigns, LayersBanner, Product } from '@shared';
import { db } from '@/lib/firebase';
import { HERO_SLIDES } from '@/config/heroSlides';
import { LAYERS_CAMPAIGN } from '@/config/homeCampaigns';
import { isPhotoSrc, isSafeLink, sameValue } from '@/lib/campaigns';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { cx } from '@/lib/util';
import { ImageUploadField } from './ImageUpload';
import { Field, btnGhost, inputCls } from './ui';

/**
 * Admin → Settings → Homepage campaigns: the hero carousel's five campaigns and the Winter Layers banner.
 * Everything is edited here and saved with the other settings (settings/site.campaigns). Each photo names the
 * catalogue product worn, so the homepage can show its live name and price; the photo can be one of that product's
 * own photos, an upload, or a pasted URL. "Restore original" brings back the version built into the site.
 */

type Look = CampaignLook;
type ShopLook = LayersBanner['looks'][number];
type CatalogItem = Pick<Product, 'slug' | 'name' | 'gender' | 'published' | 'images'>;

// sized so the longest copy still fits the hero beside its photos (checked at 390, 1024, 1280 and 1440 px)
export const LIMITS = { collection: 24, headline: 40, text: 120, button: 22, link: 200, alt: 160, kicker: 24 } as const;

const FOCUS: [string, string][] = [
  ['50% 15%', 'Top (head near the top edge)'],
  ['50% 28%', 'Upper body'],
  ['50% 50%', 'Centre'],
  ['50% 75%', 'Lower'],
];

const GENDER: Record<string, string> = { women: 'Women', men: 'Men', kids: 'Kids', unisex: 'Unisex' };

/** The first problem that stops the campaigns being saved, and which campaign to open to fix it. */
export function campaignProblem(c: HomeCampaigns): { message: string; open: string } | null {
  if (!c.hero.some((h) => h.active)) return { message: 'Show at least one homepage campaign.', open: c.hero[0]?.id ?? '' };
  const link = (v: string) => isSafeLink(v.trim());
  for (const h of c.hero) {
    const who = `Campaign “${h.collection.trim() || h.id}”`;
    const fail = (message: string) => ({ message: `${who}: ${message}`, open: h.id });
    if (!link(h.cta.href)) return fail('the main button link must start with / (a page on this site) or https://');
    if (!link(h.secondary.href)) return fail('the second button link must start with / (a page on this site) or https://');
    if (!h.active) continue;
    if (!h.collection.trim()) return fail('add a campaign label.');
    if (!h.headline.trim()) return fail('add a headline.');
    if (!h.cta.label.trim() || !h.secondary.label.trim()) return fail('both buttons need a text.');
    for (const [i, l] of h.looks.entries()) {
      if (!isPhotoSrc(l.image.src.trim())) return fail(`choose photo ${i + 1}.`);
      if (!l.image.alt.trim()) return fail(`describe photo ${i + 1} for screen readers.`);
    }
  }
  const b = c.layers;
  for (const [i, l] of b.looks.entries()) {
    const fail = (message: string) => ({ message: `Winter Layers banner, photo ${i + 1}: ${message}`, open: 'layers' });
    if (!link(l.shop.href)) return fail('the link must start with / (a page on this site) or https://');
    if (!b.active) continue;
    if (!isPhotoSrc(l.image.src.trim())) return fail('choose a photo.');
    if (!l.image.alt.trim()) return fail('describe the photo for screen readers.');
    if (!l.shop.label.trim()) return fail('add the link text.');
  }
  if (b.active && !b.headline.trim()) return { message: 'Winter Layers banner: add a headline.', open: 'layers' };
  return null;
}

/** All catalogue products (published or not), for the "product worn" lists. */
function useCatalog() {
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  useEffect(() => {
    getDocs(collection(db, 'products'))
      .then((q) => setItems(q.docs.map((d) => d.data() as Product)
        .map(({ slug, name, gender, published, images }) => ({ slug, name, gender, published, images: images ?? [] }))
        .sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setItems([]));
  }, []);
  return items;
}

export function CampaignsPanel({ value, onChange, open, setOpen }: {
  value: HomeCampaigns; onChange: (c: HomeCampaigns) => void; open: string | null; setOpen: (id: string | null) => void;
}) {
  const catalog = useCatalog();
  const shown = value.hero.filter((h) => h.active);
  const setHero = (id: string, next: HeroCampaign) => onChange({ ...value, hero: value.hero.map((h) => (h.id === id ? next : h)) });
  const editing = value.hero.find((h) => h.id === open);

  return (
    <div className="mt-6 border-t border-line pt-5">
      <p className="text-[13px] font-medium">Homepage campaign carousel ({value.hero.length} campaigns, {shown.length} shown)</p>
      <p className="mt-1 text-[13px] text-smoke">
        The homepage opens with these campaigns as a wide banner, changing every 5.5 seconds, in this order. Each shows one photo (photo 1), its label in large capitals with the headline as a small line above it, two buttons
        and a “Shop the look” card for the garment worn, whose photo, name and price are read live from the catalogue. Choose a campaign to edit it, then <strong>Save settings</strong>.
      </p>
      <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {value.hero.map((h) => {
          const number = h.active ? String(shown.indexOf(h) + 1).padStart(2, '0') : null;
          const on = open === h.id;
          return (
            <li key={h.id}>
              <button type="button" onClick={() => setOpen(on ? null : h.id)} aria-expanded={on} aria-controls="campaign-editor"
                className={cx('block w-full overflow-hidden rounded-lg border bg-paper text-left transition-[border-color,box-shadow] duration-200',
                  on ? 'border-ink shadow-[0_0_0_1px_var(--color-ink)]' : 'border-line hover:border-ink', !h.active && 'opacity-60')}>
                <span className="block aspect-[4/5] bg-bone">
                  <Thumb look={h.looks[0]} />
                </span>
                <span className="block p-2.5 text-[12px]">
                  <span className="flex items-center justify-between gap-2 text-smoke">
                    <span>{number ? `${number}. ` : ''}{h.collection || h.id}</span>
                    {!h.active && <span className="rounded-full bg-cream px-1.5 text-[10px] font-semibold uppercase tracking-[0.1em]">Hidden</span>}
                  </span>
                  <span className="mt-0.5 block font-medium leading-snug">{h.headline}</span>
                  <span className="mt-0.5 block text-smoke">Worn: {h.looks[0].name || '—'}</span>
                  <span className="mt-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em]">{on ? 'Close' : 'Edit'}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {editing && (
        <HeroCampaignEditor key={editing.id} c={editing} catalog={catalog} number={editing.active ? String(shown.indexOf(editing) + 1).padStart(2, '0') : null}
          onChange={(next) => setHero(editing.id, next)} onClose={() => setOpen(null)} />
      )}

      <LayersEditor b={value.layers} catalog={catalog} open={open === 'layers'} setOpen={(o) => setOpen(o ? 'layers' : null)}
        onChange={(layers) => onChange({ ...value, layers })} />
    </div>
  );
}

function Thumb({ look }: { look: Look }) {
  // its own box: ResponsiveImage renders <picture class="contents">, whose <source>s must not become grid cells
  return (
    <span className="relative block h-full min-h-0 overflow-hidden">
      {look.image.src
        ? <ResponsiveImage src={look.image.src} alt="" sizes="100px" style={{ objectPosition: look.image.position }} className="h-full w-full object-cover" />
        : <span className="grid h-full place-items-center text-[11px] text-smoke">No photo</span>}
    </span>
  );
}

const text = (label: string, value: string, onChange: (v: string) => void, max: number, hint?: string) => (
  <Field label={label} hint={hint}><input className={inputCls} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} /></Field>
);

function HeroCampaignEditor({ c, catalog, number, onChange, onClose }: {
  c: HeroCampaign; catalog: CatalogItem[] | null; number: string | null; onChange: (c: HeroCampaign) => void; onClose: () => void;
}) {
  const original = HERO_SLIDES.find((h) => h.id === c.id);
  const set = <K extends keyof HeroCampaign>(k: K, v: HeroCampaign[K]) => onChange({ ...c, [k]: v });
  const setLook = (i: 0 | 1, l: Look) => set('looks', (i === 0 ? [l, c.looks[1]] : [c.looks[0], l]) as HeroCampaign['looks']);
  return (
    <section id="campaign-editor" aria-label={`Edit campaign ${c.collection || c.id}`} className="mt-5 rounded-lg border border-line bg-paper p-4 sm:p-5">
      <EditorHead title={`${number ? `${number} · ` : ''}${c.collection || c.id}`} onClose={onClose}
        onRestore={original && !sameValue(original, c) ? () => onChange(original) : undefined} />
      <label className="mt-3 flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={c.active} onChange={(e) => set('active', e.target.checked)} /> Show this campaign on the homepage
      </label>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {text('Campaign label', c.collection, (v) => set('collection', v), LIMITS.collection, 'Shown large on the banner, for example “Men”. Short words read best; the size adjusts to the longest word.')}
        {text('Headline', c.headline, (v) => set('headline', v), LIMITS.headline, `The small line above the label, in spaced capitals. Up to ${LIMITS.headline} characters.`)}
        <div className="md:col-span-2">
          <Field label="Supporting text" hint={`One or two short sentences. Up to ${LIMITS.text} characters.`}>
            <textarea className="field-area text-[14px]" rows={2} maxLength={LIMITS.text} value={c.text} onChange={(e) => set('text', e.target.value)} />
          </Field>
        </div>
        {text('Main button text', c.cta.label, (v) => set('cta', { ...c.cta, label: v }), LIMITS.button)}
        {text('Main button link', c.cta.href, (v) => set('cta', { ...c.cta, href: v.trim() }), LIMITS.link, 'A page on this site, e.g. /shop/men, or an https:// address.')}
        {text('Second button text', c.secondary.label, (v) => set('secondary', { ...c.secondary, label: v }), LIMITS.button)}
        {text('Second button link', c.secondary.href, (v) => set('secondary', { ...c.secondary, href: v.trim() }), LIMITS.link)}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <LookEditor title="Photo 1" note="The banner photo, shown on every screen: use the strongest photo. Its product is the “Shop the look” card." look={c.looks[0]} catalog={catalog} onChange={(l) => setLook(0, l)} />
        <LookEditor title="Photo 2" note="A spare photo, kept with the campaign but not shown on the banner. “Swap photos” puts it on the banner instead of photo 1." look={c.looks[1]} catalog={catalog} onChange={(l) => setLook(1, l)} />
      </div>
      <button type="button" className="btn-outline btn-sm mt-4" onClick={() => set('looks', [c.looks[1], c.looks[0]])}>Swap photos</button>
    </section>
  );
}

function LayersEditor({ b, catalog, open, setOpen, onChange }: {
  b: LayersBanner; catalog: CatalogItem[] | null; open: boolean; setOpen: (o: boolean) => void; onChange: (b: LayersBanner) => void;
}) {
  const set = <K extends keyof LayersBanner>(k: K, v: LayersBanner[K]) => onChange({ ...b, [k]: v });
  const setLook = (i: number, l: ShopLook) => set('looks', b.looks.map((x, j) => (j === i ? l : x)));
  return (
    <div className="mt-8 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium">Campaign banner: {b.kicker || b.headline} {b.active ? '' : '(hidden)'}</p>
          <p className="mt-1 text-[13px] text-smoke">Three photos edge to edge further down the homepage, each linked to the product worn.</p>
        </div>
        <button type="button" className={btnGhost} aria-expanded={open} aria-controls="layers-editor" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit banner'}</button>
      </div>
      {open && (
        <section id="layers-editor" aria-label="Edit the campaign banner" className="mt-4 rounded-lg border border-line bg-paper p-4 sm:p-5">
          <EditorHead title="Campaign banner" onClose={() => setOpen(false)}
            onRestore={!sameValue(b, LAYERS_CAMPAIGN) ? () => onChange(LAYERS_CAMPAIGN) : undefined} />
          <label className="mt-3 flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={b.active} onChange={(e) => set('active', e.target.checked)} /> Show this banner on the homepage
          </label>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {text('Banner label', b.kicker, (v) => set('kicker', v), LIMITS.kicker)}
            {text('Banner headline', b.headline, (v) => set('headline', v), LIMITS.headline)}
            <div className="md:col-span-2">
              <Field label="Banner text"><textarea className="field-area text-[14px]" rows={2} maxLength={LIMITS.text} value={b.text} onChange={(e) => set('text', e.target.value)} /></Field>
            </div>
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            {b.looks.map((l, i) => (
              <LookEditor key={i} title={`Banner photo ${i + 1}`} look={l} catalog={catalog} onChange={(x) => setLook(i, { ...l, ...x })}>
                {text(`Banner photo ${i + 1} link text`, l.shop.label, (v) => setLook(i, { ...l, shop: { ...l.shop, label: v } }), LIMITS.button)}
                {text(`Banner photo ${i + 1} link`, l.shop.href, (v) => setLook(i, { ...l, shop: { ...l.shop, href: v.trim() } }), LIMITS.link, 'Used when the product is not published.')}
              </LookEditor>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function EditorHead({ title, onClose, onRestore }: { title: string; onClose: () => void; onRestore?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[15px] font-medium">Editing: {title}</p>
      <div className="flex gap-2">
        {onRestore && <button type="button" className={btnGhost} onClick={() => confirm('Bring back the original version of this campaign? Your changes to it are lost when you save.') && onRestore()}>Restore original</button>}
        <button type="button" className={btnGhost} onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

/** One photo: the product worn, the photo (one of that product's photos, an upload or a URL), its focus and description. */
function LookEditor({ title, note, look, catalog, onChange, children }: {
  title: string; note?: string; look: Look; catalog: CatalogItem[] | null; onChange: (l: Look) => void; children?: ReactNode;
}) {
  const product = catalog?.find((p) => p.slug === look.slug);
  const setImage = (image: Partial<Look['image']>) => onChange({ ...look, image: { ...look.image, ...image } });
  const describe = (name: string) => `Model wearing the DATES ${name}`;
  const pick = (slug: string) => {
    const p = catalog?.find((x) => x.slug === slug);
    if (!p) return onChange({ ...look, slug: '', name: '' });
    const next = { ...look, slug: p.slug, name: p.name };
    // a new product with no photo chosen yet: start with its first on-model photo
    if (!look.image.src) {
      const im = p.images.find((x) => /-model(-\d)?\./.test(x.url)) ?? p.images[0];
      if (im) next.image = { ...look.image, src: im.url, alt: im.alt || describe(p.name) };
    }
    onChange(next);
  };
  const focusKnown = FOCUS.some(([v]) => v === look.image.position);
  return (
    <fieldset className="min-w-0 space-y-4 border-t border-line pt-4">
      <legend className="pr-2 text-[13px] font-semibold">{title}</legend>
      {note && <p className="-mt-2 text-[12px] text-smoke">{note}</p>}
      <Field label={`${title}: product worn`} hint={product && !product.published ? 'This product is not published: the homepage shows its name without a price.' : 'Its live name and price are shown with the campaign.'}>
        <select className={inputCls} value={look.slug} onChange={(e) => pick(e.target.value)} disabled={!catalog}>
          <option value="">{catalog ? '— No product named —' : 'Loading the catalogue…'}</option>
          {look.slug && catalog && !product && <option value={look.slug}>{look.name || look.slug} · not in the catalogue</option>}
          {catalog?.map((p) => <option key={p.slug} value={p.slug}>{p.name} · {GENDER[p.gender] ?? p.gender}{p.published ? '' : ' · not published'}</option>)}
        </select>
      </Field>
      {product && product.images.length > 0 && (
        <div>
          <span className="label">Photos of this product</span>
          <ul className="flex flex-wrap gap-2">
            {product.images.map((im, i) => {
              const on = im.url === look.image.src;
              return (
                <li key={im.url}>
                  <button type="button" aria-pressed={on} aria-label={`Use photo ${i + 1} of ${product.name}`}
                    onClick={() => setImage({ src: im.url, alt: im.alt || describe(product.name) })}
                    className={cx('block h-20 w-16 overflow-hidden border bg-bone', on ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-ink')}>
                    <ResponsiveImage src={im.url} alt="" sizes="64px" className="h-full w-full object-cover" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {product && look.image.src && !product.images.some((im) => im.url === look.image.src) && (
        <p role="note" className="border-l-2 border-bronze bg-cream px-3 py-2 text-[12px]">
          This photo is not one of the {product.name}'s own photos. Check that the product named above is the one being worn, so the price shown with it is right.
        </p>
      )}
      <ImageUploadField label={title} aspect="4/5" keepPrevious value={look.image.src} onChange={(src) => setImage({ src })}
        hint="Pick one of the product's photos above, upload a portrait photo (4:5, at least 1200 × 1500 px; JPG, PNG, WebP or AVIF under 10 MB), or paste a URL." />
      <Field label={`${title}: focus`} hint="Which part of the photo stays in view when it is cropped to fit the screen.">
        <select className={inputCls} value={look.image.position} onChange={(e) => setImage({ position: e.target.value })}>
          {!focusKnown && <option value={look.image.position}>As set ({look.image.position})</option>}
          {FOCUS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </Field>
      {text(`${title}: description for screen readers`, look.image.alt, (v) => setImage({ alt: v }), LIMITS.alt, 'Say who is wearing what, e.g. “Woman in the burgundy DATES Belted Wool Coat”.')}
      {children}
    </fieldset>
  );
}
