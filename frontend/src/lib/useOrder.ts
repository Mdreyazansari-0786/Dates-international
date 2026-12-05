import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import type { Order } from '@shared';
import { db } from './firebase';

/** Live order document (rules allow only the owner or an admin to read it). */
export function useOrder(orderId: string | undefined) {
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!orderId) return;
    return onSnapshot(doc(db, 'orders', orderId),
      (s) => setOrder(s.exists() ? ({ id: s.id, ...(s.data() as Omit<Order, 'id'>) } as Order) : null),
      () => { setOrder(null); setError('You do not have access to this order.'); });
  }, [orderId]);
  return { order, error };
}
