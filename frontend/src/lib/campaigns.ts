import { useEffect, useMemo, useState } from 'react';
import type { CampaignLook, HeroCampaign, HomeCampaigns, LayersBanner } from '@shared';
import { HERO_SLIDES } from '@/config/heroSlides';
import { LAYERS_CAMPAIGN } from '@/config/homeCampaigns';
import { useSite } from '@/context/Settings';

/**
 * Homepage campaigns: the versions built into the site (config/heroSlides.ts, config/homeCampaigns.ts), replaced by
 * whatever Admin → Settings saved in settings/site.campaigns.
 *
 * Saved values are merged over the built-in ones field by field, so a partly saved document still renders. Links
 * that are not a page on this site (/…) or an https:// address, and photos that are not a site path or a web URL,
 * fall back to the built-in value: the Firestore rules refuse bad links too, this is the second line.
 */

export const BUILT_IN_CAMPAIGNS: HomeCampaigns = { hero: HERO_SLIDES, layers: LAYERS_CAMPAIGN };

/** A campaign as the hero shows it: only shown campaigns, numbered by their place in the carousel. */
export type HeroSlide = HeroCampaign & { number: string };

export const isSafeLink = (v: unknown): v is string => typeof v === 'string' && (/^\/(?!\/)/.test(v) || /^https:\/\/[^/\s]+/.test(v));
export const isPhotoSrc = (v: unknown): v is string => typeof v === 'string' && (/^\/(?!\/)\S+$/.test(v) || /^https?:\/\/[^/\s]+\/\S*$/.test(v));

const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const filled = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v : fallback);
type Maybe<T> = { [K in keyof T]?: T[K] extends object ? Maybe<T[K]> : T[K] } | null | undefined;

function mergeLook(base: CampaignLook, saved: Maybe<CampaignLook>): CampaignLook {
  return {
    slug: str(saved?.slug, base.slug),
    name: str(saved?.name, base.name),
    image: {
      src: str(saved?.image?.src, base.image.src),
      alt: str(saved?.image?.alt, base.image.alt),
      position: str(saved?.image?.position, base.image.position),
    },
  };
}

/** Saved campaigns merged over the built-in ones: every campaign (shown or hidden), raw values, for the admin editor. */
export function mergeCampaigns(saved: Maybe<HomeCampaigns> | undefined): HomeCampaigns {
  const savedHero = Array.isArray(saved?.hero) ? (saved.hero as Maybe<HeroCampaign>[]) : [];
  const hero = HERO_SLIDES.map((base) => {
    const s = savedHero.find((h) => h?.id === base.id);
    if (!s) return base;
    const looks = (s.looks ?? []) as Maybe<CampaignLook>[];
    return {
      id: base.id,
      active: typeof s.active === 'boolean' ? s.active : base.active,
      collection: str(s.collection, base.collection),
      headline: str(s.headline, base.headline),
      text: str(s.text, base.text),
      cta: { label: str(s.cta?.label, base.cta.label), href: str(s.cta?.href, base.cta.href) },
      secondary: { label: str(s.secondary?.label, base.secondary.label), href: str(s.secondary?.href, base.secondary.href) },
      looks: [mergeLook(base.looks[0], looks[0]), mergeLook(base.looks[1], looks[1])],
    } satisfies HeroCampaign;
  });
  const l = saved?.layers as Maybe<LayersBanner> | undefined;
  const savedLooks = (Array.isArray(l?.looks) ? l.looks : []) as Maybe<LayersBanner['looks'][number]>[];
  const layers: LayersBanner = {
    active: typeof l?.active === 'boolean' ? l.active : LAYERS_CAMPAIGN.active,
    kicker: str(l?.kicker, LAYERS_CAMPAIGN.kicker),
    headline: str(l?.headline, LAYERS_CAMPAIGN.headline),
    text: str(l?.text, LAYERS_CAMPAIGN.text),
    looks: LAYERS_CAMPAIGN.looks.map((base, i) => {
      const s = savedLooks[i];
      return { ...mergeLook(base, s), shop: { label: str(s?.shop?.label, base.shop.label), href: str(s?.shop?.href, base.shop.href) } };
    }),
  };
  return { hero, layers };
}

/** JSON with object keys sorted, so equal values compare equal whatever order their fields were written in
 *  (the built-in config, a merged copy and a Firestore document each order them differently). */
const stableJson = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  : x));
export const sameValue = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

/** True when the campaigns are exactly the built-in ones (then nothing needs saving). */
export const isBuiltIn = (c: HomeCampaigns) => sameValue(mergeCampaigns(c), BUILT_IN_CAMPAIGNS);

function safeLook(look: CampaignLook, base: CampaignLook): CampaignLook {
  return {
    slug: look.slug.trim(),
    name: look.name.trim(),
    image: {
      src: isPhotoSrc(look.image.src) ? look.image.src : base.image.src,
      alt: look.image.alt,
      position: /^[\d.]+% [\d.]+%$/.test(look.image.position) ? look.image.position : base.image.position,
    },
  };
}

/** The campaigns the hero shows: shown ones only (at least one), numbered 01, 02 … in order, links and photos checked. */
export function heroSlides(c: HomeCampaigns): HeroSlide[] {
  const shown = c.hero.filter((h) => h.active);
  const list = shown.length ? shown : c.hero.slice(0, 1);
  return list.map((h, i) => {
    const base = HERO_SLIDES.find((b) => b.id === h.id) ?? HERO_SLIDES[0];
    return {
      ...h,
      number: String(i + 1).padStart(2, '0'),
      collection: h.collection.trim(),
      headline: filled(h.headline, base.headline),
      cta: { label: filled(h.cta.label, base.cta.label), href: isSafeLink(h.cta.href) ? h.cta.href : base.cta.href },
      secondary: { label: filled(h.secondary.label, base.secondary.label), href: isSafeLink(h.secondary.href) ? h.secondary.href : base.secondary.href },
      looks: [safeLook(h.looks[0], base.looks[0]), safeLook(h.looks[1], base.looks[1])],
    };
  });
}

/** The Winter Layers banner as the homepage shows it, or null when it is hidden. */
export function layersBanner(c: HomeCampaigns): LayersBanner | null {
  const l = c.layers;
  if (!l.active) return null;
  return {
    ...l,
    headline: filled(l.headline, LAYERS_CAMPAIGN.headline),
    looks: l.looks.map((look, i) => {
      const base = LAYERS_CAMPAIGN.looks[i] ?? LAYERS_CAMPAIGN.looks[0];
      return { ...safeLook(look, base), shop: { label: filled(look.shop.label, base.shop.label), href: isSafeLink(look.shop.href) ? look.shop.href : base.shop.href } };
    }),
  };
}

// ---- loading without showing the wrong campaign first ----------------------------------------------------------
// The store settings arrive a moment after the page starts. Rendering the built-in campaigns until then would show
// old copy and photos and swap them in front of the visitor whenever the admin has changed them. So the hero waits
// for the settings, with three shortcuts: the campaigns seen on the last visit (kept in localStorage) are used at once,
// a first visit waits at most WAIT_MS, and if the settings cannot be read the built-in campaigns are used.

const CACHE_KEY = 'dates:campaigns';
const WAIT_MS = 2000;

function readCache(): { saved: HomeCampaigns | null } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? { saved: JSON.parse(raw) as HomeCampaigns | null } : null;
  } catch { return null; }
}

/** The homepage campaigns, and whether they can be shown yet. */
export function useHomeCampaigns(): { ready: boolean; campaigns: HomeCampaigns } {
  const { settings, loaded } = useSite();
  const [cached] = useState(readCache);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (loaded || cached) return;
    const t = window.setTimeout(() => setWaited(true), WAIT_MS);
    return () => window.clearTimeout(t);
  }, [loaded, cached]);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(settings.campaigns ?? null)); } catch { /* private mode: no cache */ }
  }, [loaded, settings.campaigns]);
  const source = loaded ? settings.campaigns : cached?.saved;
  const campaigns = useMemo(() => mergeCampaigns(source), [source]);
  return { ready: loaded || !!cached || waited, campaigns };
}
