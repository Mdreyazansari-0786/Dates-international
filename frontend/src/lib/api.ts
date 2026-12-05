// Typed client for the callable Cloud Functions. All money values are paise.

/** Callable function, loading the Firebase SDK the first time any function is called. */
function callable<Req = unknown, Res = unknown>(name: string) {
  return async (data?: Req): Promise<Res> => {
    const fb = await import('./firebase');
    return fb.callable<Req, Res>(name)(data);
  };
}
import type { Address, CartItem, OrderPricing, PaymentMethod, ShippingMethod } from '@shared';

export interface Serviceability {
  configured: boolean;
  serviceable: boolean | null;
  express: boolean;
  fastestDays: number | null;
  codAvailable?: boolean;
  couriers: { name: string; etdDays: number | null; etd: string | null }[];
  message: string | null;
}
export interface Quote { pricing: OrderPricing; couponError: string | null; stockIssues: { variantId: string; available: number }[]; codAllowed: boolean }
export interface CreateOrderInput {
  items: CartItem[]; address: Address; email: string; phone: string; shippingMethod: ShippingMethod;
  paymentMethod: PaymentMethod; couponCode?: string | null; idempotencyKey: string;
}
export interface RazorpayHandoff { keyId: string; orderId: string; amount: number; currency: 'INR' }
export interface CreateOrderResult {
  orderId: string; orderNumber: string; total: number; paymentMethod: PaymentMethod; duplicate?: boolean;
  razorpay?: RazorpayHandoff; prefill?: { name: string; email: string; contact: string };
}
export interface ChatReply {
  text: string;
  products?: { slug: string; name: string; price: number; image: string; sizes: string[] }[];
  orders?: { id: string; orderNumber: string; status: string; label: string }[];
  actions?: { label: string; value: string }[];
}

export const api = {
  ensureProfile: callable<{ name?: string; marketingConsent?: boolean }, { created: boolean }>('ensureProfile'),
  checkServiceability: callable<{ pincode: string; cod?: boolean; units?: number }, Serviceability>('checkServiceability'),
  validateCoupon: callable<{ code: string; items: CartItem[] }, { code: string; discount: number; description: string }>('validateCoupon'),
  quoteOrder: callable<{ items: CartItem[]; couponCode?: string | null; shippingMethod: ShippingMethod; paymentMethod: PaymentMethod }, Quote>('quoteOrder'),
  createOrder: callable<CreateOrderInput, CreateOrderResult>('createOrder'),
  retryPayment: callable<{ orderId: string }, CreateOrderResult>('retryPayment'),
  verifyPayment: callable<{ orderId: string; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }, { ok: boolean; orderId: string; orderNumber: string }>('verifyPayment'),
  cancelMyOrder: callable<{ orderId: string; reason?: string }, { ok: boolean }>('cancelMyOrder'),
  requestReturn: callable<{ orderId: string; items: { variantId: string; qty: number }[]; reason: string; comment?: string }, { returnId: string }>('requestReturn'),
  submitReview: callable<{ productId: string; rating: number; title: string; body: string }, { ok: boolean; verifiedPurchase: boolean; status: string }>('submitReview'),
  subscribeNewsletter: callable<{ email: string; consent: true }, { ok: boolean }>('subscribeNewsletter'),
  contactSupport: callable<{ name: string; email: string; orderNumber?: string; message: string; transcript?: { from: 'user' | 'bot'; text: string }[] }, { ok: boolean; ticketId: string; reference: string }>('contactSupport'),
  supportChat: callable<{ message: string }, ChatReply>('supportChat'),
};
