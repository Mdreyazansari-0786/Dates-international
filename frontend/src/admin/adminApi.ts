import { callable } from '@/lib/firebase';
import type { OrderStatus } from '@shared';

export interface DashboardData {
  totals: { orders: number; pending: number; delivered: number; cancelled: number; products: number; todaySales: number; todayOrders: number; sales30: number };
  lowStock: { id: string; productId: string; sku: string; size: string; colour: string; stock: number }[];
  recentOrders: { id: string; orderNumber: string; status: OrderStatus; total: number; paymentMethod: string; paymentStatus: string; name: string; createdAt: number }[];
  attention: { id: string; orderNumber: string; note: string }[];
  trend: { date: string; value: number }[];
}
export interface SalesReport {
  range: { from: number; to: number };
  summary: { orders: number; gross: number; discounts: number; refunds: number; refundsOnCancelled: number; cancelledValue: number; net: number; shippingAndFees: number; aov: number; prepaid: number; cod: number; cancelled: number; returned: number; unpaidOrFailed: number };
  byDay: { date: string; orders: number; gross: number; net: number }[];
  topProducts: { productId: string; name: string; units: number; revenue: number }[];
  topCategories: { categoryId: string; units: number; revenue: number }[];
}

export interface CourierQuote { courierId: number; name: string; rate: number; etdDays: number | null; etd: string | null; cod: boolean; recommended: boolean }
export interface ShippingQuote { parcel: { weightKg: number; lengthCm: number; breadthCm: number; heightCm: number }; couriers: CourierQuote[]; suggestedCourierId: number | null; warning: string | null }
export interface ShippingSetup { configured: boolean; pickup: { name: string; pincode: string }; locations: { name: string; pincode: string; city: string; state: string; active: boolean }[]; found: boolean; pinMatches: boolean; active?: boolean }

export interface MediaUse { type: 'product' | 'category' | 'settings'; id: string; label: string; field: string }
export interface MediaAudit {
  files: { path: string; size: number; contentType: string; updated: string | null; usedBy: MediaUse[] }[];
  inUse: { url: string; usedBy: MediaUse[]; stored: boolean }[];
  issues: { severity: 'error' | 'warning'; text: string; link: string }[];
}

export const adminApi = {
  dashboard: callable<void, DashboardData>('adminDashboard'),
  salesReport: callable<{ from: number; to: number }, SalesReport>('salesReport'),
  resolveAttention: callable<{ orderId: string; note: string }, { ok: boolean }>('adminResolveAttention'),
  mediaAudit: callable<void, MediaAudit>('adminMediaAudit'),
  mediaDelete: callable<{ paths: string[] }, { deleted: number }>('adminMediaDelete'),
  updateOrderStatus: callable<{ orderId: string; status: OrderStatus; note?: string }, { ok: boolean }>('adminUpdateOrderStatus'),
  adjustStock: callable<{ variantId: string; mode: 'set' | 'delta'; value: number; note?: string }, { stock: number }>('adminAdjustStock'),
  refund: callable<{ orderId: string; amount: number; returnId?: string | null; note?: string }, { ok: boolean; refundId: string }>('adminRefund'),
  createReturnPickup: callable<{ returnId: string }, { ok: boolean; awb: string; courierName: string }>('adminCreateReturnPickup'),
  updateReturn: callable<{ returnId: string; status: 'approved' | 'rejected' | 'picked_up' | 'received'; note?: string }, { ok: boolean }>('adminUpdateReturn'),
  createShipment: callable<{ orderId: string; courierId?: number | null; weightKg?: number | null; allowSlowerExpress?: boolean }, { ok: boolean; awb: string; courierName?: string; already?: boolean; warning?: string | null }>('adminCreateShipment'),
  shippingQuote: callable<{ orderId: string; weightKg?: number | null }, ShippingQuote>('adminShippingQuote'),
  shippingSetup: callable<void, ShippingSetup>('adminShippingSetup'),
  shipmentAction: callable<{ orderId: string; action: 'label' | 'manifest' | 'pickup' | 'track' | 'cancel' }, { url?: string; ok?: boolean; status?: string }>('adminShipmentAction'),
  releaseStock: callable<{ orderId: string }, { ok: boolean }>('adminReleaseStock'),
  sendInvoice: callable<{ orderId: string }, { status: 'sent' | 'failed' | 'skipped' | 'pending' | 'already'; to?: string; number?: string; error?: string }>('adminSendInvoice'),
  setAdminRole: callable<{ email: string; admin: boolean }, { ok: boolean }>('setAdminRole'),
};
