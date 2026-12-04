import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DocumentReference } from 'firebase/firestore';
import { loadFirebase } from '@/lib/session';
import { useAuth } from './Auth';
import { track } from '@/lib/analytics';

const LOCAL = 'dates.wishlist';
interface WishlistState { ids: string[]; has: (id: string) => boolean; toggle: (id: string) => boolean; remove: (id: string) => void }
const Ctx = createContext<WishlistState>({ ids: [], has: () => false, toggle: () => false, remove: () => {} });

const readLocal = (): string[] => { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; } };

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [ids, setIds] = useState<string[]>(readLocal);
  const refDoc = useRef<DocumentReference | null>(null);
  const fs = useRef<typeof import('firebase/firestore') | null>(null);

  useEffect(() => {
    if (!user) {
      refDoc.current = null;
      const local = readLocal();
      setIds((cur) => (cur.join() === local.join() ? cur : local)); // same list: keep it, so product cards do not re-render
      return;
    }
    let alive = true;
    let unsub = () => {};
    void Promise.all([loadFirebase(), import('firebase/firestore')]).then(([{ db }, F]) => {
      if (!alive) return;
      const { doc, onSnapshot, setDoc } = F;
      fs.current = F;
      const ref = doc(db, 'wishlists', user.uid);
      refDoc.current = ref;
      let first = true;
      unsub = onSnapshot(ref, (s) => {
        const remote = (s.data()?.productIds as string[]) ?? [];
        if (first) {
          first = false;
          const guest = readLocal();
          if (guest.length) {
            const merged = [...new Set([...remote, ...guest])].slice(0, 200);
            localStorage.removeItem(LOCAL);
            setIds(merged);
            void setDoc(ref, { productIds: merged, updatedAt: Date.now() });
            return;
          }
        }
        setIds(remote);
      }, () => {});
    });
    return () => { alive = false; unsub(); };
  }, [user]);

  const value = useMemo<WishlistState>(() => {
    const save = (next: string[]) => {
      setIds(next);
      if (refDoc.current && fs.current) void fs.current.setDoc(refDoc.current, { productIds: next, updatedAt: Date.now() });
      else localStorage.setItem(LOCAL, JSON.stringify(next));
    };
    return {
      ids,
      has: (id) => ids.includes(id),
      toggle: (id) => { const on = !ids.includes(id); save(on ? [id, ...ids] : ids.filter((x) => x !== id)); if (on) track('add_to_wishlist', { items: [{ item_id: id }] }); return on; },
      remove: (id) => save(ids.filter((x) => x !== id)),
    };
  }, [ids]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useWishlist = () => useContext(Ctx);
