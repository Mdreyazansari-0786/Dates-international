import { useEffect, useState } from 'react';
import { collection, doc, getDocs, limit, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { db, errorMessage } from '@/lib/firebase';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { AdminPage, btnGhost, inputCls } from './ui';

interface Ticket { id: string; name: string; email: string; orderNumber?: string; message: string; status: 'open' | 'closed'; transcript?: { from: string; text: string }[]; createdAt: number; adminNote?: string }

export default function Support() {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'closed'>('open');
  const [rows, setRows] = useState<Ticket[] | null>(null);
  const load = () => getDocs(query(collection(db, 'supportTickets'), where('status', '==', status), orderBy('createdAt', 'desc'), limit(100)))
    .then((s) => setRows(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ticket, 'id'>) })))).catch((e) => toast(errorMessage(e), 'error'));
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [status]);
  const setTicket = async (t: Ticket, data: Partial<Ticket>) => { await updateDoc(doc(db, 'supportTickets', t.id), { ...data, updatedAt: Date.now() }); await load(); };
  return (
    <AdminPage title="Support inbox" subtitle="Messages from the contact form and chatbot hand-offs. Reply from your email client.">
      <select className={`${inputCls} w-40`} value={status} onChange={(e) => setStatus(e.target.value as 'open' | 'closed')} aria-label="Status"><option value="open">Open</option><option value="closed">Closed</option></select>
      {rows?.length === 0 && <p className="text-smoke">No {status} tickets.</p>}
      <ul className="space-y-3">
        {rows?.map((t) => (
          <li key={t.id} className="border border-line bg-paper p-4 text-[14px]">
            <div className="flex flex-wrap justify-between gap-2"><p className="font-medium">{t.name} · <a className="link" href={`mailto:${t.email}?subject=${encodeURIComponent(`Re: your DATES enquiry${t.orderNumber ? ` (${t.orderNumber})` : ''}`)}`}>{t.email}</a>{t.orderNumber && <span className="text-smoke"> · {t.orderNumber}</span>}</p><span className="text-[12px] text-smoke">{formatDate(t.createdAt, true)}</span></div>
            <p className="mt-2 whitespace-pre-line">{t.message}</p>
            {t.transcript && t.transcript.length > 0 && <details className="mt-2 text-[12px] text-smoke"><summary className="cursor-pointer">Chat transcript ({t.transcript.length})</summary><ul className="mt-2 space-y-1">{t.transcript.map((m, i) => <li key={i}><b>{m.from}:</b> {m.text}</li>)}</ul></details>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input className="field h-9 w-80 text-[13px]" defaultValue={t.adminNote ?? ''} placeholder="Internal note" onBlur={(e) => e.target.value !== (t.adminNote ?? '') && void setTicket(t, { adminNote: e.target.value.slice(0, 500) })} aria-label="Internal note" />
              <button type="button" className={btnGhost} onClick={() => void setTicket(t, { status: t.status === 'open' ? 'closed' : 'open' })}>{t.status === 'open' ? 'Mark closed' : 'Reopen'}</button>
            </div>
          </li>
        ))}
      </ul>
    </AdminPage>
  );
}
