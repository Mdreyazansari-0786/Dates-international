import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { api } from '@/lib/api';
import { loadFirebase, rememberSession } from '@/lib/session';
import type { Address } from '@shared';

export interface Profile {
  name: string;
  email: string | null;
  phone: string | null;
  addresses: Address[];
  marketingConsent: boolean;
  createdAt?: number;
}

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  /** UI hint only. Every admin read/write is enforced by Firestore rules and Cloud Functions. */
  isAdmin: boolean;
  isOwner: boolean;
  signOut: () => Promise<void>;
  refreshClaims: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ user: null, profile: null, loading: true, isAdmin: false, isOwner: false, signOut: async () => {}, refreshClaims: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [claims, setClaims] = useState<{ admin?: boolean; owner?: boolean }>({});

  const readClaims = async (u: User | null, force = false) => {
    if (!u) return setClaims({});
    const r = await u.getIdTokenResult(force);
    setClaims({ admin: r.claims.admin === true, owner: r.claims.owner === true });
  };

  // The Firebase SDK is loaded lazily (lib/session.ts): `loading` stays true until it has said who is signed in.
  useEffect(() => {
    let alive = true;
    let unsub = () => {};
    void loadFirebase().then((fb) => Promise.all([fb, import('firebase/auth')])).then(([{ auth }, { onAuthStateChanged }]) => {
      if (!alive) return;
      unsub = onAuthStateChanged(auth, async (u) => {
        rememberSession(Boolean(u));
        setUser(u);
        await readClaims(u).catch(() => setClaims({}));
        if (!u) { setProfile(null); setLoading(false); }
      });
    });
    return () => { alive = false; unsub(); };
  }, []);

  useEffect(() => {
    if (!user) return;
    let ensured = false;
    let alive = true;
    let unsub = () => {};
    void Promise.all([loadFirebase(), import('firebase/firestore')]).then(([{ db }, { doc, onSnapshot }]) => {
      if (!alive) return;
      unsub = onSnapshot(doc(db, 'users', user.uid), (s) => {
        if (s.exists()) setProfile(s.data() as Profile);
        else if (!ensured) {
          ensured = true;
          // First sign-in: create the profile server-side (also sends the welcome email once).
          const pendingConsent = sessionStorage.getItem('dates.signupConsent') === 'true';
          const pendingName = sessionStorage.getItem('dates.signupName') || undefined;
          api.ensureProfile({ ...(pendingName ? { name: pendingName } : {}), marketingConsent: pendingConsent }).catch(() => {});
          sessionStorage.removeItem('dates.signupConsent');
          sessionStorage.removeItem('dates.signupName');
        }
        setLoading(false);
      }, () => setLoading(false));
    });
    return () => { alive = false; unsub(); };
  }, [user]);

  const isAdmin = claims.admin === true;
  const isOwner = claims.owner === true;
  // Memoised so components that use the account only re-render when it actually changes.
  const value = useMemo<AuthState>(() => ({
    user, profile, loading, isAdmin, isOwner,
    signOut: async () => {
      const [{ auth }, { signOut }] = await Promise.all([loadFirebase(), import('firebase/auth')]);
      await signOut(auth);
    },
    refreshClaims: async () => { const { auth } = await loadFirebase(); await readClaims(auth.currentUser, true); },
  }), [user, profile, loading, isAdmin, isOwner]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
