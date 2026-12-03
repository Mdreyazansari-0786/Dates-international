import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut as fbSignOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { api } from '@/lib/api';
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

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    setUser(u);
    await readClaims(u).catch(() => setClaims({}));
    if (!u) { setProfile(null); setLoading(false); }
  }), []);

  useEffect(() => {
    if (!user) return;
    let ensured = false;
    return onSnapshot(doc(db, 'users', user.uid), (s) => {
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
  }, [user]);

  const value: AuthState = {
    user, profile, loading,
    isAdmin: claims.admin === true, isOwner: claims.owner === true,
    signOut: () => fbSignOut(auth),
    refreshClaims: () => readClaims(auth.currentUser, true),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
