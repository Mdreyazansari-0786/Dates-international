// Logistics provider abstraction + Shiprocket implementation.
// Add another carrier by implementing ShippingProvider and returning it from getShippingProvider().
import { createHash } from 'node:crypto';
import { cfg, db, SHIPROCKET_EMAIL, SHIPROCKET_PASSWORD, SHIPROCKET_PICKUP_LOCATION, SHIPROCKET_PICKUP_PINCODE } from './core';
import type { Order } from '../../../../shared';

export interface CourierOption {
  courierId: number;
  name: string;
  rate: number; // paise
  etdDays: number | null;
  etd: string | null;
  cod: boolean;
}
export interface Serviceability {
  serviceable: boolean;
  couriers: CourierOption[];
  recommendedCourierId: number | null;
  fastestDays: number | null;
}
export interface CreatedShipment {
  providerOrderId: string;
  shipmentId: string;
}
export interface AwbResult { awb: string; courierName: string; courierId: number | null }
export interface PickupLocation { name: string; pincode: string; city: string; state: string; active: boolean; address: string; address2: string; phone: string; contactName: string; email: string }
export interface TrackingEvent { status: string; at: number; location?: string; activity?: string }

export interface ShippingProvider {
  name: string;
  configured(): boolean;
  serviceability(deliveryPincode: string, weightKg: number, cod: boolean): Promise<Serviceability>;
  pickupLocations(): Promise<PickupLocation[]>;
  /** channelOrderId is our reference at the courier; it changes when a cancelled shipment is re-created. */
  createShipment(order: Order, parcel: { weightKg: number; lengthCm: number; breadthCm: number; heightCm: number }, channelOrderId?: string): Promise<CreatedShipment>;
  assignAwb(shipmentId: string, courierId?: number | null, isReturn?: boolean): Promise<AwbResult>;
  /** Reverse pickup: the courier collects returned items from the customer and brings them to our pickup address. */
  createReturn(order: Order, items: { variantId: string; qty: number }[], warehouse: PickupLocation, parcel: { weightKg: number; lengthCm: number; breadthCm: number; heightCm: number }, channelOrderId: string): Promise<CreatedShipment>;
  generateLabel(shipmentId: string): Promise<string | null>;
  generateManifest(shipmentId: string): Promise<string | null>;
  schedulePickup(shipmentId: string): Promise<void>;
  track(awb: string): Promise<{ status: string | null; events: TrackingEvent[]; trackingUrl: string | null }>;
  cancel(providerOrderId: string): Promise<void>;
}

// Tests may point the client at a local mock, but only inside the Firebase emulator.
const SR = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.MOCK_SHIPROCKET_BASE
  ? process.env.MOCK_SHIPROCKET_BASE
  : 'https://apiv2.shiprocket.in/v1/external';

// A slow courier API must fail the request with an error well before the function's own 60 s timeout.
const OUTBOUND_TIMEOUT_MS = 20_000;

async function shiprocketToken(): Promise<string> {
  // Tokens are valid for 10 days; cache in Firestore for 9 days. The cache belongs to one API address and one API user,
  // so switching from the dummy API to the real account (or to another API user) logs in again instead of sending the
  // old token. Only a hash is stored, never the email.
  const ref = db.doc('system/shiprocketToken');
  const account = createHash('sha256').update(`${SR}\n${cfg(SHIPROCKET_EMAIL)}`).digest('hex').slice(0, 32);
  const snap = await ref.get();
  const d = snap.data() as { token: string; expiresAt: number; account?: string } | undefined;
  if (d && d.expiresAt > Date.now() && d.account === account) return d.token;
  const res = await fetch(`${SR}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cfg(SHIPROCKET_EMAIL), password: cfg(SHIPROCKET_PASSWORD) }),
    signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
  if (!res.ok || !json.token) throw new Error(`Shiprocket login failed: ${json.message || res.status}`);
  await ref.set({ token: json.token, expiresAt: Date.now() + 9 * 24 * 3600 * 1000, account });
  return json.token;
}

async function sr<T>(method: 'GET' | 'POST', path: string, body?: unknown, retry = true): Promise<T> {
  const token = await shiprocketToken();
  const res = await fetch(`${SR}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
  });
  if (res.status === 401 && retry) {
    await db.doc('system/shiprocketToken').delete();
    return sr<T>(method, path, body, false);
  }
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Shiprocket ${method} ${path} failed: ${(json as { message?: string }).message || res.status}`);
  return json;
}

const pad = (n: number) => String(n).padStart(2, '0');
function srDate(ms: number) {
  // IST timestamp in the format Shiprocket expects
  const d = new Date(ms + 5.5 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export const shiprocket: ShippingProvider = {
  name: 'shiprocket',
  configured: () => Boolean(cfg(SHIPROCKET_EMAIL) && cfg(SHIPROCKET_PASSWORD)),

  async serviceability(pincode, weightKg, cod) {
    const q = new URLSearchParams({
      pickup_postcode: cfg(SHIPROCKET_PICKUP_PINCODE) || '141008',
      delivery_postcode: pincode,
      weight: String(weightKg),
      cod: cod ? '1' : '0',
    });
    type R = { status?: number; data?: { available_courier_companies?: Array<Record<string, unknown>>; recommended_courier_company_id?: number } };
    const r = await sr<R>('GET', `/courier/serviceability/?${q}`);
    const list = r.data?.available_courier_companies ?? [];
    const couriers: CourierOption[] = list.map((c) => {
      const days = Number(c.estimated_delivery_days);
      return {
        courierId: Number(c.courier_company_id),
        name: String(c.courier_name ?? ''),
        rate: Math.round(Number(c.rate ?? c.freight_charge ?? 0) * 100),
        etdDays: Number.isFinite(days) ? days : null,
        etd: c.etd ? String(c.etd) : null,
        cod: Number(c.cod) === 1,
      };
    });
    const days = couriers.map((c) => c.etdDays).filter((d): d is number => d != null);
    return {
      serviceable: couriers.length > 0,
      couriers,
      recommendedCourierId: r.data?.recommended_courier_company_id ?? null,
      fastestDays: days.length ? Math.min(...days) : null,
    };
  },

  async pickupLocations() {
    type R = { data?: { shipping_address?: Array<Record<string, unknown>> } };
    const r = await sr<R>('GET', '/settings/company/pickup');
    return (r.data?.shipping_address ?? []).map((a) => ({
      name: String(a.pickup_location ?? ''), pincode: String(a.pin_code ?? ''), city: String(a.city ?? ''), state: String(a.state ?? ''),
      active: a.status === undefined || Number(a.status) === 2 || Number(a.status) === 1,
      address: String(a.address ?? ''), address2: String(a.address_2 ?? ''), phone: String(a.phone ?? ''),
      contactName: String(a.name ?? 'DATES'), email: String(a.email ?? ''),
    }));
  },

  async createShipment(order, parcel, channelOrderId) {
    const a = order.shippingAddress;
    const [first, ...rest] = a.name.trim().split(/\s+/);
    type R = { order_id?: number; shipment_id?: number; status?: string; message?: string };
    const r = await sr<R>('POST', '/orders/create/adhoc', {
      order_id: channelOrderId ?? order.orderNumber,
      order_date: srDate(order.createdAt),
      pickup_location: cfg(SHIPROCKET_PICKUP_LOCATION),
      billing_customer_name: first,
      billing_last_name: rest.join(' ') || '.',
      billing_address: a.line1,
      billing_address_2: [a.line2, a.landmark].filter(Boolean).join(', '),
      billing_city: a.city,
      billing_pincode: a.pincode,
      billing_state: a.state,
      billing_country: 'India',
      billing_email: order.email,
      billing_phone: a.phone.replace(/\D/g, '').slice(-10),
      shipping_is_billing: true,
      order_items: order.items.map((i) => ({
        name: `${i.name} (${i.colour}/${i.size})`,
        sku: i.sku,
        units: i.qty,
        selling_price: i.unitPrice / 100,
      })),
      payment_method: order.paymentMethod === 'cod' ? 'COD' : 'Prepaid',
      shipping_charges: order.pricing.shipping / 100,
      transaction_charges: order.pricing.codFee / 100,
      total_discount: order.pricing.discount / 100,
      sub_total: (order.pricing.subtotal) / 100,
      length: parcel.lengthCm,
      breadth: parcel.breadthCm,
      height: parcel.heightCm,
      weight: parcel.weightKg,
    });
    if (!r.order_id || !r.shipment_id) throw new Error(`Shiprocket did not return a shipment: ${r.message || JSON.stringify(r)}`);
    return { providerOrderId: String(r.order_id), shipmentId: String(r.shipment_id) };
  },

  async createReturn(order, items, warehouse, parcel, channelOrderId) {
    const a = order.shippingAddress;
    const lines = items.map((it) => ({ it, line: order.items.find((l) => l.variantId === it.variantId) })).filter((x) => x.line);
    type R = { order_id?: number; shipment_id?: number; status?: string; message?: string };
    // Field names follow Shiprocket's "create return order" API. Not yet verified against a real account: see TESTING.md.
    const r = await sr<R>('POST', '/orders/create/return', {
      order_id: channelOrderId,
      order_date: srDate(Date.now()),
      channel_id: '',
      pickup_customer_name: a.name.split(/\s+/)[0],
      pickup_last_name: a.name.split(/\s+/).slice(1).join(' ') || '.',
      pickup_address: a.line1,
      pickup_address_2: [a.line2, a.landmark].filter(Boolean).join(', '),
      pickup_city: a.city,
      pickup_state: a.state,
      pickup_country: 'India',
      pickup_pincode: a.pincode,
      pickup_email: order.email,
      pickup_phone: a.phone.replace(/\D/g, '').slice(-10),
      shipping_customer_name: warehouse.contactName || 'DATES',
      shipping_last_name: 'Returns',
      shipping_address: warehouse.address,
      shipping_address_2: warehouse.address2,
      shipping_city: warehouse.city,
      shipping_state: warehouse.state,
      shipping_country: 'India',
      shipping_pincode: warehouse.pincode,
      shipping_email: warehouse.email,
      shipping_phone: warehouse.phone.replace(/\D/g, '').slice(-10),
      order_items: lines.map(({ it, line }) => ({ name: `${line!.name} (${line!.colour}/${line!.size})`, sku: line!.sku, units: it.qty, selling_price: line!.unitPrice / 100, qc_enable: false })),
      payment_method: 'PREPAID',
      sub_total: lines.reduce((s, { it, line }) => s + (line!.unitPrice * it.qty) / 100, 0),
      length: parcel.lengthCm,
      breadth: parcel.breadthCm,
      height: parcel.heightCm,
      weight: parcel.weightKg,
    });
    if (!r.order_id || !r.shipment_id) throw new Error(`Shiprocket did not create the return pickup: ${r.message || JSON.stringify(r)}`);
    return { providerOrderId: String(r.order_id), shipmentId: String(r.shipment_id) };
  },

  async assignAwb(shipmentId, courierId, isReturn) {
    type R = { awb_assign_status?: number; response?: { data?: { awb_code?: string; courier_name?: string; courier_company_id?: number; awb_assign_error?: string } }; message?: string };
    const r = await sr<R>('POST', '/courier/assign/awb', { shipment_id: shipmentId, ...(courierId ? { courier_id: courierId } : {}), ...(isReturn ? { is_return: 1 } : {}) });
    const d = r.response?.data;
    // Shiprocket puts the reason (for example a low wallet balance) in response.data.awb_assign_error.
    if (!d?.awb_code) throw new Error(`AWB not assigned: ${d?.awb_assign_error || r.message || 'no AWB returned'}`);
    return { awb: d.awb_code, courierName: d.courier_name || '', courierId: d.courier_company_id ?? null };
  },

  async generateLabel(shipmentId) {
    const r = await sr<{ label_url?: string; label_created?: number }>('POST', '/courier/generate/label', { shipment_id: [shipmentId] });
    return r.label_url || null;
  },

  async generateManifest(shipmentId) {
    const r = await sr<{ manifest_url?: string }>('POST', '/manifests/generate', { shipment_id: [shipmentId] });
    return r.manifest_url || null;
  },

  async schedulePickup(shipmentId) {
    await sr('POST', '/courier/generate/pickup', { shipment_id: [shipmentId] });
  },

  async track(awb) {
    type R = { tracking_data?: { shipment_track?: Array<{ current_status?: string }>; shipment_track_activities?: Array<{ date: string; activity: string; location: string; 'sr-status-label'?: string }>; track_url?: string } };
    const r = await sr<R>('GET', `/courier/track/awb/${encodeURIComponent(awb)}`);
    const t = r.tracking_data;
    return {
      status: t?.shipment_track?.[0]?.current_status ?? null,
      trackingUrl: t?.track_url ?? null,
      events: (t?.shipment_track_activities ?? []).map((e) => ({
        status: e['sr-status-label'] || e.activity,
        activity: e.activity,
        location: e.location,
        at: Date.parse(e.date.replace(' ', 'T') + '+05:30') || Date.now(),
      })),
    };
  },

  async cancel(providerOrderId) {
    await sr('POST', '/orders/cancel', { ids: [Number(providerOrderId)] });
  },
};

export function getShippingProvider(): ShippingProvider {
  return shiprocket;
}

/** Parcel estimate: 0.5 kg base for the first piece, +0.35 kg per extra piece, capped at 5 kg. */
export function estimateParcel(items: { qty: number }[]) {
  const units = items.reduce((s, i) => s + i.qty, 0);
  const weightKg = Math.min(5, Math.round((0.5 + Math.max(0, units - 1) * 0.35) * 100) / 100);
  return { weightKg, lengthCm: 32, breadthCm: 26, heightCm: Math.min(30, 4 + units * 3) };
}
