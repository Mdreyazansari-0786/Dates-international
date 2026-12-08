import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DocumentReference, Firestore } from 'firebase/firestore';
import { likelySignedIn, loadFirebase } from '@/lib/session';
import { useAuth } from './Auth';
import type { CartItem } from '@shared';

const LOCAL = 'dates.cart'; // guest bag
const GUEST_ID = 'dates.cart.guestId'; // identifies one guest bag, so it is merged into an account only once
const MIRROR = (uid: string) => `dates.cart.u.${uid}`; // last server-confirmed bag of a signed-in customer
const QUEUE = (uid: string) => `dates.cart.q.${uid}`; // changes made before the saved bag finished loading
const SENT = (uid: string) => `dates.cart.sent.${uid}`; // this tab's changes sent to the server, not yet confirmed (sessionStorage)
const MAX_QTY = 10;
const MAX_LINES = 30;
/** How long to wait for the server to confirm the saved bag before showing "couldn't load, try again". */
export const CART_LOAD_TIMEOUT_MS = 12_000;

/**
 * loading: the signed-in customer's saved bag has not been confirmed by the server yet (or sign-in is still resolving).
 * ready:   `items` is the confirmed bag (or the guest bag).
 * error:   the saved bag could not be loaded or saved; `retry()` tries again. Checkout is blocked in both
 *          loading and error, so a slow or failed connection is never mistaken for an empty bag.
 */
export type CartStatus = 'loading' | 'ready' | 'error';

type Op =
  | { t: 'add'; item: CartItem }
  | { t: 'qty'; variantId: string; qty: number }
  | { t: 'swap'; from: string; to: string }
  | { t: 'remove'; variantId: string }
  | { t: 'clear' };

interface CartState {
  items: CartItem[];
  count: number;
  status: CartStatus;
  /** Shorthand for status === 'ready'. */
  ready: boolean;
  retry: () => void;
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

const clean = (list: unknown): CartItem[] =>
  Array.isArray(list) ? (list as CartItem[]).filter((i) => i && i.productId && i.variantId && i.qty > 0) : [];
const readJSON = <T,>(key: string, fallback: T): T => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
};
const writeJSON = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const drop = (key: string) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };
const readGuest = () => clean(readJSON(LOCAL, []));

/** Combine bags line by line (same variant → quantities add up, capped), so nothing is ever listed twice. */
export function merge(a: CartItem[], b: CartItem[]): CartItem[] {
  const m = new Map<string, CartItem>();
  for (const i of [...a, ...b]) {
    const prev = m.get(i.variantId);
    m.set(i.variantId, { productId: i.productId, variantId: i.variantId, qty: Math.min(MAX_QTY, (prev?.qty ?? 0) + i.qty) });
  }
  return [...m.values()].slice(0, MAX_LINES);
}

function apply(items: CartItem[], op: Op): CartItem[] {
  switch (op.t) {
    case 'add': return merge(items, [op.item]);
    case 'qty': return op.qty <= 0 ? items.filter((i) => i.variantId !== op.variantId) : items.map((i) => (i.variantId === op.variantId ? { ...i, qty: Math.min(MAX_QTY, op.qty) } : i));
    case 'swap': {
      const cur = items.find((i) => i.variantId === op.from);
      if (!cur || op.from === op.to) return items;
      return merge(items.filter((i) => i.variantId !== op.from), [{ ...cur, variantId: op.to }]);
    }
    case 'remove': return items.filter((i) => i.variantId !== op.variantId);
    case 'clear': return [];
  }
}
const applyAll = (items: CartItem[], ops: Op[]) => ops.reduce(apply, items);

const newGuestId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** A change written to the saved bag, with the `updatedAt` stamp that write gave the bag (unique within this tab). */
type Sent = { at: number; op: Op };
const readSent = (uid: string): Sent[] => {
  try { const v = JSON.parse(sessionStorage.getItem(SENT(uid)) ?? '[]'); return Array.isArray(v) ? (v as Sent[]) : []; } catch { return []; }
};
const writeSent = (uid: string, list: Sent[]) => {
  try { if (list.length) sessionStorage.setItem(SENT(uid), JSON.stringify(list)); else sessionStorage.removeItem(SENT(uid)); } catch { /* ignore */ }
};

/**
 * Changes this tab sent that never reached the server, because the page was reloaded or closed while they were being
 * saved (the bag's Firestore cache lives in memory, so a pending write dies with the page). Each write stamps the bag
 * with its own `updatedAt`, so the saved stamp shows which of them arrived: those after it are replayed. If another
 * device wrote in between, it cannot be told apart, and nothing is replayed rather than count a change twice.
 */
export function unsaved(sent: Sent[], savedAt: unknown): Op[] {
  if (!sent.length) return [];
  const at = typeof savedAt === 'number' ? savedAt : 0;
  const i = sent.findIndex((s) => s.at === at);
  if (i >= 0) return sent.slice(i + 1).map((s) => s.op);
  return at < sent[0].at ? sent.map((s) => s.op) : [];
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid ?? null;
  // A browser that has never signed in shows its own (guest) bag at once; the sign-in SDK loads later
  // (lib/session.ts). Anyone who has signed in here before waits for it, so their saved bag is never shown as empty.
  const authResolved = !authLoading || !!uid || !likelySignedIn;

  const [items, setItems] = useState<CartItem[]>(readGuest);
  const itemsRef = useRef(items);
  const show = useCallback((next: CartItem[]) => { itemsRef.current = next; setItems(next); }, []);
  const [status, setStatus] = useState<CartStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [couponCode, setCouponCodeState] = useState<string | null>(() => sessionStorage.getItem('dates.coupon'));

  // The bag as the server last confirmed it, and changes not yet written to it.
  const confirmed = useRef<CartItem[] | null>(null);
  const queue = useRef<Op[]>([]);
  const remoteRef = useRef<DocumentReference | null>(null);
  // The full Firebase SDK, loaded lazily (lib/session.ts) the first time a signed-in bag is needed.
  const sdk = useRef<{ db: Firestore; F: typeof import('firebase/firestore') } | null>(null);
  const uidRef = useRef<string | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const prevUid = useRef<string | null>(null);
  const lastStamp = useRef(0);

  // Guest: the bag lives in this browser. Signed in: Firestore is the source of truth.
  useEffect(() => {
    if (!authResolved) return;
    if (prevUid.current && prevUid.current !== uid) { drop(MIRROR(prevUid.current)); writeSent(prevUid.current, []); } // signed out: forget the old account's copy
    prevUid.current = uid;
    uidRef.current = uid;

    if (!uid) {
      remoteRef.current = null;
      confirmed.current = null;
      queue.current = [];
      const guest = readGuest();
      if (JSON.stringify(guest) !== JSON.stringify(itemsRef.current)) show(guest);
      setStatus('ready');
      return;
    }

    remoteRef.current = null;
    confirmed.current = null;
    const saved = readJSON<unknown>(QUEUE(uid), []);
    queue.current = Array.isArray(saved) ? (saved as Op[]) : [];
    // While loading, show the last confirmed copy plus any guest items so the bag never looks empty by mistake.
    show(applyAll(merge(clean(readJSON(MIRROR(uid), [])), readGuest()), queue.current));
    setStatus('loading');

    let alive = true;
    let starting = false;
    let unsub = () => {};
    const timer = window.setTimeout(() => { if (alive && !confirmed.current) setStatus('error'); }, CART_LOAD_TIMEOUT_MS);

    void Promise.all([loadFirebase(), import('firebase/firestore')]).then(([{ db }, F]) => {
      if (!alive) return;
      sdk.current = { db, F };
      const { doc, onSnapshot, runTransaction } = F;
      const ref = doc(db, 'carts', uid);
      remoteRef.current = ref;

      const finishFirstLoad = async (remote: CartItem[]) => {
        const guest = readGuest();
        let guestId: string | null = null;
        if (guest.length) {
          guestId = localStorage.getItem(GUEST_ID);
          if (!guestId) { guestId = newGuestId(); try { localStorage.setItem(GUEST_ID, guestId); } catch { /* ignore */ } }
        }
        const ops = [...queue.current];
        const sent = readSent(uid);
        if (!guest.length && !ops.length && !sent.length) return remote;
          // One transaction: re-read the saved bag, add the guest bag unless this exact bag was merged before
          // (another tab, or a merge whose local clean-up never ran), then replay changes the server never received
          // and changes made while loading.
          const next = await runTransaction(db, async (tx) => {
            const snap = await tx.get(ref);
            const data = snap.data() ?? {};
            const already: string[] = Array.isArray(data.mergedGuests) ? data.mergedGuests : [];
            const addGuest = Boolean(guestId && !already.includes(guestId));
            const replay = [...unsaved(sent, data.updatedAt), ...ops];
            let bag = clean(data.items);
            if (!addGuest && !replay.length) return bag; // nothing to change: no write
            if (addGuest) bag = merge(bag, guest);
            bag = applyAll(bag, replay);
            tx.set(ref, {
              items: bag,
              updatedAt: Date.now(),
              ...(guestId ? { mergedGuests: [...already.filter((g) => g !== guestId), guestId].slice(-20) } : {}),
            }, { merge: true });
            return bag;
          });
          drop(LOCAL); drop(GUEST_ID);
          writeSent(uid, readSent(uid).slice(sent.length));
          queue.current = queue.current.slice(ops.length);
          writeJSON(QUEUE(uid), queue.current);
          return next;
      };

      unsub = onSnapshot(ref, { includeMetadataChanges: true }, (s) => {
        if (!alive) return;
        const remote = clean(s.data()?.items);
        if (!confirmed.current) {
          // A cache-only snapshot (offline, or before the server answered) is not the saved bag: keep waiting.
          if (s.metadata.fromCache || starting) return;
          starting = true;
          finishFirstLoad(remote).then((next) => {
            if (!alive) return;
            window.clearTimeout(timer);
            confirmed.current = next;
            writeJSON(MIRROR(uid), next);
            show(applyAll(next, queue.current));
            setStatus('ready');
          }, () => { starting = false; if (alive) setStatus('error'); });
          return;
        }
        // After the first confirmed load, follow the server (and our own pending writes) as usual.
        confirmed.current = remote;
        if (!s.metadata.fromCache) writeJSON(MIRROR(uid), remote);
        show(applyAll(remote, queue.current));
        if (statusRef.current === 'error' && !queue.current.length) setStatus('ready');
    }, () => { if (alive) setStatus('error'); });
    }, () => { if (alive) setStatus('error'); });

    return () => { alive = false; window.clearTimeout(timer); unsub(); };
  }, [uid, authResolved, attempt, show]);

  const change = useCallback((op: Op) => {
    const next = apply(itemsRef.current, op);
    show(next);
    const userId = uidRef.current;
    if (!userId) {
      // Guest bag: keep it in this browser, tagged so it can only ever be merged into an account once.
      try { if (!localStorage.getItem(GUEST_ID)) localStorage.setItem(GUEST_ID, newGuestId()); } catch { /* ignore */ }
      writeJSON(LOCAL, next);
      return;
    }
    const enqueue = () => { queue.current = [...queue.current, op]; writeJSON(QUEUE(userId), queue.current); };
    const ref = remoteRef.current;
    if (statusRef.current !== 'ready' || !confirmed.current || !ref || !sdk.current) {
      // Saved bag not confirmed yet: remember the change and replay it on top of the saved bag once it loads.
      enqueue();
      return;
    }
    const base = apply(confirmed.current, op);
    confirmed.current = base;
    // Remember the change until the server confirms it, so a reload in the meantime can replay it (see `unsaved`).
    const at = Math.max(Date.now(), lastStamp.current + 1);
    lastStamp.current = at;
    writeSent(userId, [...readSent(userId), { at, op }]);
    const settled = () => writeSent(userId, readSent(userId).filter((x) => x.at !== at));
    void sdk.current.F.setDoc(ref, { items: base, updatedAt: at }, { merge: true }).then(settled, () => {
      settled();
      // Not saved. Never fall back to the guest bag (it would later merge back in as duplicates):
      // keep the change queued and ask the customer to retry.
      if (remoteRef.current !== ref) return;
      enqueue();
      setStatus('error');
    });
  }, [show]);

  const retry = useCallback(() => {
    setStatus('loading');
    // Restarting the connection skips Firestore's growing reconnect delay, so "Try again" really tries now.
    const s = sdk.current;
    if (!s) { setAttempt((n) => n + 1); return; }
    void s.F.disableNetwork(s.db).then(() => s.F.enableNetwork(s.db)).catch(() => {}).finally(() => setAttempt((n) => n + 1));
  }, []);

  const value = useMemo<CartState>(() => ({
    items,
    count: items.reduce((s, i) => s + i.qty, 0),
    status,
    ready: status === 'ready',
    retry,
    drawerOpen,
    setDrawerOpen,
    add: (item) => change({ t: 'add', item }),
    setQty: (variantId, qty) => change({ t: 'qty', variantId, qty }),
    swapVariant: (from, to) => change({ t: 'swap', from, to }),
    remove: (variantId) => change({ t: 'remove', variantId }),
    clear: () => change({ t: 'clear' }),
    couponCode,
    setCouponCode: (c) => {
      setCouponCodeState(c);
      if (c) sessionStorage.setItem('dates.coupon', c); else sessionStorage.removeItem('dates.coupon');
    },
  }), [items, status, retry, drawerOpen, change, couponCode]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart outside CartProvider');
  return c;
}
