import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { logoutMember } from '../../services/authService';
import type { ProfileErrorKind } from '../../services/userService';
import type { AccountStatus, UserProfile } from '../../types/domain';
import { RegulatoryNotice } from '../ui/RegulatoryNotice';

interface DashboardAccessGateProps {
  children: React.ReactNode;
}

export type DashboardGateDecision =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'restricted_verified'; accountStatus: AccountStatus }
  | { status: 'restricted_permission_denied'; message: string }
  | { status: 'profile_missing' }
  | { status: 'error'; message: string }
  | { status: 'active' };

export function evaluateDashboardAccess(input: {
  authReady: boolean;
  profileLoading: boolean;
  hasUser: boolean;
  profile: UserProfile | null;
  profileError: string | null;
  profileErrorKind: ProfileErrorKind | null;
}): DashboardGateDecision {
  if (!input.authReady || input.profileLoading) {
    return { status: 'loading' };
  }
  if (!input.hasUser) {
    return { status: 'unauthenticated' };
  }
  if (input.profile) {
    if (input.profile.status !== 'ACTIVE') {
      return { status: 'restricted_verified', accountStatus: input.profile.status };
    }
    return { status: 'active' };
  }
  if (input.profileErrorKind === 'permission_denied') {
    return {
      status: 'restricted_permission_denied',
      message:
        input.profileError ??
        'Access to your member profile was denied by Cloud Firestore security rules.',
    };
  }
  if (input.profileError) {
    return { status: 'error', message: input.profileError };
  }
  return { status: 'profile_missing' };
}

export function DashboardAccessGate({ children }: DashboardAccessGateProps) {
  const {
    user,
    profile,
    authReady,
    profileLoading,
    profileError,
    profileErrorKind,
    refreshError,
    refreshProfile,
  } = useAuth();

  const decision = evaluateDashboardAccess({
    authReady,
    profileLoading,
    hasUser: Boolean(user),
    profile,
    profileError,
    profileErrorKind,
  });

  if (decision.status === 'loading') {
    return (
      <div
        className="max-w-[1320px] mx-auto px-5 sm:px-6 py-12 space-y-8"
        aria-busy="true"
        aria-label="Loading member workspace"
      >
        <div className="space-y-3 border-b border-[#E5E9EF] pb-6">
          <div className="h-3 w-40 bg-[#F3F5F8] animate-pulse" />
          <div className="h-9 w-80 max-w-full bg-[#F3F5F8] animate-pulse" />
          <div className="h-4 w-96 max-w-full bg-[#F3F5F8] animate-pulse" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-3 space-y-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-10 bg-[#F3F5F8] border border-[#E5E9EF] animate-pulse" />
            ))}
          </div>
          <div className="lg:col-span-9 space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E5E9EF] divide-x divide-[#E5E9EF]">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="p-5 space-y-2">
                  <div className="h-3 w-20 bg-[#F3F5F8] animate-pulse" />
                  <div className="h-6 w-16 bg-[#F3F5F8] animate-pulse" />
                </div>
              ))}
            </div>
            <div className="h-64 border border-[#E5E9EF] bg-[#FAFAF7] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (decision.status === 'unauthenticated') {
    return (
      <div className="bg-[#FFFFFF]">
        <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
          <div className="max-w-[1200px] mx-auto px-6 py-14 lg:py-16 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#8E733E]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Authentication Required · HTTP 401 Member Workspace</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#172B4D]">
              Sign in to access your Member Dashboard.
            </h1>
            <p className="text-sm sm:text-base text-[#526174] max-w-2xl leading-relaxed">
              Personal watchlists, account status records, and authenticated educational workspace
              tools are restricted to signed-in members under Firestore security rules.
            </p>
          </div>
        </section>

        <section className="max-w-[1200px] mx-auto px-6 py-12 space-y-8">
          <div
            role="alert"
            className="border border-[#E5E9EF] bg-[#FFFFFF] p-7 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6"
          >
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#C64747]">
                <AlertCircle className="w-4 h-4" aria-hidden="true" />
                <span>Unauthorized Session — Sign In Required</span>
              </div>
              <p className="text-sm text-[#526174] leading-relaxed">
                You are currently viewing the platform as an unauthenticated visitor. Sign in with
                your registered email or Google account at the Member Portal to load your profile and
                personal study watchlist.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/portal"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors whitespace-nowrap"
              >
                Sign In at Member Portal
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              <Link
                to="/insights"
                className="inline-flex items-center px-4 py-2.5 text-xs font-semibold text-[#172B4D] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors whitespace-nowrap"
              >
                Browse Public Insights
              </Link>
            </div>
          </div>

          <RegulatoryNotice />
        </section>
      </div>
    );
  }

  if (decision.status === 'restricted_verified') {
    return (
      <div className="max-w-[960px] mx-auto px-6 py-16 space-y-6">
        <div role="alert" className="border border-[#C64747]/40 bg-[#FAFAF7] p-8 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C64747]">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>Account Access Restricted · Verified Status: {decision.accountStatus}</span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
            Your member workspace is currently restricted.
          </h1>
          <p className="text-sm text-[#526174] leading-relaxed">
            Accounts with status{' '}
            <span className="font-mono font-semibold">{decision.accountStatus}</span> are blocked
            from Firestore data access and member operations by server security rules. Contact the
            General Enquiry Desk if you require assistance reviewing your account state.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link
              to="/contact"
              className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
            >
              Contact Support Desk
            </Link>
            <button
              type="button"
              onClick={() => void logoutMember()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#C64747] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#C64747] rounded-sm transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (decision.status === 'restricted_permission_denied') {
    return (
      <div className="max-w-[960px] mx-auto px-6 py-16 space-y-6">
        <div role="alert" className="border border-[#C64747]/40 bg-[#FAFAF7] p-8 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C64747]">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>Account Access Restricted or Verification Required</span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
            Your member profile could not be verified for workspace access.
          </h1>
          <p className="text-sm text-[#526174] leading-relaxed">
            Cloud Firestore denied read access to your member record. Under security rules, member
            workspace data is withheld whenever an account is suspended, closed, or pending
            verification, or when the profile status cannot be authoritatively confirmed.
          </p>
          {refreshError && (
            <p className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747]">
              {refreshError}
            </p>
          )}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry Status Check
            </button>
            <Link
              to="/contact"
              className="inline-flex items-center px-4 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
            >
              Contact Support Desk
            </Link>
            <button
              type="button"
              onClick={() => void logoutMember()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#C64747] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#C64747] rounded-sm transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (decision.status === 'profile_missing') {
    return (
      <div className="max-w-[960px] mx-auto px-6 py-16 space-y-6">
        <div role="alert" className="border border-[#B39457]/60 bg-[#FAFAF7] p-8 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#8E733E]">
            <AlertCircle className="w-4 h-4" aria-hidden="true" />
            <span>Profile Synchronization Required</span>
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#172B4D]">
            Active member profile record was not found.
          </h1>
          <p className="text-sm text-[#526174] leading-relaxed">
            Your Firebase authentication session does not have an active Firestore member profile
            yet. Watchlists, profile updates, and member-only research tools remain locked until an
            active member record is synchronized.
          </p>
          {refreshError && (
            <p className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747]">
              {refreshError}
            </p>
          )}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry Synchronization
            </button>
            <Link
              to="/portal"
              className="inline-flex items-center px-4 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
            >
              Return to Member Portal
            </Link>
            <button
              type="button"
              onClick={() => void logoutMember()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#C64747] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#C64747] rounded-sm transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (decision.status === 'error') {
    return (
      <div className="max-w-[960px] mx-auto px-6 py-16 space-y-6">
        <div role="alert" className="border border-[#C64747]/40 bg-[#FAFAF7] p-8 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C64747]">
            <AlertCircle className="w-4 h-4" aria-hidden="true" />
            <span>Profile Synchronization Required</span>
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#172B4D]">
            Unable to load your member profile record.
          </h1>
          <p className="text-sm text-[#526174] leading-relaxed">{decision.message}</p>
          {refreshError && (
            <p className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747]">
              {refreshError}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry Profile Load
            </button>
            <Link
              to="/portal"
              className="inline-flex items-center px-4 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm"
            >
              Return to Member Portal
            </Link>
            <button
              type="button"
              onClick={() => void logoutMember()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#C64747] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#C64747] rounded-sm"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
