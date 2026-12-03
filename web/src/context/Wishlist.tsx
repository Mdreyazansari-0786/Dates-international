import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from './Auth';
import { track } from '@/lib/analytics';

const LOCAL = 'dates.wishlist';
interface WishlistState { ids: string[]; has: (id: string) => boolean; toggle: (id: string) => boolean; remove: (id: string) => void }
const Ctx = createContext<WishlistState>({ ids: [], has: () => false, toggle: () => false, remove: () => {} });

const readLocal = (): string[] => { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; } };

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [ids, setIds] = useState<string[]>(readLocal);
  const refDoc = useRef<ReturnType<typeof doc> | null>(null);

  useEffect(() => {
    if (!user) { refDoc.current = null; setIds(readLocal()); return; }
    const ref = doc(db, 'wishlists', user.uid);
    refDoc.current = ref;
    let first = true;
    return onSnapshot(ref, (s) => {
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
  }, [user]);

  const value = useMemo<WishlistState>(() => {
    const save = (next: string[]) => {
      setIds(next);
      if (refDoc.current) void setDoc(refDoc.current, { productIds: next, updatedAt: Date.now() });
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
