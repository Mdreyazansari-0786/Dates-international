import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { DEFAULT_INVOICE_SETTINGS, buildInvoice, type Invoice as InvoiceDoc } from '@shared';
import { useOrder } from '@/lib/useOrder';
import { PageLoader } from '@/components/Layout';
import { InvoiceView } from '@/components/InvoiceView';
import { useAuth } from '@/context/Auth';
import { useSite } from '@/context/Settings';
import { callable, errorMessage } from '@/lib/firebase';
import { downloadInvoicePdf } from '@/lib/invoicePdf';
import { Seo } from '@/components/Seo';

type IssueResult = { status: 'issued'; invoice: InvoiceDoc } | { status: 'pending'; missing: string[]; preview: InvoiceDoc | null };
const issueInvoice = callable<{ orderId: string }, IssueResult>('issueInvoice');

/** Statuses that never become a sale: no invoice (one already issued is still shown). */
const NO_INVOICE = ['placed', 'payment_failed', 'cancelled', 'rto'];

/**
 * The order's GST tax invoice: download the server-made PDF (the same file the invoice email carries), or print it
 * from the browser (print styles in index.css).
 * The server issues it the first time it is opened (issueInvoice) once the store's business details are complete and
 * confirmed; the invoice is then stored on the order and never changes. Until then customers see an order summary and
 * admins a draft with the missing details marked "Pending".
 */
export default function Invoice() {
  const { id } = useParams();
  const { order } = useOrder(id);
  const { isAdmin } = useAuth();
  const { settings } = useSite();
  const [result, setResult] = useState<IssueResult | null>(null);
  const [error, setError] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const eligible = !!order && (!!order.invoice || !NO_INVOICE.includes(order.status));
  useEffect(() => {
    if (!order || order.invoice || !eligible || result) return;
    let live = true;
    issueInvoice({ orderId: order.id }).then((r) => { if (live) setResult(r); }, (e) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [order, eligible, result]);

  const summary = useMemo(() => {
    if (!order) return null;
    try { return buildInvoice(order, DEFAULT_INVOICE_SETTINGS, { number: '', issuedAt: order.createdAt }); } catch { return null; }
  }, [order]);

  if (order === undefined) return <PageLoader />;
  if (!order) return <Shell><p className="py-16 text-center">Order not found.</p></Shell>;

  const issued = order.invoice ?? (result?.status === 'issued' ? result.invoice : null);
  const pending = result?.status === 'pending' ? result : null;

  let body;
  if (!eligible) body = <Note>An invoice is available once the order is confirmed.</Note>;
  else if (issued) body = <InvoiceView inv={issued} mode="issued" brandEmail={settings.supportEmail} />;
  else if (error) body = <Note tone="error">{error}</Note>;
  else if (pending?.preview) body = <InvoiceView inv={pending.preview} mode="draft" missing={pending.missing} brandEmail={settings.supportEmail} />;
  else if (pending && summary) body = <InvoiceView inv={summary} mode="summary" brandEmail={settings.supportEmail} />;
  else body = <PageLoader />;

  return (
    <Shell>
      <Seo title={`Invoice · ${order.orderNumber}`} noindex />
      <div className="no-print mx-auto mb-5 flex max-w-[1000px] flex-wrap items-center gap-3">
        {issued && (
          <button type="button" className="btn-dark btn-sm" disabled={pdfBusy} onClick={() => {
            setPdfBusy(true); setPdfError('');
            downloadInvoicePdf(order.id).catch((e) => setPdfError(errorMessage(e))).finally(() => setPdfBusy(false));
          }}>{pdfBusy ? 'Preparing PDF…' : 'Download PDF'}</button>
        )}
        <button type="button" className={issued ? 'btn-outline btn-sm' : 'btn-dark btn-sm'} onClick={() => window.print()} disabled={!issued && !pending}>Print</button>
        <Link to={`/account/orders/${order.id}`} className="btn-outline btn-sm">Back to order</Link>
        {isAdmin && <Link to={`/admin/orders/${order.id}`} className="btn-outline btn-sm">Open in admin</Link>}
        {pending && !pending.preview && <p className="text-[13px] text-smoke">Your tax invoice will be available here soon.</p>}
        {pdfError && <p role="alert" className="text-[13px] text-sale">{pdfError}</p>}
      </div>
      {body}
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="invoice-page min-h-screen bg-beige px-3 py-6 sm:px-6 sm:py-10 print:bg-paper print:p-0">{children}</main>;
}

function Note({ children, tone }: { children: ReactNode; tone?: 'error' }) {
  return <p role={tone === 'error' ? 'alert' : undefined} className={`mx-auto max-w-[1000px] rounded-xl border px-5 py-4 text-[14px] ${tone === 'error' ? 'border-sale/30 bg-sale/5 text-sale' : 'border-line bg-paper'}`}>{children}</p>;
}
