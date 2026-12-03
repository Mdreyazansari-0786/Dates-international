import type { OrderStatus, ReturnStatus } from './types';

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'Order placed',
  payment_confirmed: 'Payment confirmed',
  cod_confirmed: 'COD confirmed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  payment_failed: 'Payment failed',
  cancelled: 'Cancelled',
  return_requested: 'Return requested',
  return_approved: 'Return approved',
  return_picked_up: 'Return picked up',
  refund_initiated: 'Refund initiated',
  refunded: 'Refunded',
  rto: 'Returned to origin',
};

// The happy-path timeline shown to customers.
export const ORDER_TIMELINE: OrderStatus[] = [
  'placed',
  'payment_confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
];

// Allowed transitions. Anything not listed is rejected server-side.
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ['payment_confirmed', 'cod_confirmed', 'payment_failed', 'cancelled'],
  payment_confirmed: ['processing', 'cancelled'],
  cod_confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'rto'],
  out_for_delivery: ['delivered', 'rto', 'shipped'],
  delivered: ['return_requested'],
  payment_failed: ['payment_confirmed', 'cancelled'],
  cancelled: ['refund_initiated'],
  return_requested: ['return_approved', 'delivered'],
  return_approved: ['return_picked_up', 'refund_initiated'],
  return_picked_up: ['refund_initiated'],
  refund_initiated: ['refunded'],
  refunded: [],
  rto: ['refund_initiated', 'cancelled'],
};

// Statuses an admin may set by hand from the order screen.
export const ADMIN_SETTABLE: OrderStatus[] = ['processing', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'rto'];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

// Customer may cancel before the parcel is handed to the courier.
export const CUSTOMER_CANCELLABLE: OrderStatus[] = ['placed', 'payment_confirmed', 'cod_confirmed', 'processing', 'payment_failed'];

// Orders that still hold reserved stock and count towards sales.
export const LIVE_ORDER_STATUSES: OrderStatus[] = [
  'payment_confirmed', 'cod_confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered',
];

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  requested: 'Requested',
  approved: 'Approved',
  rejected: 'Rejected',
  picked_up: 'Picked up',
  received: 'Received at warehouse',
  refunded: 'Refunded',
};

// Map Shiprocket tracking status text to our order status. Unknown values are ignored.
// A courier-side cancellation only cancels the shipment, never the customer's order.
export function mapShiprocketStatus(raw: string): OrderStatus | null {
  const s = raw.trim().toUpperCase();
  if (s.startsWith('RTO')) return 'rto';
  if (s === 'OUT FOR DELIVERY') return 'out_for_delivery';
  if (s === 'DELIVERED') return 'delivered';
  if (s === 'PICKED UP' || s === 'SHIPPED' || s.startsWith('IN TRANSIT') || s.includes('DESTINATION HUB')) return 'shipped';
  return null;
}

// Courier statuses that need someone to act (failed delivery, lost, damaged, pickup problem).
export function shiprocketException(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  if (s.startsWith('UNDELIVERED')) return 'Delivery attempt failed — contact the customer and re-attempt or approve RTO in Shiprocket (NDR).';
  if (['LOST', 'DAMAGED', 'DESTROYED'].includes(s)) return `Courier reports the parcel ${s.toLowerCase()} — raise a claim in Shiprocket and refund or reship.`;
  if (s.includes('PICKUP EXCEPTION') || s.includes('PICKUP ERROR')) return 'Courier could not pick up the parcel — reschedule the pickup.';
  return null;
}

// Shipment statuses after which no more tracking updates are expected.
export const SHIPMENT_TERMINAL = ['DELIVERED', 'RTO DELIVERED', 'CANCELED', 'CANCELLED', 'LOST', 'DESTROYED'];
