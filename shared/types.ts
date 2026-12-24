import type { Invoice } from './invoice';
// Domain types shared by the web app and Cloud Functions.
// All money values are integers in paise (₹1 = 100 paise).

export type Gender = 'men' | 'women' | 'kids';
export type Timestamp = { seconds: number; nanoseconds: number } | Date | number;

export interface Category {
  id: string; // e.g. "men" or "men-t-shirts"
  name: string;
  slug: string; // url segment, e.g. "t-shirts"
  gender: Gender;
  parentId: string | null; // null for the top-level gender categories
  order: number;
  image?: string | null;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  active: boolean;
}

export interface ProductImage {
  url: string;
  alt: string;
  colour?: string | null;
}

export interface ColourOption {
  key: string;
  name: string;
  hex: string;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: string;
  description: string;
  gender: Gender;
  categoryId: string; // subcategory id, e.g. "men-jeans"
  price: number; // regular price, paise
  salePrice: number | null; // discounted price, paise
  images: ProductImage[];
  videoUrl?: string | null;
  sizes: string[];
  colours: ColourOption[];
  material: string;
  specifications: { label: string; value: string }[];
  care: string[];
  tags: string[];
  featured: boolean;
  newArrival: boolean;
  bestSeller: boolean;
  published: boolean;
  seoTitle?: string;
  seoDescription?: string;
  ratingAvg: number;
  ratingCount: number;
  totalStock: number;
  soldCount: number;
  isDemo?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  size: string;
  colour: string;
  stock: number;
  active: boolean;
  isDemo?: boolean;
}

export interface CartItem {
  productId: string;
  variantId: string;
  qty: number;
}

export interface Address {
  id?: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  country: 'IN';
  isDefault?: boolean;
}

export type PaymentMethod = 'razorpay' | 'cod';
export type ShippingMethod = 'standard' | 'express';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'cod_pending'
  | 'cod_collected'
  | 'refund_pending'
  | 'refunded'
  | 'partially_refunded';

export type OrderStatus =
  | 'placed'
  | 'payment_confirmed'
  | 'cod_confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'payment_failed'
  | 'cancelled'
  | 'return_requested'
  | 'return_approved'
  | 'return_picked_up'
  | 'refund_initiated'
  | 'refunded'
  | 'rto';

export interface OrderItem {
  productId: string;
  variantId: string;
  sku: string;
  name: string;
  size: string;
  colour: string;
  image: string;
  categoryId: string;
  unitPrice: number;
  qty: number;
  lineTotal: number;
}

export interface OrderPricing {
  subtotal: number; // sum of line totals at selling price
  discount: number; // coupon discount
  shipping: number;
  codFee: number;
  total: number;
}

export interface StatusEvent {
  status: OrderStatus;
  at: number; // epoch ms
  note?: string;
  by: 'system' | 'customer' | 'admin' | 'shiprocket' | 'razorpay';
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  email: string;
  phone: string;
  items: OrderItem[];
  pricing: OrderPricing;
  coupon: { code: string; discount: number } | null;
  shippingAddress: Address;
  shippingMethod: ShippingMethod;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  statusHistory: StatusEvent[];
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  shipment?: {
    provider: string;
    awb?: string | null;
    courierName?: string | null;
    trackingUrl?: string | null;
    status?: string | null;
  } | null;
  stockReleased?: boolean;
  /** Set when someone must act (refund, failed delivery…); cleared by a refund or "Mark resolved". */
  needsAttention?: string;
  /** The GST tax invoice, issued once by the server (issueInvoice) and never changed afterwards. */
  invoice?: Invoice | null;
  attentionLog?: { flag: string; resolution: string; by: string; at: number }[];
  isTest?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Coupon {
  code: string;
  type: 'percent' | 'fixed';
  value: number; // percent (1-100) or paise
  description?: string;
  minCartValue: number;
  maxDiscount: number | null;
  startsAt: number | null;
  endsAt: number | null;
  usageLimit: number | null;
  usedCount: number;
  perCustomerLimit: number | null;
  categoryIds?: string[];
  productIds?: string[];
  firstOrderOnly: boolean;
  active: boolean;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  title: string;
  body: string;
  verifiedPurchase: boolean;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
}

export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'picked_up' | 'received' | 'refunded';

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  items: { variantId: string; qty: number }[];
  reason: string;
  comment?: string;
  status: ReturnStatus;
  refundAmount?: number;
  history: { status: ReturnStatus; at: number; note?: string }[];
  /** Courier reverse pickup booked by the admin (Shiprocket return order). */
  pickup?: {
    provider: string; channelOrderId: string; providerOrderId: string; shipmentId: string; awb: string | null; courierName: string | null;
    status: 'creating' | 'booked' | 'failed'; lastStatus?: string | null; events?: { status: string; at: number }[]; error?: string | null; createdAt: number; updatedAt: number;
  };
  createdAt: number;
}

export interface SiteSettings {
  freeShippingThreshold: number;
  standardShipping: number;
  expressShipping: number;
  codFee: number;
  codMaxOrderValue: number;
  returnWindowDays: number;
  lowStockThreshold: number;
  abandonedCartMinutes: number;
  supportEmail: string;
  supportPhone: string;
  announcement: string;
  /** Homepage hero. Empty media fields fall back to the bundled DATES campaign film and poster. */
  hero: { eyebrow: string; title: string; subtitle: string; ctaLabel: string; ctaHref: string; videoUrl: string; mobileVideoUrl: string; posterUrl: string };
  promo: { title: string; subtitle: string; cta: string; href: string; image: string; active: boolean };
  seasonal: { title: string; subtitle: string; href: string; image: string };
  seo: { defaultTitle: string; defaultDescription: string; ogImage: string };
  /** Brand profiles shown in the footer. Empty = hidden (never a placeholder link). Must be https:// links. */
  social: { instagram: string; facebook: string; youtube: string };
  /** Google Analytics 4 measurement id (G-XXXX). Public, not a secret. Empty = analytics off. Loaded only after visitor consent. */
  analyticsId: string;
  /** Homepage campaigns edited in Admin → Settings. Absent = the campaigns built into the site
   *  (frontend/src/config/heroSlides.ts and homeCampaigns.ts). */
  campaigns?: HomeCampaigns;
}

/** One photo in a homepage campaign: a DATES photo of a real catalogue garment. */
export interface CampaignLook {
  /** Catalogue slug of the garment worn; the homepage shows its live name and price. Empty = no product named. */
  slug: string;
  /** The garment's name, shown only if the product cannot be read from the catalogue. */
  name: string;
  /** src: /images/… (a photo in the site) or a full URL (an upload). position: CSS object-position (the photo's focus). */
  image: { src: string; alt: string; position: string };
}

/** A campaign in the homepage hero carousel. The five ids are fixed (signature, men, women, kids, new). */
export interface HeroCampaign {
  id: string;
  /** Hidden campaigns stay saved but are left out of the carousel. */
  active: boolean;
  /** Label above the headline ("Men"); the number ("02") comes from the campaign's place in the carousel. */
  collection: string;
  headline: string;
  text: string;
  cta: { label: string; href: string };
  secondary: { label: string; href: string };
  /** Photo 1 is shown on every screen, photo 2 from tablet width up. */
  looks: [CampaignLook, CampaignLook];
}

/** The "Winter Layers" banner further down the homepage: three photos, each linked to its product. */
export interface LayersBanner {
  active: boolean;
  kicker: string;
  headline: string;
  text: string;
  looks: (CampaignLook & { shop: { label: string; href: string } })[];
}

export interface HomeCampaigns {
  hero: HeroCampaign[];
  layers: LayersBanner;
}

export const DEFAULT_SETTINGS: SiteSettings = {
  freeShippingThreshold: 199900,
  standardShipping: 9900,
  expressShipping: 19900,
  codFee: 4900,
  codMaxOrderValue: 1500000,
  returnWindowDays: 15,
  lowStockThreshold: 5,
  abandonedCartMinutes: 120,
  supportEmail: 'care@dates.example',
  supportPhone: '+91 00000 00000',
  announcement: 'Free shipping on orders above ₹1,999 · Easy 15-day returns',
  hero: {
    eyebrow: 'DATES',
    title: 'Define your style.',
    subtitle: 'Discover the latest collection.',
    ctaLabel: 'Shop now',
    ctaHref: '/collections/new',
    videoUrl: '',
    mobileVideoUrl: '',
    posterUrl: '',
  },
  promo: {
    title: 'The Outerwear Edit',
    subtitle: '15% off jackets, coats and windcheaters with code OUTER15.',
    cta: 'Shop outerwear',
    href: '/search?q=jacket',
    image: '/images/men/men-denim-sherpa-model.jpg',
    active: true,
  },
  seasonal: {
    title: 'The Winter Edit',
    subtitle: 'Wool coats, soft knits and windcheaters for colder days.',
    href: '/collections/seasonal',
    image: '/images/women/women-belted-coat-model.jpg',
  },
  seo: {
    defaultTitle: 'DATES — Premium Fashion for Men, Women & Kids',
    defaultDescription:
      'Shop DATES: premium, modern fashion for men, women and kids. Varsity jackets, coats, hoodies, knitwear and more. Free shipping over ₹1,999.',
    ogImage: '/images/banners/campaign-women.jpg',
  },
  social: { instagram: '', facebook: '', youtube: '' },
  analyticsId: '',
};
