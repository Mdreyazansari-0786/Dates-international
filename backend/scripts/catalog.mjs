// DEMO CATALOGUE — development data only.
// Photos are real DATES product photography supplied by the store owner (see frontend/assets-src/sources.json and
// docs/IMAGE_LICENSES.md). Names, prices, sizes and stock below are PLACEHOLDERS until the owner confirms them,
// so every document seeded from this file is flagged `isDemo: true` and can be removed with
// `npm run seed -- --purge-demo`. Prices are in paise (INR × 100).

export const COLOURS = {
  black: { name: 'Black', hex: '#141414' },
  ivory: { name: 'Ivory', hex: '#ece4d2' },
  maroon: { name: 'Maroon', hex: '#5e1f26' },
  burgundy: { name: 'Burgundy', hex: '#6b1f2a' },
  forest: { name: 'Forest Green', hex: '#1f4a36' },
  navy: { name: 'Navy', hex: '#1c2638' },
  denim: { name: 'Denim Blue', hex: '#4f6d8f' },
  blush: { name: 'Blush', hex: '#e8c9c1' },
  grey: { name: 'Heather Grey', hex: '#a9aaa8' },
  mustard: { name: 'Mustard', hex: '#c9952c' },
};

export const GENDERS = [
  { id: 'men', name: 'Men', order: 1, description: 'Outerwear, hoodies and knitwear with the DATES crest, cut for everyday city wear.' },
  { id: 'women', name: 'Women', order: 2, description: 'Tailored coats, varsity jackets and soft knits from the DATES studio in Ludhiana.' },
  { id: 'kids', name: 'Kids', order: 3, description: 'Warm, play-ready jackets, hoodies and sweatshirts for kids.' },
];

// [slug, display name, active]. Inactive categories are the product types in the master plan that have no
// photographed products yet; they stay hidden until the owner adds products and switches them on in Admin.
export const SUBCATEGORIES = {
  men: [
    ['jackets', 'Jackets', true], ['windcheaters', 'Windcheaters', true], ['hoodies', 'Hoodies', true],
    ['sweatshirts', 'Sweatshirts', true], ['knitwear', 'Knitwear', true],
    ['shirts', 'Shirts', false], ['t-shirts', 'T-shirts', false], ['caps', 'Caps', false],
    ['jeans', 'Jeans', false], ['pants', 'Pants', false],
  ],
  women: [
    ['coats', 'Coats', true], ['jackets', 'Jackets', true], ['hoodies', 'Hoodies', true], ['knitwear', 'Knitwear', true],
    ['windcheaters', 'Windcheaters', false], ['shirts', 'Shirts', false], ['t-shirts', 'T-shirts', false],
    ['cord-sets', 'Cord Sets', false], ['jeans', 'Jeans', false], ['pants', 'Pants', false], ['capri', 'Capri', false],
    ['caps', 'Caps', false],
  ],
  kids: [
    ['jackets', 'Jackets', true], ['hoodies', 'Hoodies', true], ['sweatshirts', 'Sweatshirts', true],
    ['t-shirts', 'T-shirts', false], ['cord-sets', 'Cord Sets', false], ['jeans', 'Jeans', false], ['pants', 'Pants', false],
  ],
};

const SIZES = {
  apparel: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  kids: ['2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y'],
};

const CARE = {
  cotton: ['Machine wash cold, inside out', 'Do not bleach', 'Tumble dry low', 'Warm iron on reverse; avoid the crest'],
  wool: ['Dry clean recommended', 'Steam to refresh', 'Do not tumble dry', 'Store on a shaped hanger'],
  knit: ['Hand wash cold', 'Dry flat in shape', 'Do not tumble dry', 'Cool iron on reverse'],
  outer: ['Spot clean or gentle machine wash cold', 'Close all zips before washing', 'Do not bleach', 'Line dry'],
  leather: ['Specialist leather clean only', 'Keep away from direct heat', 'Condition twice a year', 'Store on a padded hanger'],
  denim: ['Wash inside out at 30°C with similar colours', 'Do not bleach', 'Line dry in shade', 'Iron on reverse'],
};

// [gender, sub, name, price(₹), salePrice(₹)|null, colour, photos[], material, care, flags, fit, description]
// photos: ids from frontend/assets-src/sources.json, first = main image.
const P = [
  // MEN
  ['men', 'jackets', 'Heritage Varsity Jacket', 4999, null, 'black', ['men-varsity-black-flat'], 'Wool-blend body, faux-leather sleeves, rib trims', 'wool', 'featured,new', 'Regular', 'A classic varsity in black and ivory with the embroidered gold DATES palm crest, striped rib trims and press-stud front.'],
  ['men', 'jackets', 'Crest Varsity Jacket', 4999, 4299, 'maroon', ['men-varsity-maroon-flat'], 'Wool-blend body, faux-leather sleeves, rib trims', 'wool', 'best', 'Regular', 'Our maroon varsity with ivory sleeves, a gold crest at the chest and contrast-striped collar, cuffs and hem.'],
  ['men', 'jackets', 'Leather Bomber Jacket', 9999, 8499, 'black', ['men-leather-bomber-model', 'men-leather-bomber-flat'], 'Lambskin leather, quilted viscose lining', 'leather', 'featured,best', 'Regular', 'A soft black leather bomber with a gold-tone zip, rib collar and cuffs, and a tonal DATES crest at the chest.'],
  ['men', 'jackets', 'Navy Fur-Hood Parka', 6999, null, 'navy', ['men-parka-model', 'men-parka-flat'], 'Water-repellent shell, padded lining, faux-fur trim', 'outer', 'new', 'Relaxed', 'A longline winter parka with a detachable faux-fur hood, storm placket and deep hand-warmer pockets.'],
  ['men', 'jackets', 'Denim Sherpa Jacket', 4299, null, 'denim', ['men-denim-sherpa-model'], '100% cotton denim, sherpa collar and lining', 'denim', 'best', 'Regular', 'A mid-wash denim trucker lined in warm sherpa, finished with a small DATES crest at the chest.'],
  ['men', 'windcheaters', 'Hooded Windcheater', 4499, 3799, 'forest', ['men-windcheater-model-1', 'men-windcheater-flat', 'men-windcheater-model-2'], 'Wind- and water-resistant nylon, mesh lining', 'outer', 'featured,new,best', 'Regular', 'A two-tone forest green and black windcheater with a peaked hood, zip chest pocket and DATES crest. Light enough for every season.'],
  ['men', 'hoodies', 'Palm Crest Hoodie', 2999, null, 'forest', ['men-logo-hoodie-model', 'men-logo-hoodie-flat'], '100% cotton fleece, 380 GSM', 'cotton', 'best,featured', 'Relaxed', 'A heavyweight forest green hoodie with the large gold DATES palm crest, double-layer hood and kangaroo pocket.'],
  ['men', 'hoodies', 'Colour-Block Hoodie', 3199, null, 'grey', ['men-colourblock-hoodie-flat'], '80% cotton, 20% polyester fleece', 'cotton', 'new', 'Relaxed', 'Heather grey body, forest green sleeves and hood, and the DATES crest in green and gold.'],
  ['men', 'hoodies', 'Blush Crest Hoodie', 2999, 2499, 'blush', ['men-blush-hoodie-flat'], '100% cotton fleece, 380 GSM', 'cotton', 'new', 'Relaxed', 'Our crest hoodie in soft blush with a gold-embroidered DATES palm emblem.'],
  ['men', 'sweatshirts', 'Crest Crewneck Sweatshirt', 2499, null, 'grey', ['men-logo-sweatshirt-flat'], '100% cotton brushed fleece', 'cotton', 'best', 'Regular', 'A heather grey crewneck with forest green rib trims and the round DATES crest.'],
  ['men', 'knitwear', 'Cable-Knit Sweater', 3499, null, 'forest', ['men-cable-sweater-flat'], '70% cotton, 30% wool', 'knit', 'new', 'Regular', 'A chunky forest green cable knit with a small gold DATES crest at the chest.'],
  // WOMEN
  ['women', 'coats', 'Belted Wool Coat', 7999, null, 'burgundy', ['women-belted-coat-model', 'women-belted-coat-flat'], '70% wool, 30% polyamide, satin lining', 'wool', 'featured,new', 'Tailored', 'A burgundy wool coat with notch lapels, gold buttons and a self-tie belt that defines the waist.'],
  ['women', 'coats', 'Double-Breasted Long Coat', 8499, 7499, 'burgundy', ['women-db-coat-model', 'women-db-coat-flat'], '70% wool, 30% polyamide, satin lining', 'wool', 'best,featured', 'Tailored', 'A long double-breasted coat in burgundy wool with gold buttons, a belt and the DATES crest.'],
  ['women', 'jackets', 'Varsity Bomber', 4999, null, 'black', ['women-varsity-model'], 'Wool-blend body, faux-leather sleeves, rib trims', 'wool', 'new,best', 'Relaxed', 'Black and ivory varsity with the gold DATES palm crest, worn easy over tees and knits.'],
  ['women', 'jackets', 'Quilted Puffer Jacket', 5999, 4999, 'forest', ['women-puffer-model'], 'Recycled nylon shell, recycled insulation', 'outer', 'featured', 'Regular', 'A warm forest green puffer with a hood, high collar and a tonal DATES crest.'],
  ['women', 'hoodies', 'Zip-Through Hoodie', 3199, null, 'forest', ['women-zip-hoodie-model'], '100% cotton fleece', 'cotton', 'best', 'Regular', 'A forest green zip hoodie with gold-tone hardware and a small DATES crest.'],
  ['women', 'hoodies', 'Blush Crest Hoodie', 2999, null, 'blush', ['women-blush-hoodie-model'], '100% cotton fleece, 380 GSM', 'cotton', 'new', 'Relaxed', 'Soft blush fleece with the large gold DATES palm crest. Made for slow mornings.'],
  ['women', 'knitwear', 'Rib-Knit Sweater', 3499, 2999, 'forest', ['women-knit-sweater-model'], '70% cotton, 30% wool', 'knit', 'new', 'Regular', 'A textured forest green knit with a small gold crest, ribbed cuffs and hem.'],
  // KIDS
  ['kids', 'jackets', 'Kids Denim Sherpa Jacket', 2799, null, 'denim', ['kids-denim-sherpa-model'], '100% cotton denim, sherpa collar and lining', 'denim', 'best', 'Regular', 'A cosy sherpa-lined denim jacket with the DATES crest, sized for kids.'],
  ['kids', 'jackets', 'Kids Varsity Jacket', 2999, null, 'maroon', ['kids-varsity-model'], 'Cotton-blend body, rib trims', 'cotton', 'new,featured', 'Regular', 'Maroon and ivory varsity with the gold DATES crest and striped trims. Mini version of our best seller.'],
  ['kids', 'jackets', 'Kids Colour-Block Puffer', 3499, 2999, 'mustard', ['kids-puffer-model', 'kids-puffer-flat', 'kids-puffer-model-2'], 'Recycled nylon shell, recycled insulation', 'outer', 'featured,best', 'Regular', 'A warm mustard and forest green puffer with a hood, zip pockets and the DATES crest.'],
  ['kids', 'hoodies', 'Kids Zip Hoodie', 1999, null, 'navy', ['kids-zip-hoodie-model'], '100% cotton fleece', 'cotton', 'best', 'Regular', 'A navy zip hoodie with a contrast-lined hood and a gold DATES crest.'],
  ['kids', 'sweatshirts', 'Kids Crest Sweatshirt', 1699, null, 'grey', ['kids-logo-sweatshirt-model'], '100% cotton brushed fleece', 'cotton', 'new', 'Regular', 'A heather grey sweatshirt with green trims and the big gold DATES palm crest.'],
];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const FOLDER = { men: 'men', women: 'women', kids: 'kids' };

// deterministic pseudo-random so seeds are reproducible
function rng(seed) {
  let s = 0;
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export const PRODUCTS = P.map((row, i) => {
  const [gender, sub, name, price, sale, colourKey, photos, material, careKey, flags, fit, description] = row;
  if (!SUBCATEGORIES[gender].some(([s, , active]) => s === sub && active)) throw new Error(`${name}: unknown or inactive category ${gender}-${sub}`);
  const slug = slugify(`${name}-${gender}`);
  const sku = `DT-${gender.slice(0, 1).toUpperCase()}${String(i + 1).padStart(3, '0')}`;
  const sizes = gender === 'kids' ? SIZES.kids : SIZES.apparel;
  const colour = COLOURS[colourKey];
  const rand = rng(slug);
  const flagSet = new Set((flags || '').split(',').filter(Boolean));
  const variants = sizes.map((size) => {
    // a few deliberately low / out-of-stock variants to exercise stock states
    let stock = Math.floor(rand() * 24) + 4;
    if (rand() < 0.08) stock = 0;
    else if (rand() < 0.1) stock = 2;
    const code = size.replace(/[^A-Za-z0-9]/g, '');
    return { id: `${sku}-${colourKey.toUpperCase()}-${code}`, sku: `${sku}-${colourKey.slice(0, 3).toUpperCase()}-${code}`, size, colour: colour.name, colourKey, stock };
  });
  return {
    id: slug,
    slug,
    sku,
    name,
    gender,
    categoryId: `${gender}-${sub}`,
    subcategory: sub,
    price: price * 100,
    salePrice: sale ? sale * 100 : null,
    colours: [{ key: colourKey, ...colour }],
    sizes,
    material,
    care: CARE[careKey],
    specifications: [
      { label: 'Material', value: material },
      { label: 'Fit', value: fit },
      { label: 'Origin', value: 'Designed in Ludhiana, made in India' },
      { label: 'Style code', value: sku },
    ],
    tags: [gender, sub, colourKey, colour.name.toLowerCase(), ...(['coats', 'knitwear', 'windcheaters'].includes(sub) ? ['seasonal'] : [])],
    featured: flagSet.has('featured'),
    newArrival: flagSet.has('new'),
    bestSeller: flagSet.has('best'),
    description,
    images: photos.map((id) => ({ url: `/images/${FOLDER[gender]}/${id}.jpg`, id, colour: colour.name })),
    variants,
    order: i,
  };
});

export const COUPONS = [
  { code: 'WELCOME10', type: 'percent', value: 10, minCartValue: 99900, maxDiscount: 50000, firstOrderOnly: true, perCustomerLimit: 1, usageLimit: null, description: '10% off your first order (up to ₹500)' },
  { code: 'DATES500', type: 'fixed', value: 50000, minCartValue: 499900, maxDiscount: null, firstOrderOnly: false, perCustomerLimit: 2, usageLimit: 500, description: '₹500 off orders above ₹4,999' },
  { code: 'OUTER15', type: 'percent', value: 15, minCartValue: 0, maxDiscount: 150000, firstOrderOnly: false, perCustomerLimit: 3, usageLimit: null, categoryIds: ['men-jackets', 'men-windcheaters', 'women-coats', 'women-jackets', 'kids-jackets'], description: '15% off jackets, coats and windcheaters' },
];
