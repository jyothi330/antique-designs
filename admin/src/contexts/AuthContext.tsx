import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { onAuthChange, logOut, consumeLoginPending } from '../lib/auth';
import { setAuditActor, logActivity } from '../lib/audit';
import { touchLastLogin } from '../lib/users';
import { hasPermission } from '../lib/permissions';
import type { PermissionKey, UserProfile } from '../types';

// ─────────────────────────────────────────────────────────────────────────────
// Context shape
// ─────────────────────────────────────────────────────────────────────────────

interface AuthContextValue {
  /** Firebase Auth user — null when signed out */
  firebaseUser: User | null;
  /** Firestore profile (name, role, active, permissions) — live, null until loaded */
  profile: UserProfile | null;
  /** True while the initial auth state is being determined */
  loading: boolean;
  /** True if signed in, profile loaded, and account is active */
  isAuthenticated: boolean;
  /** True for an active owner / admin */
  isOwner: boolean;
  /** True after the owner disabled this account (user has been signed out) */
  deactivated: boolean;
  /** Dismiss the deactivated notice and return to the login screen */
  clearDeactivated: () => void;
  /** Does the signed-in user hold this permission? Owner = always yes. */
  can: (key: PermissionKey) => boolean;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser:     null,
  profile:          null,
  loading:          true,
  isAuthenticated:  false,
  isOwner:          false,
  deactivated:      false,
  clearDeactivated: () => undefined,
  can:              () => false,
});

// ─────────────────────────────────────────────────────────────────────────────
// Provider
// ─────────────────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile,      setProfile]      = useState<UserProfile | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [deactivated,  setDeactivated]  = useState(false);
  const loginHandled = useRef(false);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthChange((user) => {
      unsubProfile?.();
      unsubProfile = null;
      setFirebaseUser(user);
      loginHandled.current = false;

      if (!user) {
        setProfile(null);
        setAuditActor(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      // Live subscription: an owner disabling this account is seen within a second
      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (!snap.exists()) {
            setProfile(null);
            setAuditActor(null);
            setLoading(false);
            return;
          }
          const p = { ...(snap.data() as UserProfile), uid: snap.id };

          if (p.active !== true) {
            // Disabled: drop the session and show the deactivated notice
            setDeactivated(true);
            setProfile(null);
            setAuditActor(null);
            void logOut();
            setLoading(false);
            return;
          }

          setDeactivated(false);
          setProfile(p);
          setAuditActor({ uid: p.uid, name: p.name, email: p.email });

          // Record last login + audit entry once per explicit sign-in
          if (!loginHandled.current && consumeLoginPending()) {
            loginHandled.current = true;
            void touchLastLogin(p.uid).catch(() => undefined);
            void logActivity('login', '', { uid: p.uid, name: p.name, email: p.email });
          }
          setLoading(false);
        },
        () => {
          // Permission denied / offline — treat as no profile
          setProfile(null);
          setAuditActor(null);
          setLoading(false);
        },
      );
    });

    return () => {
      unsubProfile?.();
      unsubAuth();
    };
  }, []);

  const isAuthenticated = !!firebaseUser && !!profile && profile.active === true;
  const isOwner = isAuthenticated && profile!.role === 'owner';
  const can = useCallback((key: PermissionKey) => hasPermission(profile, key), [profile]);
  const clearDeactivated = useCallback(() => setDeactivated(false), []);

  return (
    <AuthContext.Provider
      value={{ firebaseUser, profile, loading, isAuthenticated, isOwner, deactivated, clearDeactivated, can }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────────────────────

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
