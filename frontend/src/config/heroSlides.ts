// The homepage campaign hero (hero/Hero.tsx): five DATES campaigns, each a two-photo spread.
//
// Every photo is DATES's own product photography (frontend/public/images/, listed in docs/IMAGE_LICENSES.md) and shows
// a real catalogue garment with the DATES crest: no stock photos, no generated or invented clothing. Each look names
// the garment exactly as the catalogue does (backend/scripts/catalog.mjs) and gives its product slug: the hero reads
// that product from the live catalogue and shows its current name and price with a link to it. If the product has been
// removed or unpublished, the hero shows the name only, linked to a catalogue search, and never a made-up price.
//
// To change a campaign, edit it here: the copy, the links (a page on this site, starting with /) and the photos
// (any /images/<folder>/<name>.jpg produced by `npm run images:optimise`, or a full https:// URL).
// On phones only the first look of each spread is shown, so put the strongest photo first.

export interface HeroLook {
  /** Product slug in the catalogue (the hero reads its live name and price). */
  slug: string;
  /** The catalogue name of the garment in the photo (used if the product cannot be read). */
  name: string;
  image: { src: string; alt: string; position: string };
}

export interface HeroSlide {
  id: string;
  /** Campaign number and label, shown above the headline ("01 — DATES Signature"). */
  number: string;
  collection: string;
  headline: string;
  text: string;
  /** The campaign's own call to action (primary button). */
  cta: { label: string; href: string };
  /** The second button: "Shop Now" or "Explore Collection". */
  secondary: { label: string; href: string };
  looks: [HeroLook, HeroLook];
}

/** Brand line shared by every campaign. */
export const HERO_TAGLINE = 'DATES — Feel Free';

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'signature',
    number: '01',
    collection: 'DATES Signature',
    headline: 'Wear your freedom.',
    text: 'Discover a new expression of everyday style with DATES.',
    cta: { label: 'Explore Collection', href: '/collections/featured' },
    secondary: { label: 'Shop Now', href: '/collections/bestsellers' },
    looks: [
      { slug: 'blush-crest-hoodie-women', name: 'Blush Crest Hoodie',
        image: { src: '/images/women/women-blush-hoodie-model.jpg', alt: 'Woman in the DATES Blush Crest Hoodie with the large gold palm crest', position: '50% 30%' } },
      { slug: 'palm-crest-hoodie-men', name: 'Palm Crest Hoodie',
        image: { src: '/images/men/men-logo-hoodie-model.jpg', alt: 'Man in the forest green DATES Palm Crest Hoodie with the large gold crest', position: '50% 30%' } },
    ],
  },
  {
    id: 'men',
    number: '02',
    collection: 'Men',
    headline: 'Define your own style.',
    text: 'Contemporary everyday essentials designed for confidence and individuality.',
    cta: { label: 'Shop Men', href: '/shop/men' },
    secondary: { label: 'Explore Collection', href: '/shop/men/jackets' },
    looks: [
      { slug: 'leather-bomber-jacket-men', name: 'Leather Bomber Jacket',
        image: { src: '/images/men/men-leather-bomber-model.jpg', alt: 'Man in the black DATES Leather Bomber Jacket with the gold crest', position: '50% 26%' } },
      { slug: 'hooded-windcheater-men', name: 'Hooded Windcheater',
        image: { src: '/images/men/men-windcheater-model-2.jpg', alt: 'Man in the forest green and black DATES Hooded Windcheater by the river', position: '50% 28%' } },
    ],
  },
  {
    id: 'women',
    number: '03',
    collection: 'Women',
    headline: 'Style without limits.',
    text: 'Express yourself with effortless fashion and modern silhouettes.',
    cta: { label: 'Shop Women', href: '/shop/women' },
    secondary: { label: 'Explore Collection', href: '/shop/women/coats' },
    looks: [
      { slug: 'double-breasted-long-coat-women', name: 'Double-Breasted Long Coat',
        image: { src: '/images/women/women-db-coat-model.jpg', alt: 'Woman in the burgundy DATES Double-Breasted Long Coat', position: '50% 26%' } },
      { slug: 'varsity-bomber-women', name: 'Varsity Bomber',
        image: { src: '/images/women/women-varsity-model.jpg', alt: 'Woman in the black and ivory DATES Varsity Bomber with the gold palm crest', position: '50% 26%' } },
    ],
  },
  {
    id: 'kids',
    number: '04',
    collection: 'Kids',
    headline: 'Small styles. Big personality.',
    text: 'Comfort, confidence and playful everyday fashion.',
    cta: { label: 'Shop Kids', href: '/shop/kids' },
    secondary: { label: 'Explore Collection', href: '/shop/kids/jackets' },
    looks: [
      { slug: 'kids-varsity-jacket-kids', name: 'Kids Varsity Jacket',
        image: { src: '/images/kids/kids-varsity-model.jpg', alt: 'Girl in the maroon and ivory DATES Kids Varsity Jacket', position: '50% 24%' } },
      { slug: 'kids-colour-block-puffer-kids', name: 'Kids Colour-Block Puffer',
        image: { src: '/images/kids/kids-puffer-model-2.jpg', alt: 'Boy in the mustard and green DATES Kids Colour-Block Puffer', position: '50% 24%' } },
    ],
  },
  {
    id: 'new',
    number: '05',
    collection: 'New Arrivals',
    headline: 'Your next look starts here.',
    text: 'Explore the latest DATES collection.',
    cta: { label: 'Shop New Arrivals', href: '/collections/new' },
    secondary: { label: 'Explore Collection', href: '/collections/featured' },
    looks: [
      { slug: 'belted-wool-coat-women', name: 'Belted Wool Coat',
        image: { src: '/images/women/women-belted-coat-model.jpg', alt: 'Woman in the burgundy DATES Belted Wool Coat and green crest cap', position: '50% 26%' } },
      { slug: 'navy-fur-hood-parka-men', name: 'Navy Fur-Hood Parka',
        image: { src: '/images/men/men-parka-model.jpg', alt: 'Man in the navy DATES Fur-Hood Parka in the snow', position: '50% 26%' } },
    ],
  },
];

/** Time each campaign stays on screen while the hero plays (ms): 6 s. */
export const HERO_SLIDE_MS = 6000;
