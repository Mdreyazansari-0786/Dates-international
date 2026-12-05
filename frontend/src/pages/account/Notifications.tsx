import { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { formatDate } from '@/lib/util';

interface Note { id: string; subject: string; channel: string; status: 'queued' | 'sent' | 'failed' | 'skipped'; createdAt: number; to?: string }
const STATUS: Record<Note['status'], string> = { queued: 'Sending', sent: 'Sent', failed: 'Not delivered', skipped: 'Not sent (email not configured)' };

/** Messages we have sent (or tried to send) about the customer's orders. Status reflects the provider's response. */
export default function Notifications() {
  const { user } = useAuth();
  const [notes, setNotes] = useState<Note[] | null>(null);
  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, 'notifications'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(50)))
      .then((s) => setNotes(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Note, 'id'>) }) as Note))).catch(() => setNotes([]));
  }, [user]);
  return (
    <div>
      <h1 className="display mb-8 text-4xl">Notifications</h1>
      {notes === null ? <div className="skeleton h-20" /> : notes.length === 0 ? <p className="text-smoke">No notifications yet.</p> : (
        <ul className="divide-y divide-line border-y border-line">
          {notes.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-[14px]">
              <div><p className="font-medium">{n.subject}</p><p className="text-[12px] text-smoke">{n.channel} · {formatDate(n.createdAt, true)}</p></div>
              <span className="text-[12px] text-smoke">{STATUS[n.status] ?? n.status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
