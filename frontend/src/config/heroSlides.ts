// The homepage campaign carousel (hero/Hero.tsx): five slides, each a DATES on-model product photo.
//
// Every photo is DATES's own product photography (frontend/public/images/, listed in docs/IMAGE_LICENSES.md) and shows
// a real catalogue garment with the DATES crest: no stock photos, no generated or invented clothing. `worn` names the
// garment in the photo exactly as the catalogue does (backend/scripts/catalog.mjs); its link searches the live
// catalogue by that name, so it never points at a product page that may not exist in this store.
//
// To change a slide, edit it here: the copy, the links (a page on this site, starting with /) and the photo
// (any /images/<folder>/<name>.jpg produced by `npm run images:optimise`, or a full https:// URL).

export interface HeroSlide {
  id: string;
  /** Small label above the headline. */
  collection: string;
  headline: string;
  text: string;
  shop: { label: string; href: string };
  explore: { label: string; href: string };
  image: { src: string; alt: string; position: string };
  /** The catalogue name of the garment in the photo. */
  worn: string;
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'signature',
    collection: 'DATES Signature Collection',
    headline: 'Express Your Everyday.',
    text: 'Discover effortless fashion designed for your everyday confidence.',
    shop: { label: 'Shop Now', href: '/collections/featured' },
    explore: { label: 'Explore Collection', href: '/collections/bestsellers' },
    image: { src: '/images/women/women-blush-hoodie-model.jpg', alt: 'Woman in the DATES Blush Crest Hoodie with the large gold palm crest', position: '50% 30%' },
    worn: 'Blush Crest Hoodie',
  },
  {
    id: 'men',
    collection: "Men's Collection",
    headline: 'Confidence in Every Detail.',
    text: 'Contemporary styles designed to make every moment your own.',
    shop: { label: 'Shop Now', href: '/shop/men' },
    explore: { label: 'Explore Collection', href: '/collections/new?gender=men' },
    image: { src: '/images/men/men-leather-bomber-model.jpg', alt: 'Man in the black DATES Leather Bomber Jacket with the gold crest', position: '50% 24%' },
    worn: 'Leather Bomber Jacket',
  },
  {
    id: 'women',
    collection: "Women's Collection",
    headline: 'Style Without Limits.',
    text: 'Discover modern silhouettes and effortless everyday elegance.',
    shop: { label: 'Shop Now', href: '/shop/women' },
    explore: { label: 'Explore Collection', href: '/collections/new?gender=women' },
    image: { src: '/images/women/women-db-coat-model.jpg', alt: 'Woman in the burgundy DATES Double-Breasted Long Coat', position: '50% 24%' },
    worn: 'Double-Breasted Long Coat',
  },
  {
    id: 'kids',
    collection: "Kids' Collection",
    headline: 'Little Styles. Big Personalities.',
    text: 'Comfortable, playful fashion for every little adventure.',
    shop: { label: 'Shop Now', href: '/shop/kids' },
    explore: { label: 'Explore Collection', href: '/collections/new?gender=kids' },
    image: { src: '/images/kids/kids-varsity-model.jpg', alt: 'Girl in the maroon and ivory DATES Kids Varsity Jacket', position: '50% 22%' },
    worn: 'Kids Varsity Jacket',
  },
  {
    id: 'new',
    collection: 'New Arrivals',
    headline: 'Your Style. Your Freedom.',
    text: 'Explore the latest DATES collection and discover something new.',
    shop: { label: 'Shop Now', href: '/collections/new' },
    explore: { label: 'Explore Collection', href: '/collections/featured' },
    image: { src: '/images/women/women-varsity-model.jpg', alt: 'Woman in the black and ivory DATES Varsity Bomber with the gold palm crest', position: '50% 24%' },
    worn: 'Varsity Bomber',
  },
];

/** Time each slide stays on screen while the carousel plays (ms). */
export const HERO_SLIDE_MS = 6000;
