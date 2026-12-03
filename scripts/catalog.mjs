// DEMO CATALOGUE — development data only.
// Every product generated from this file is flagged `isDemo: true` in Firestore so it can be
// removed with `node scripts/seed.mjs --purge-demo` before launch. Prices are in paise (INR × 100).

export const COLOURS = {
  black: { name: 'Black', hex: '#141414' },
  white: { name: 'White', hex: '#f4f3ef' },
  ivory: { name: 'Ivory', hex: '#ece4d2' },
  champagne: { name: 'Champagne', hex: '#d8c3a0' },
  sand: { name: 'Sand', hex: '#c9b28f' },
  camel: { name: 'Camel', hex: '#a9824f' },
  chocolate: { name: 'Chocolate', hex: '#4e3426' },
  olive: { name: 'Olive', hex: '#5f6342' },
  forest: { name: 'Forest', hex: '#1f4a36' },
  navy: { name: 'Navy', hex: '#1c2638' },
  indigo: { name: 'Indigo', hex: '#2f4a6e' },
  lightwash: { name: 'Light Wash', hex: '#9fb6cc' },
  midwash: { name: 'Mid Wash', hex: '#5d7d9e' },
  charcoal: { name: 'Charcoal', hex: '#3b3c3f' },
  stone: { name: 'Stone', hex: '#b9b4aa' },
  platinum: { name: 'Platinum', hex: '#d9d9d6' },
  burgundy: { name: 'Burgundy', hex: '#5e1f26' },
  blush: { name: 'Blush', hex: '#e2c1b9' },
  sage: { name: 'Sage', hex: '#a3ae96' },
  sky: { name: 'Sky', hex: '#b9cfe0' },
  butter: { name: 'Butter', hex: '#efdca0' },
  rust: { name: 'Rust', hex: '#9a4a2c' },
};

export const GENDERS = [
  { id: 'men', name: 'Men', order: 1, description: 'Precise tailoring, relaxed denim and elevated essentials for men.' },
  { id: 'women', name: 'Women', order: 2, description: 'Editorial silhouettes, fluid dresses and modern everyday pieces for women.' },
  { id: 'kids', name: 'Kids', order: 3, description: 'Soft, durable, easy-moving pieces designed for kids.' },
];

// subcategory id -> garment illustration type + display name
export const SUBCATEGORIES = {
  men: [
    ['t-shirts', 'T-shirts', 'tshirt'], ['shirts', 'Shirts', 'shirt'], ['jeans', 'Jeans', 'jeans'],
    ['jackets', 'Jackets', 'jacket'], ['hoodies', 'Hoodies', 'hoodie'], ['sweatshirts', 'Sweatshirts', 'sweatshirt'],
    ['trousers', 'Trousers', 'trousers'], ['caps', 'Caps', 'cap'],
  ],
  women: [
    ['tops', 'Tops', 'top'], ['t-shirts', 'T-shirts', 'tshirt'], ['shirts', 'Shirts', 'shirt'], ['jeans', 'Jeans', 'jeans'],
    ['dresses', 'Dresses', 'dress'], ['jackets', 'Jackets', 'jacket'], ['hoodies', 'Hoodies', 'hoodie'],
    ['sweatshirts', 'Sweatshirts', 'sweatshirt'], ['bottomwear', 'Bottomwear', 'skirt'],
  ],
  kids: [
    ['t-shirts', 'T-shirts', 'tshirt'], ['shirts', 'Shirts', 'shirt'], ['jeans', 'Jeans', 'jeans'],
    ['jackets', 'Jackets', 'jacket'], ['hoodies', 'Hoodies', 'hoodie'], ['bottomwear', 'Bottomwear', 'joggers'],
  ],
};

const SIZES = {
  apparel: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  waist: ['28', '30', '32', '34', '36', '38'],
  womenWaist: ['24', '26', '28', '30', '32', '34'],
  kids: ['2-3Y', '4-5Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y'],
  cap: ['One Size'],
};

const CARE = {
  cotton: ['Machine wash cold, inside out', 'Do not bleach', 'Tumble dry low', 'Warm iron on reverse'],
  denim: ['Wash inside out at 30°C with similar colours', 'Do not bleach', 'Line dry in shade', 'Iron on reverse'],
  wool: ['Hand wash cold or dry clean', 'Dry flat', 'Do not tumble dry', 'Cool iron'],
  tailoring: ['Dry clean recommended', 'Steam to refresh', 'Do not tumble dry'],
};

// [gender, sub, name, price(₹), salePrice(₹)|null, colours[], material, careKey, flags, accent, description]
const P = [
  // MEN
  ['men', 't-shirts', 'Essential Heavyweight Tee', 1499, null, ['white', 'black', 'stone'], '100% combed cotton, 240 GSM', 'cotton', 'new,best', null, 'A structured heavyweight tee with a dense rib collar and a boxy, dropped-shoulder fit.'],
  ['men', 't-shirts', 'Palm Emblem Tee', 1799, 1499, ['ivory', 'forest'], '100% organic cotton, 220 GSM', 'cotton', 'featured', 'champagne', 'Relaxed tee with a tonal palm emblem embroidered at the chest.'],
  ['men', 'shirts', 'Oxford Relaxed Shirt', 2799, null, ['white', 'sky', 'stone'], '100% cotton Oxford weave', 'cotton', 'best', null, 'An easy Oxford shirt with a soft button-down collar and a slightly oversized body.'],
  ['men', 'shirts', 'Linen Resort Shirt', 3299, 2799, ['sand', 'olive'], '100% European linen', 'cotton', 'new', null, 'Breathable linen with a camp collar, straight hem and mother-of-pearl buttons.'],
  ['men', 'jeans', 'Wide-Leg Vintage Jeans', 3499, null, ['lightwash', 'midwash'], '100% cotton rigid denim, 13.5 oz', 'denim', 'best,featured', null, 'A wide, relaxed leg in rigid denim with a vintage wash and gold-tone hardware.'],
  ['men', 'jeans', 'Straight Selvedge Jeans', 4299, null, ['indigo', 'black'], 'Japanese selvedge denim, 14 oz', 'denim', 'new', null, 'Clean straight-leg jeans cut from Japanese selvedge with a mid rise.'],
  ['men', 'jackets', 'Tailored Bomber Jacket', 6499, 5499, ['black', 'olive'], 'Recycled nylon shell, viscose lining', 'tailoring', 'featured,new', null, 'A refined bomber with a sculpted collar, two-way zip and ribbed trims.'],
  ['men', 'jackets', 'Wool-Blend Overshirt', 5999, null, ['camel', 'charcoal'], '60% wool, 40% polyester', 'wool', null, null, 'A substantial overshirt jacket with flap pockets and horn-effect buttons.'],
  ['men', 'hoodies', 'Loopback Hoodie', 3499, null, ['charcoal', 'stone', 'forest'], '100% cotton loopback, 420 GSM', 'cotton', 'best', null, 'Heavy loopback cotton with a double-layer hood and a clean kangaroo pocket.'],
  ['men', 'hoodies', 'Zip-Through Hoodie', 3899, 3299, ['black', 'platinum'], '80% cotton, 20% recycled polyester', 'cotton', 'new', null, 'A zip-through hoodie with matte-black hardware and ribbed cuffs.'],
  ['men', 'sweatshirts', 'Crewneck Sweatshirt', 2999, null, ['platinum', 'navy', 'sage'], '100% brushed cotton fleece', 'cotton', 'best,featured', null, 'Our signature crewneck in brushed fleece with a subtle DATES rib tab.'],
  ['men', 'sweatshirts', 'Half-Zip Sweatshirt', 3299, null, ['chocolate', 'ivory'], '100% cotton French terry', 'cotton', 'new', null, 'A half-zip with a stand collar, cut in soft French terry.'],
  ['men', 'trousers', 'Pleated Wide Trousers', 3599, null, ['chocolate', 'stone', 'black'], '68% polyester, 30% viscose, 2% elastane', 'tailoring', 'featured', null, 'Pleated trousers with a generous wide leg and pressed crease.'],
  ['men', 'trousers', 'Cargo Utility Trousers', 3299, 2799, ['olive', 'sand'], '100% cotton ripstop', 'cotton', null, null, 'Relaxed cargo trousers with bellow pockets and adjustable hems.'],
  ['men', 'caps', 'Palm Crest Cap', 1299, null, ['black', 'forest', 'ivory'], '100% cotton twill', 'cotton', 'best', 'champagne', 'A six-panel cap with a gold palm crest and adjustable metal clasp.'],
  ['men', 'caps', 'Washed Canvas Cap', 1099, 899, ['stone', 'navy'], 'Garment-washed cotton canvas', 'cotton', 'new', null, 'Soft, low-profile cap in garment-washed canvas.'],
  // WOMEN
  ['women', 'tops', 'Ribbed Square-Neck Top', 1699, null, ['black', 'ivory', 'blush'], '95% cotton, 5% elastane rib', 'cotton', 'new,best', null, 'A close-fitting ribbed top with a clean square neckline.'],
  ['women', 'tops', 'Satin Camisole Top', 1999, 1599, ['champagne', 'black'], '100% recycled satin', 'tailoring', 'featured', null, 'A fluid satin camisole with adjustable straps and a bias-cut drape.'],
  ['women', 't-shirts', 'Boxy Cotton Tee', 1299, null, ['white', 'black', 'butter'], '100% combed cotton', 'cotton', 'best', null, 'A boxy, cropped tee in soft combed cotton.'],
  ['women', 't-shirts', 'Palm Emblem Baby Tee', 1399, null, ['ivory', 'sage'], '100% organic cotton jersey', 'cotton', 'new', 'champagne', 'A fitted baby tee with an embroidered palm emblem.'],
  ['women', 'shirts', 'Poplin Oversized Shirt', 2799, null, ['white', 'sky'], '100% cotton poplin', 'cotton', 'best,featured', null, 'A crisp oversized poplin shirt with dropped shoulders and long cuffs.'],
  ['women', 'shirts', 'Silk-Touch Shirt', 3499, 2999, ['champagne', 'burgundy'], '100% viscose satin', 'tailoring', 'new', null, 'A fluid, silk-touch shirt with a concealed placket.'],
  ['women', 'jeans', 'High-Rise Wide Jeans', 3499, null, ['lightwash', 'midwash'], '99% cotton, 1% elastane', 'denim', 'best,featured', null, 'High-rise jeans with a long wide leg that skims the floor.'],
  ['women', 'jeans', 'Straight Ankle Jeans', 3199, 2699, ['indigo', 'black'], '100% cotton rigid denim', 'denim', 'new', null, 'A straight, ankle-length jean in rigid denim.'],
  ['women', 'dresses', 'Draped Midi Dress', 4999, null, ['black', 'champagne'], '100% recycled satin', 'tailoring', 'featured,new', null, 'A draped satin midi dress with a cowl neckline and a fluid skirt.'],
  ['women', 'dresses', 'Linen Shirt Dress', 4299, 3599, ['sand', 'white', 'olive'], '100% European linen', 'cotton', 'best', null, 'A relaxed linen shirt dress with a self-tie belt.'],
  ['women', 'jackets', 'Cropped Tailored Blazer', 6999, null, ['black', 'camel'], '64% polyester, 34% viscose, 2% elastane', 'tailoring', 'featured', null, 'A cropped single-breasted blazer with sharp shoulders.'],
  ['women', 'jackets', 'Denim Trucker Jacket', 4499, 3799, ['midwash', 'ivory'], '100% cotton denim', 'denim', 'new', null, 'A boxy trucker jacket with chest flap pockets.'],
  ['women', 'hoodies', 'Cropped Hoodie', 2999, null, ['blush', 'platinum', 'black'], '100% cotton fleece', 'cotton', 'best', null, 'A cropped hoodie with a roomy hood and dropped shoulders.'],
  ['women', 'hoodies', 'Oversized Logo Hoodie', 3499, null, ['forest', 'stone'], '100% cotton loopback', 'cotton', 'new', 'champagne', 'An oversized hoodie with a tonal DATES wordmark.'],
  ['women', 'sweatshirts', 'Relaxed Crew Sweatshirt', 2799, 2299, ['sage', 'ivory', 'charcoal'], '100% brushed cotton fleece', 'cotton', 'best', null, 'A relaxed crewneck with a softly brushed interior.'],
  ['women', 'sweatshirts', 'Boat-Neck Sweatshirt', 2999, null, ['butter', 'navy'], '100% cotton French terry', 'cotton', 'new', null, 'A wide boat-neck sweatshirt that sits off the shoulder.'],
  ['women', 'bottomwear', 'Satin Slip Skirt', 2799, null, ['champagne', 'black', 'chocolate'], '100% recycled satin', 'tailoring', 'featured', null, 'A bias-cut midi slip skirt with an elasticated waist.'],
  ['women', 'bottomwear', 'Pleated Midi Skirt', 3199, 2599, ['stone', 'navy'], '100% polyester crepe', 'tailoring', 'new', null, 'A knife-pleated midi skirt that moves with every step.'],
  // KIDS
  ['kids', 't-shirts', 'Kids Everyday Tee', 799, null, ['white', 'sky', 'butter'], '100% cotton jersey', 'cotton', 'best', null, 'A soft everyday tee with a roomy, easy fit.'],
  ['kids', 't-shirts', 'Kids Palm Tee', 899, 749, ['forest', 'ivory'], '100% organic cotton', 'cotton', 'new', 'champagne', 'A playful tee with a printed palm emblem.'],
  ['kids', 'shirts', 'Kids Oxford Shirt', 1299, null, ['sky', 'white'], '100% cotton Oxford', 'cotton', null, null, 'A smart Oxford shirt that softens with every wash.'],
  ['kids', 'shirts', 'Kids Check Flannel Shirt', 1399, 1199, ['rust', 'navy'], '100% brushed cotton flannel', 'cotton', 'new', null, 'A cosy brushed flannel shirt for cooler days.'],
  ['kids', 'jeans', 'Kids Relaxed Jeans', 1499, null, ['lightwash', 'midwash'], '98% cotton, 2% elastane', 'denim', 'best', null, 'Relaxed jeans with a little stretch and an adjustable waist.'],
  ['kids', 'jeans', 'Kids Straight Jeans', 1599, 1299, ['indigo', 'black'], '99% cotton, 1% elastane', 'denim', null, null, 'Straight-leg jeans built to keep up.'],
  ['kids', 'jackets', 'Kids Puffer Jacket', 2999, null, ['navy', 'butter'], 'Recycled polyester, recycled fill', 'cotton', 'featured,new', null, 'A light, warm puffer with a stand collar.'],
  ['kids', 'jackets', 'Kids Denim Jacket', 2199, 1899, ['midwash', 'lightwash'], '100% cotton denim', 'denim', null, null, 'A classic denim jacket sized for kids.'],
  ['kids', 'hoodies', 'Kids Zip Hoodie', 1699, null, ['sage', 'charcoal', 'blush'], '100% cotton fleece', 'cotton', 'best', null, 'A soft zip hoodie with a lined hood.'],
  ['kids', 'hoodies', 'Kids Logo Hoodie', 1799, 1499, ['forest', 'stone'], '100% cotton loopback', 'cotton', 'new', 'champagne', 'A comfy pullover hoodie with a DATES wordmark.'],
  ['kids', 'bottomwear', 'Kids Jogger Pants', 1199, null, ['charcoal', 'navy', 'stone'], '100% cotton fleece', 'cotton', 'best', null, 'Easy joggers with ribbed cuffs and a drawstring waist.'],
  ['kids', 'bottomwear', 'Kids Cargo Shorts', 999, 849, ['olive', 'sand'], '100% cotton twill', 'cotton', 'new', null, 'Durable cargo shorts with roomy pockets.'],
];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function sizesFor(gender, garment) {
  if (garment === 'cap') return SIZES.cap;
  if (gender === 'kids') return SIZES.kids;
  if (['jeans', 'trousers'].includes(garment)) return gender === 'women' ? SIZES.womenWaist : SIZES.waist;
  return SIZES.apparel;
}

// deterministic pseudo-random so seeds are reproducible
function rng(seed) {
  let s = 0;
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export const PRODUCTS = P.map((row, i) => {
  const [gender, sub, name, price, sale, colours, material, careKey, flags, accent, description] = row;
  const subDef = SUBCATEGORIES[gender].find((s) => s[0] === sub);
  const garment = subDef[2];
  const slug = slugify(`${name}-${gender}`);
  const sku = `DT-${gender.slice(0, 1).toUpperCase()}${String(i + 1).padStart(3, '0')}`;
  const sizes = sizesFor(gender, garment);
  const rand = rng(slug);
  const flagSet = new Set((flags || '').split(',').filter(Boolean));
  const images = [];
  colours.forEach((c, ci) => {
    images.push({ file: `${slug}-${c}-front.webp`, colour: COLOURS[c].name, view: 'front' });
    if (ci === 0 && garment !== 'cap') images.push({ file: `${slug}-${c}-back.webp`, colour: COLOURS[c].name, view: 'back' });
  });
  const variants = [];
  for (const c of colours) {
    for (const size of sizes) {
      // a few deliberately low / out-of-stock variants to exercise stock states
      let stock = Math.floor(rand() * 28) + 4;
      if (rand() < 0.08) stock = 0;
      else if (rand() < 0.1) stock = 2;
      variants.push({
        id: `${sku}-${c.toUpperCase()}-${size.replace(/[^A-Za-z0-9]/g, '')}`,
        sku: `${sku}-${c.slice(0, 3).toUpperCase()}-${size.replace(/[^A-Za-z0-9]/g, '')}`,
        size,
        colour: COLOURS[c].name,
        colourKey: c,
        stock,
      });
    }
  }
  return {
    id: slug,
    slug,
    sku,
    name,
    gender,
    categoryId: `${gender}-${sub}`,
    subcategory: sub,
    garment,
    price: price * 100,
    salePrice: sale ? sale * 100 : null,
    colours: colours.map((c) => ({ key: c, ...COLOURS[c] })),
    sizes,
    material,
    care: CARE[careKey],
    specifications: [
      { label: 'Material', value: material },
      { label: 'Fit', value: garment === 'cap' ? 'Adjustable' : ['jeans', 'trousers', 'skirt', 'joggers'].includes(garment) ? 'Regular rise' : 'Relaxed' },
      { label: 'Origin', value: 'Designed in Ludhiana, made in India' },
      { label: 'Style code', value: sku },
    ],
    tags: [gender, sub, garment, ...colours, ...(['shirt', 'dress', 'trousers', 'skirt', 'top'].includes(garment) ? ['seasonal'] : [])],
    featured: flagSet.has('featured'),
    newArrival: flagSet.has('new'),
    bestSeller: flagSet.has('best'),
    accent: accent ? COLOURS[accent].hex : null,
    description,
    images,
    variants,
    order: i,
  };
});

export const COUPONS = [
  { code: 'WELCOME10', type: 'percent', value: 10, minCartValue: 99900, maxDiscount: 50000, firstOrderOnly: true, perCustomerLimit: 1, usageLimit: null, description: '10% off your first order (up to ₹500)' },
  { code: 'DATES500', type: 'fixed', value: 50000, minCartValue: 499900, maxDiscount: null, firstOrderOnly: false, perCustomerLimit: 2, usageLimit: 500, description: '₹500 off orders above ₹4,999' },
  { code: 'DENIM15', type: 'percent', value: 15, minCartValue: 0, maxDiscount: 100000, firstOrderOnly: false, perCustomerLimit: 3, usageLimit: null, categoryIds: ['men-jeans', 'women-jeans', 'kids-jeans'], description: '15% off all denim' },
];
