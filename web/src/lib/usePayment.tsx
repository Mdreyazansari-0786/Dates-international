import { useCallback, useRef, useState } from 'react';
import { formatINR } from '@shared';
import { api, type CreateOrderResult } from './api';
import { errorMessage } from './firebase';
import { isEmulatorGateway, payWithRazorpay, simulateEmulatorPayment, type PayResult } from './razorpay';
import { Modal } from '@/components/Modal';

export type PaymentOutcome = { status: 'paid'; orderId: string } | { status: 'failed' | 'dismissed'; orderId: string; error?: string };

/** Runs the online-payment step for a server-created order and verifies it server-side. */
export function usePayment() {
  const [sim, setSim] = useState<CreateOrderResult | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((r: PayResult) => void) | null>(null);

  const run = useCallback(async (order: CreateOrderResult): Promise<PaymentOutcome> => {
    const h = order.razorpay;
    if (!h) return { status: 'failed', orderId: order.orderId, error: 'Payment could not be started.' };
    let result: PayResult;
    try {
      if (isEmulatorGateway(h)) {
        setSim(order);
        result = await new Promise<PayResult>((r) => { resolver.current = r; });
        setSim(null);
      } else {
        result = await payWithRazorpay(h, { orderNumber: order.orderNumber, prefill: order.prefill });
      }
    } catch (e) {
      return { status: 'failed', orderId: order.orderId, error: errorMessage(e) };
    }
    if (result.status !== 'success') return { status: result.status, orderId: order.orderId, error: result.status === 'failed' ? result.error : undefined };
    try {
      await api.verifyPayment({ orderId: order.orderId, ...result.response });
      return { status: 'paid', orderId: order.orderId };
    } catch (e) {
      // The webhook may still confirm a genuine payment; the order page shows the live status.
      return { status: 'failed', orderId: order.orderId, error: errorMessage(e) };
    }
  }, []);

  const finish = async (outcome: 'success' | 'failure' | 'dismiss') => {
    if (!sim?.razorpay) return;
    if (outcome === 'dismiss') { resolver.current?.({ status: 'dismissed' }); return; }
    setBusy(true);
    try { resolver.current?.(await simulateEmulatorPayment(sim.razorpay, outcome)); }
    catch { resolver.current?.({ status: 'failed', error: 'Local payment simulator is not running (npm run mocks).' }); }
    finally { setBusy(false); }
  };

  const dialog = (
    <Modal open={Boolean(sim)} onClose={() => void finish('dismiss')} title="Local payment simulator">
      <div className="space-y-5 p-6 text-[14px]">
        <p className="bg-champagne/30 p-3 text-[13px]"><strong>Development only.</strong> You are running against the Firebase emulators, so no real Razorpay checkout opens. This stands in for the customer completing payment. The result is still verified by the server (signature + gateway lookup) exactly as in production.</p>
        <p>Order <strong>{sim?.orderNumber}</strong> · {sim ? formatINR(sim.total) : ''}</p>
        <div className="grid gap-2">
          <button type="button" className="btn-dark" disabled={busy} onClick={() => void finish('success')}>Simulate successful payment</button>
          <button type="button" className="btn-outline" disabled={busy} onClick={() => void finish('failure')}>Simulate failed payment</button>
          <button type="button" className="text-[13px] link" disabled={busy} onClick={() => void finish('dismiss')}>Close without paying</button>
        </div>
      </div>
    </Modal>
  );
  return { run, dialog };
}
