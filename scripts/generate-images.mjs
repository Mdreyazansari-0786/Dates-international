// Generates DEMO product and editorial imagery for DATES.
// Every product image is stamped with the DATES badge (brand/dates-badge.png).
// Usage: node scripts/generate-images.mjs [--only=<slug-substring>]
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PRODUCTS, COLOURS } from './catalog.mjs';
import { garmentSvg, optionsFor, mix } from './garments.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outProducts = path.join(root, 'web/public/images/products');
const outEditorial = path.join(root, 'web/public/images/editorial');
const badgePath = path.join(root, 'brand/dates-badge.png');
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];

await mkdir(outProducts, { recursive: true });
await mkdir(outEditorial, { recursive: true });

const W = 1200, H = 1500;

function studio(w, h, top = '#f7f5f0', bottom = '#e6e1d8') {
  return `<defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%">
      <stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>`;
}

async function stampBadge(buffer, width, size = Math.round(width * 0.125), margin = Math.round(width * 0.03)) {
  const badge = await sharp(badgePath).resize(size, size).png().toBuffer();
  const meta = await sharp(buffer).metadata();
  // soft shadow under the badge
  const shadow = await sharp({
    create: { width: size + 40, height: size + 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: Buffer.from(`<svg width="${size + 40}" height="${size + 40}"><circle cx="${(size + 40) / 2}" cy="${(size + 40) / 2 + 6}" r="${size / 2}" fill="black" opacity="0.28"/></svg>`) }])
    .blur(8)
    .png()
    .toBuffer();
  const left = meta.width - size - margin, topPos = meta.height - size - margin;
  return sharp(buffer)
    .composite([
      { input: shadow, left: left - 20, top: topPos - 20 },
      { input: badge, left, top: topPos },
    ])
    .toBuffer();
}

async function renderProductImage(product, colourKey, view, file) {
  const hex = COLOURS[colourKey].hex;
  const o = optionsFor(product, hex, view);
  // caps and kids pieces sit a little smaller in frame
  const scale = product.garment === 'cap' ? 0.95 : product.gender === 'kids' ? 0.86 : 0.92;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${studio(W, H)}
    <ellipse cx="600" cy="1390" rx="420" ry="26" fill="#000" opacity="0.06"/>
    <g transform="translate(${600 - 600 * scale} ${740 - 760 * scale}) scale(${scale})">${garmentSvg(product.garment, o, 'p')}</g>
  </svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const stamped = await stampBadge(png, W);
  await sharp(stamped).webp({ quality: 82, effort: 5 }).toFile(path.join(outProducts, file));
}

let count = 0;
for (const p of PRODUCTS) {
  if (only && !p.slug.includes(only)) continue;
  for (const img of p.images) {
    const colourKey = p.colours.find((c) => c.name === img.colour).key;
    await renderProductImage(p, colourKey, img.view, img.file);
    count++;
  }
}
console.log(`product images: ${count}`);

// ---------- editorial compositions ----------
function composition(w, h, bgTop, bgBottom, items) {
  let body = '';
  items.forEach((it, i) => {
    const p = PRODUCTS.find((x) => x.slug === it.slug);
    const hex = COLOURS[it.colour || p.colours[0].key].hex;
    const o = optionsFor(p, hex, 'front');
    body += `<g transform="translate(${it.x} ${it.y}) rotate(${it.r || 0} 600 750) scale(${it.s}) translate(-600 -750)">${garmentSvg(p.garment, o, 'e' + i)}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${studio(w, h, bgTop, bgBottom)}${body}</svg>`;
}

async function editorial(name, svg, stamp = false) {
  let buf = await sharp(Buffer.from(svg)).png().toBuffer();
  if (stamp) buf = await stampBadge(buf, (await sharp(buf).metadata()).width);
  await sharp(buf).webp({ quality: 80, effort: 5 }).toFile(path.join(outEditorial, name));
}

if (!only) {
  const S = (slug, colour, x, y, s, r) => ({ slug, colour, x, y, s, r });
  const tiles = {
    'category-men.webp': ['#3a3a38', '#1d1d1c', [S('tailored-bomber-jacket-men', 'black', 380, 700, 0.62, -8), S('crewneck-sweatshirt-men', 'platinum', 820, 640, 0.55, 7), S('wide-leg-vintage-jeans-men', 'lightwash', 600, 1080, 0.5, 2)]],
    'category-women.webp': ['#e9dccb', '#cdb79a', [S('draped-midi-dress-women', 'champagne', 420, 760, 0.62, -6), S('cropped-tailored-blazer-women', 'black', 830, 650, 0.52, 8), S('satin-camisole-top-women', 'black', 700, 1150, 0.34, -10)]],
    'category-kids.webp': ['#e5ebe3', '#c3cfc0', [S('kids-puffer-jacket-kids', 'butter', 420, 650, 0.55, -7), S('kids-everyday-tee-kids', 'sky', 830, 720, 0.48, 9), S('kids-jogger-pants-kids', 'charcoal', 600, 1120, 0.42, -3)]],
  };
  for (const [name, [a, b, items]] of Object.entries(tiles)) await editorial(name, composition(1200, 1500, a, b, items));

  await editorial('seasonal-banner.webp', composition(2400, 1200, '#efe6d6', '#d6c4a6', [
    S('linen-resort-shirt-men', 'sand', 1500, 560, 0.5, -10), S('pleated-wide-trousers-men', 'stone', 1850, 700, 0.5, 6),
    S('linen-shirt-dress-women', 'white', 2150, 560, 0.48, 10), S('washed-canvas-cap-men', 'stone', 1650, 1000, 0.25, -12),
  ]));
  await editorial('promo-banner.webp', composition(2400, 1000, '#232323', '#0e0e0e', [
    S('straight-selvedge-jeans-men', 'indigo', 1450, 520, 0.42, -12), S('high-rise-wide-jeans-women', 'lightwash', 1800, 520, 0.42, 8),
    S('denim-trucker-jacket-women', 'midwash', 2150, 480, 0.4, -6),
  ]));
  await editorial('new-arrivals.webp', composition(1600, 1000, '#f3f1ec', '#dedad2', [
    S('half-zip-sweatshirt-men', 'chocolate', 520, 520, 0.48, -8), S('satin-slip-skirt-women', 'champagne', 1050, 540, 0.46, 6),
  ]));
  const insta = [
    ['#e8e2d6', '#d2c8b6', [S('palm-emblem-tee-men', 'ivory', 540, 540, 0.62, -6)]],
    ['#1e1e1e', '#111111', [S('palm-crest-cap-men', 'black', 540, 520, 0.7, 8)]],
    ['#dfe4dc', '#c2cbbd', [S('relaxed-crew-sweatshirt-women', 'sage', 540, 540, 0.62, 5)]],
    ['#efe4d6', '#d9c5ab', [S('silk-touch-shirt-women', 'champagne', 540, 540, 0.62, -4)]],
    ['#e6e6e4', '#cfcfcc', [S('loopback-hoodie-men', 'charcoal', 540, 540, 0.6, 6)]],
    ['#e9e3d8', '#d4cab9', [S('kids-check-flannel-shirt-kids', 'rust', 540, 540, 0.6, -8)]],
  ];
  for (let i = 0; i < insta.length; i++) {
    const [a, b, items] = insta[i];
    await editorial(`social-${i + 1}.webp`, composition(1080, 1080, a, b, items));
  }
  // brand story: the source logo artwork itself
  await sharp(path.join(root, 'brand/dates-logo-source.jpg')).resize(1280).webp({ quality: 82 }).toFile(path.join(outEditorial, 'brand-story.webp'));
  console.log('editorial images done');
}

await writeFile(path.join(root, 'web/public/images/README.md'),
  '# Demo imagery\n\nGenerated by `npm run images` (scripts/generate-images.mjs) as development placeholders. ' +
  'Every product image carries the DATES badge. Replace with real product photography before launch.\n');
