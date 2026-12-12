import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isFirebaseClientConfigured } from '../lib/firebase';
import {
  getUserProfile,
  isFirestorePermissionDenied,
  UserProfileAccessError,
  type ProfileErrorKind,
} from '../services/userService';
import { resolveEffectiveClientRole } from '../services/authService';
import type { UserProfile, UserRole } from '../types/domain';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  effectiveRole: UserRole;
  authReady: boolean;
  profileLoading: boolean;
  profileError: string | null;
  profileErrorKind: ProfileErrorKind | null;
  refreshError: string | null;
  refreshProfile: () => Promise<boolean>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  effectiveRole: 'MEMBER',
  authReady: false,
  profileLoading: false,
  profileError: null,
  profileErrorKind: null,
  refreshError: null,
  refreshProfile: async () => false,
  getIdToken: async () => null,
});

export async function reloadUserSessionWithFreshToken(
  currentUser: Pick<User, 'reload' | 'getIdToken'>,
  onReloaded: () => Promise<void>
): Promise<void> {
  await currentUser.reload();
  await currentUser.getIdToken(true);
  await onReloaded();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileErrorKind, setProfileErrorKind] = useState<ProfileErrorKind | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [, setSessionRevision] = useState(0);

  const loadProfileForUser = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setProfile(null);
      setProfileError(null);
      setProfileErrorKind(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    setProfileErrorKind(null);
    try {
      const fetched = await getUserProfile(firebaseUser.uid);
      setProfile(fetched);
    } catch (err) {
      if (err instanceof UserProfileAccessError) {
        setProfileErrorKind(err.kind);
        setProfileError(err.message);
      } else if (isFirestorePermissionDenied(err)) {
        setProfileErrorKind('permission_denied');
        setProfileError(
          'Access to your member profile was denied by Cloud Firestore security rules. Account verification may be pending or your account may currently be restricted.'
        );
      } else {
        setProfileErrorKind('fetch_failed');
        setProfileError(
          err instanceof Error
            ? 'Unable to load member profile from Firestore.'
            : 'Unable to load member profile.'
        );
      }
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseClientConfigured() || !auth) {
      setUser(null);
      setProfile(null);
      setProfileErrorKind('config_unavailable');
      setProfileError(
        'Authentication is unavailable because Firebase client configuration is missing or invalid for this environment.'
      );
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setRefreshError(null);
      setAuthReady(true);
      void loadProfileForUser(firebaseUser);
    });

    return () => unsubscribe();
  }, [loadProfileForUser]);

  const refreshProfile = useCallback(async (): Promise<boolean> => {
    if (!auth?.currentUser) return false;
    setRefreshError(null);
    try {
      const current = auth.currentUser;
      await reloadUserSessionWithFreshToken(current, async () => {
        setUser(current);
        setSessionRevision((prev) => prev + 1);
        await loadProfileForUser(current);
      });
      return true;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? `Unable to refresh verification status and authentication token: ${err.message}`
          : 'Unable to refresh verification status and authentication token. Please sign in again and retry.';
      setRefreshError(msg);
      return false;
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
        profileErrorKind,
        refreshError,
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
