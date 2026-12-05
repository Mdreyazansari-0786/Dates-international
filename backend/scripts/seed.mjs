// Seeds the DEMO catalogue, coupons and settings.
//   Emulator (default):   node backend/scripts/seed.mjs
//   Real project:         GOOGLE_APPLICATION_CREDENTIALS=sa.json node backend/scripts/seed.mjs --project <id> --allow-production
//   Remove demo data:     node backend/scripts/seed.mjs --purge-demo [--project <id> --allow-production]
// All seeded catalogue documents carry isDemo: true so they can be purged before launch.
// Seeding first removes the previous demo catalogue (isDemo docs only; real products are never touched).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { readFileSync } from 'node:fs';
import { GENDERS, SUBCATEGORIES, PRODUCTS, COUPONS } from './catalog.mjs';
// Same rule as possessive() in shared/text.ts (this script runs in plain Node, so it cannot import the TypeScript).
const possessive = (label) => (/s$/i.test(label) ? `${label}'` : `${label}'s`);

// alt text for each photo comes from the licence list, so it describes what the photo actually shows
const ALT = Object.fromEntries(JSON.parse(readFileSync(new URL('../../frontend/assets-src/sources.json', import.meta.url), 'utf8')).map((e) => [e.id, e.alt]));

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const projectId = opt('--project') || 'demo-dates';
const production = !projectId.startsWith('demo-');

if (production && !flag('--allow-production')) {
  console.error(`Refusing to write to real project "${projectId}" without --allow-production.`);
  process.exit(1);
}
if (!production) {
  process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
}
initializeApp({ projectId });
const db = getFirestore();
const auth = getAuth();

async function commitInChunks(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    ops.slice(i, i + 400).forEach((fn) => fn(batch));
    await batch.commit();
  }
}

async function purgeDemo() {
  for (const col of ['products', 'productVariants', 'categories', 'coupons']) {
    const snap = await db.collection(col).where('isDemo', '==', true).get();
    await commitInChunks(snap.docs.map((d) => (b) => b.delete(d.ref)));
    console.log(`purged ${snap.size} demo docs from ${col}`);
  }
}

async function seed() {
  // start from a clean demo catalogue so renamed or removed demo products don't linger
  await purgeDemo();
  const now = Date.now();
  const ops = [];
  // categories
  for (const g of GENDERS) {
    ops.push((b) => b.set(db.collection('categories').doc(g.id), {
      name: g.name, slug: g.id, gender: g.id, parentId: null, order: g.order, description: g.description,
      image: PRODUCTS.find((p) => p.gender === g.id)?.images[0].url ?? null, active: true, isDemo: true,
      seoTitle: `${possessive(g.name)} Clothing · DATES`, seoDescription: g.description,
    }));
    SUBCATEGORIES[g.id].forEach(([slug, name, active], i) => {
      const first = PRODUCTS.find((p) => p.gender === g.id && p.subcategory === slug);
      ops.push((b) => b.set(db.collection('categories').doc(`${g.id}-${slug}`), {
        name, slug, gender: g.id, parentId: g.id, order: i, active: Boolean(active && first), isDemo: true,
        image: first ? first.images[0].url : null,
        description: `${possessive(g.name)} ${name.toLowerCase()} by DATES.`,
        seoTitle: `${possessive(g.name)} ${name} · DATES`, seoDescription: `Shop ${possessive(g.name.toLowerCase())} ${name.toLowerCase()} at DATES — premium fabrics, modern fits, free shipping over ₹1,999.`,
      }));
    });
  }
  // products + variants
  for (const p of PRODUCTS) {
    const totalStock = p.variants.reduce((s, v) => s + v.stock, 0);
    ops.push((b) => b.set(db.collection('products').doc(p.id), {
      slug: p.slug, sku: p.sku, name: p.name, description: p.description, gender: p.gender, categoryId: p.categoryId,
      price: p.price, salePrice: p.salePrice,
      images: p.images.map((im) => ({ url: im.url, alt: ALT[im.id] ?? `${p.name} in ${im.colour}`, colour: im.colour })),
      videoUrl: null, sizes: p.sizes, colours: p.colours.map(({ key, name, hex }) => ({ key, name, hex })),
      material: p.material, specifications: p.specifications, care: p.care, tags: p.tags,
      featured: p.featured, newArrival: p.newArrival, bestSeller: p.bestSeller, published: true,
      seoTitle: '', seoDescription: '', ratingAvg: 0, ratingCount: 0, totalStock, soldCount: 0,
      isDemo: true, createdAt: now - p.order * 3600000, updatedAt: now,
    }));
    for (const v of p.variants) {
      ops.push((b) => b.set(db.collection('productVariants').doc(v.id), {
        productId: p.id, sku: v.sku, size: v.size, colour: v.colour, stock: v.stock, active: true, isDemo: true,
      }));
    }
  }
  // coupons (demo)
  for (const c of COUPONS) {
    ops.push((b) => b.set(db.collection('coupons').doc(c.code), {
      code: c.code, type: c.type, value: c.value, description: c.description, minCartValue: c.minCartValue,
      maxDiscount: c.maxDiscount, startsAt: null, endsAt: null, usageLimit: c.usageLimit, usedCount: 0,
      perCustomerLimit: c.perCustomerLimit, categoryIds: c.categoryIds ?? [], productIds: [], firstOrderOnly: c.firstOrderOnly,
      active: true, isDemo: true,
    }, { merge: true }));
  }
  ops.push((b) => b.set(db.doc('settings/site'), { updatedAt: now }, { merge: true }));
  await commitInChunks(ops);
  console.log(`seeded ${PRODUCTS.length} products, ${PRODUCTS.reduce((s, p) => s + p.variants.length, 0)} variants, ${COUPONS.length} coupons`);

  if (!production) {
    // local emulator accounts only
    const users = [
      { email: 'owner@dates.test', password: 'dates-owner-123', displayName: 'Store Owner', claims: { admin: true, owner: true } },
      { email: 'customer@dates.test', password: 'dates-customer-123', displayName: 'Aarav Sharma', claims: {} },
    ];
    for (const u of users) {
      let rec = await auth.getUserByEmail(u.email).catch(() => null);
      if (!rec) rec = await auth.createUser({ email: u.email, password: u.password, displayName: u.displayName, emailVerified: true });
      await auth.setCustomUserClaims(rec.uid, u.claims);
      if (u.claims.admin) await db.collection('adminUsers').doc(rec.uid).set({ email: u.email, role: 'owner', createdAt: now });
      await db.collection('users').doc(rec.uid).set({ name: u.displayName, email: u.email, phone: null, addresses: [], marketingConsent: true, createdAt: now, updatedAt: now }, { merge: true });
    }
    console.log('emulator users: owner@dates.test / dates-owner-123 (admin), customer@dates.test / dates-customer-123');
  }
}

if (flag('--purge-demo')) await purgeDemo();
else await seed();
process.exit(0);
