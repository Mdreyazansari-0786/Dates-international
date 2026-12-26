import { callable } from '@/lib/firebase';

const invoicePdf = callable<{ orderId: string }, { filename: string; pdf: string }>('invoicePdf');

/** Downloads the order's issued tax invoice as the server-made PDF (the same file the invoice email carries). */
export async function downloadInvoicePdf(orderId: string) {
  const { filename, pdf } = await invoicePdf({ orderId });
  const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
