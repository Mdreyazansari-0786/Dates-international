import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from './Auth';
import type { CartItem } from '@shared';

const LOCAL = 'dates.cart';
const MAX_QTY = 10;

interface CartState {
  items: CartItem[];
  count: number;
  ready: boolean;
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
  add: (item: CartItem) => void;
  setQty: (variantId: string, qty: number) => void;
  swapVariant: (fromVariantId: string, toVariantId: string) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  couponCode: string | null;
  setCouponCode: (c: string | null) => void;
}

const Ctx = createContext<CartState | null>(null);

const readLocal = (): CartItem[] => {
  try { return (JSON.parse(localStorage.getItem(LOCAL) || '[]') as CartItem[]).filter((i) => i.productId && i.variantId && i.qty > 0); } catch { return []; }
};

function merge(a: CartItem[], b: CartItem[]): CartItem[] {
  const m = new Map<string, CartItem>();
  for (const i of [...a, ...b]) {
    const prev = m.get(i.variantId);
    m.set(i.variantId, { ...i, qty: Math.min(MAX_QTY, (prev?.qty ?? 0) + i.qty) });
  }
  return [...m.values()].slice(0, 30);
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>(readLocal);
  const [ready, setReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [couponCode, setCouponCodeState] = useState<string | null>(() => sessionStorage.getItem('dates.coupon'));
  const remoteRef = useRef<ReturnType<typeof doc> | null>(null);
  const skipNextSnapshot = useRef(false);

  // Signed-in: Firestore is the source of truth; merge the guest bag in once at sign-in.
  useEffect(() => {
    if (!user) { remoteRef.current = null; setReady(true); return; }
    const ref = doc(db, 'carts', user.uid);
    remoteRef.current = ref;
    let first = true;
    const unsub = onSnapshot(ref, (s) => {
      const remote = ((s.data()?.items as CartItem[]) ?? []).filter((i) => i.qty > 0);
      if (first) {
        first = false;
        const guest = readLocal();
        if (guest.length) {
          const merged = merge(remote, guest);
          localStorage.removeItem(LOCAL);
          setItems(merged);
          void setDoc(ref, { items: merged, updatedAt: Date.now() }, { merge: true }).catch(() => {});
          setReady(true);
          return;
        }
      }
      if (skipNextSnapshot.current && s.metadata.hasPendingWrites) return;
      skipNextSnapshot.current = false;
      setItems(remote);
      setReady(true);
    }, () => setReady(true));
    return unsub;
  }, [user]);

  const persist = useCallback((next: CartItem[]) => {
    setItems(next);
    if (remoteRef.current) {
      skipNextSnapshot.current = true;
      void setDoc(remoteRef.current, { items: next, updatedAt: Date.now() }, { merge: true }).catch(() => localStorage.setItem(LOCAL, JSON.stringify(next)));
    } else {
      localStorage.setItem(LOCAL, JSON.stringify(next));
    }
  }, []);

  const value = useMemo<CartState>(() => ({
    items,
    count: items.reduce((s, i) => s + i.qty, 0),
    ready,
    drawerOpen,
    setDrawerOpen,
    add: (item) => persist(merge(items, [item])),
    setQty: (variantId, qty) => persist(qty <= 0 ? items.filter((i) => i.variantId !== variantId) : items.map((i) => (i.variantId === variantId ? { ...i, qty: Math.min(MAX_QTY, qty) } : i))),
    swapVariant: (from, to) => {
      const cur = items.find((i) => i.variantId === from);
      if (!cur || from === to) return;
      persist(merge(items.filter((i) => i.variantId !== from), [{ ...cur, variantId: to }]));
    },
    remove: (variantId) => persist(items.filter((i) => i.variantId !== variantId)),
    clear: () => persist([]),
    couponCode,
    setCouponCode: (c) => {
      setCouponCodeState(c);
      if (c) sessionStorage.setItem('dates.coupon', c); else sessionStorage.removeItem('dates.coupon');
    },
  }), [items, ready, drawerOpen, persist, couponCode]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart outside CartProvider');
  return c;
}
