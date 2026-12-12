import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isFirebaseClientConfigured } from '../lib/firebase';
import { getUserProfile } from '../services/userService';
import { resolveEffectiveClientRole } from '../services/authService';
import type { UserProfile, UserRole } from '../types/domain';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  effectiveRole: UserRole;
  authReady: boolean;
  profileLoading: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  effectiveRole: 'MEMBER',
  authReady: false,
  profileLoading: false,
  profileError: null,
  refreshProfile: async () => {},
  getIdToken: async () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfileForUser = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    try {
      const fetched = await getUserProfile(firebaseUser.uid);
      setProfile(fetched);
    } catch (err) {
      setProfileError(
        err instanceof Error
          ? 'Unable to load member profile from Firestore.'
          : 'Unable to load member profile.'
      );
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseClientConfigured() || !auth) {
      setUser(null);
      setProfile(null);
      setProfileError(
        'Authentication is unavailable because Firebase client configuration is missing or invalid for this environment.'
      );
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      void loadProfileForUser(firebaseUser);
    });

    return () => unsubscribe();
  }, [loadProfileForUser]);

  const refreshProfile = useCallback(async () => {
    if (auth?.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
      await loadProfileForUser(auth.currentUser);
    }
  }, [loadProfileForUser]);

  const getIdToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    if (!auth?.currentUser) return null;
    return auth.currentUser.getIdToken(forceRefresh);
  }, []);

  const effectiveRole = resolveEffectiveClientRole(profile, user, profileError);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        effectiveRole,
        authReady,
        profileLoading,
        profileError,
        refreshProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}) {
  const { user, effectiveRole, authReady, profileLoading } = useAuth();

  if (!authReady || profileLoading) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-20 text-center">
        <p className="text-sm text-[#526174]">Verifying authentication session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/portal" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(effectiveRole)) {
    return (
      <div className="max-w-[720px] mx-auto px-6 py-20 space-y-4">
        <p className="font-mono text-xs text-[#C64747]">ACCESS RESTRICTED</p>
        <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
          Insufficient Account Privileges
        </h1>
        <p className="text-sm text-[#526174] leading-relaxed">
          Your current account role ({effectiveRole}) is not authorized to access this workspace.
          All administrative and publishing actions are enforced on the server and in Firestore
          security rules.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
