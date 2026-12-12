import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  Bookmark,
  Check,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCompliance } from '../../context/ComplianceContext';
import { RegulatoryNotice } from '../ui/RegulatoryNotice';
import {
  checkRegulatedResearchLock,
  fetchServerSession,
  listOwnNotifications,
  markNotificationAsRead,
} from '../../services/memberService';
import { isVerifiedActiveServerStatus } from '../../services/userService';
import type { NotificationRecord, ServerSessionInfo, SubscriptionRecord } from '../../types/domain';
import type { DashboardTabId } from './DashboardLayout';

interface DashboardOverviewSectionProps {
  watchlistCount: number;
  studyCount: number;
  subscription: SubscriptionRecord | null;
  onNavigateTab: (tab: DashboardTabId) => void;
}

export function DashboardOverviewSection({
  watchlistCount,
  studyCount,
  subscription,
  onNavigateTab,
}: DashboardOverviewSectionProps) {
  const { user, profile, effectiveRole, getIdToken, refreshProfile, refreshError } = useAuth();
  const { status } = useCompliance();

  const [sessionLoading, setSessionLoading] = useState(true);
  const [serverSession, setServerSession] = useState<ServerSessionInfo | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [gateStatus, setGateStatus] = useState<{
    locked: boolean;
    httpStatus: number;
    errorCode: string;
    message: string;
  } | null>(null);

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const loadServerDiagnostics = useCallback(
    async (forceTokenRefresh = false) => {
      if (!user) return;
      setSessionLoading(true);
      setSessionError(null);
      if (forceTokenRefresh) {
        await refreshProfile();
      }
      const [sessionRes, gateRes] = await Promise.all([
        fetchServerSession(getIdToken, forceTokenRefresh),
        checkRegulatedResearchLock(getIdToken),
      ]);

      if (sessionRes.ok && sessionRes.session) {
        setServerSession(sessionRes.session);
      } else {
        setServerSession(null);
        setSessionError(sessionRes.message ?? 'Unable to verify backend session.');
      }
      setGateStatus(gateRes);
      setSessionLoading(false);
    },
    [user, getIdToken, refreshProfile]
  );

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    setNotifLoading(true);
    setNotifError(null);
    try {
      const items = await listOwnNotifications(user.uid);
      setNotifications(items);
    } catch {
      setNotifError('Unable to load member notifications right now.');
    } finally {
      setNotifLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadServerDiagnostics();
    void loadNotifications();
  }, [loadServerDiagnostics, loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setMarkingId(id);
    try {
      await markNotificationAsRead(id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item))
      );
    } catch {
      setNotifError('Unable to update notification status.');
    } finally {
      setMarkingId(null);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-8">
      {/* Welcome Heading */}
      <div className="space-y-2 border-b border-[#E5E9EF] pb-6">
        <p className="text-xs font-medium text-[#8E733E]">
          Authenticated Member Dashboard · Educational Access
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#172B4D]">
          Welcome, {profile?.displayName || user?.displayName || 'ALFA Member'}.
        </h1>
        <p className="text-sm text-[#526174] max-w-2xl leading-relaxed">
          Manage your personal study watchlist, inspect educational market monographs, and review
          your server-verified account and compliance status.
        </p>
      </div>

      {/* Email Verification Prompt when pending */}
      {user && !user.emailVerified && (
        <div className="border border-[#B39457]/60 bg-[#FAFAF7] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#8E733E]">Email Verification Pending</p>
            <p className="text-xs text-[#526174] leading-relaxed">
              Verify your email address to unlock verified-member capabilities and keep your
              security record synchronized.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm whitespace-nowrap shrink-0"
          >
            Review Verification Status
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4-Column Tabular Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E5E9EF] bg-[#FFFFFF] divide-y lg:divide-y-0 divide-x divide-[#E5E9EF]">
        <div className="p-5 space-y-1">
          <p className="text-xs text-[#526174]">Saved Watchlist</p>
          <p className="font-mono text-2xl font-semibold text-[#172B4D] tabular-nums">
            {watchlistCount}
          </p>
          <p className="text-xs text-[#526174]">Personal study notes</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs text-[#526174]">Educational Library</p>
          <p className="font-mono text-2xl font-semibold text-[#172B4D] tabular-nums">
            {studyCount}
          </p>
          <p className="text-xs text-[#526174]">Monographs & modules</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs text-[#526174]">Account Status</p>
          <p
            className={`font-mono text-lg font-semibold tabular-nums ${
              profile?.status === 'ACTIVE' ? 'text-[#16845B]' : 'text-[#8E733E]'
            }`}
          >
            {profile?.status ?? 'UNVERIFIED'}
          </p>
          <p className="text-xs text-[#526174]">Role: {effectiveRole}</p>
        </div>
        <div className="p-5 space-y-1">
          <p className="text-xs text-[#526174]">Membership Tier</p>
          <p className="font-mono text-sm font-semibold text-[#172B4D]">
            {subscription ? subscription.planId : 'educational-access'}
          </p>
          <p className="text-xs text-[#8E733E]">Paid Research Locked</p>
        </div>
      </div>

      {/* Primary Workspace Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <button
          type="button"
          onClick={() => onNavigateTab('watchlist')}
          className="text-left border border-[#E5E9EF] bg-[#FAFAF7] p-6 space-y-3 hover:border-[#172B4D] transition-colors"
        >
          <Bookmark className="w-5 h-5 text-[#8E733E]" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-serif text-xl font-semibold text-[#172B4D]">Personal Watchlist</h2>
            <p className="text-xs text-[#526174] leading-relaxed">
              Add NSE/BSE symbols for personal study, edit research categories and private notes, or
              remove entries anytime.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B4D]">
            Open Watchlist
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('library')}
          className="text-left border border-[#E5E9EF] bg-[#FAFAF7] p-6 space-y-3 hover:border-[#172B4D] transition-colors"
        >
          <BookOpen className="w-5 h-5 text-[#8E733E]" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-serif text-xl font-semibold text-[#172B4D]">Educational Library</h2>
            <p className="text-xs text-[#526174] leading-relaxed">
              Read structured market monographs, risk-management studies, and interactive synthetic
              drawdown demonstrations.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B4D]">
            Explore Studies
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('profile')}
          className="text-left border border-[#E5E9EF] bg-[#FAFAF7] p-6 space-y-3 hover:border-[#172B4D] transition-colors"
        >
          <UserCheck className="w-5 h-5 text-[#8E733E]" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-serif text-xl font-semibold text-[#172B4D]">Profile & Account</h2>
            <p className="text-xs text-[#526174] leading-relaxed">
              Inspect your verified identity, update permitted personal contact fields, and check
              live security boundaries.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B4D]">
            Manage Profile
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Live Backend API Verification & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Server Verification & Regulatory Gate */}
        <div className="lg:col-span-6 border border-[#E5E9EF] bg-[#FFFFFF] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
              <ShieldCheck className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
              <span>Server Session & Regulatory Gate</span>
            </div>
            <button
              type="button"
              onClick={() => void loadServerDiagnostics(true)}
              disabled={sessionLoading}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526174] hover:text-[#172B4D]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${sessionLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Re-verify
            </button>
          </div>

          {refreshError && (
            <div
              role="alert"
              className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747]"
            >
              {refreshError}
            </div>
          )}

          {sessionLoading ? (
            <div className="space-y-2 py-2" aria-busy="true">
              <div className="h-4 w-full bg-[#F3F5F8] animate-pulse" />
              <div className="h-4 w-5/6 bg-[#F3F5F8] animate-pulse" />
              <div className="h-4 w-3/4 bg-[#F3F5F8] animate-pulse" />
            </div>
          ) : sessionError ? (
            <div
              role="alert"
              className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{sessionError}</span>
            </div>
          ) : serverSession ? (
            <div className="space-y-3">
              <dl className="divide-y divide-[#E5E9EF] text-xs">
                <div className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Backend Token Check</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      isVerifiedActiveServerStatus(serverSession.status)
                        ? 'text-[#16845B]'
                        : 'text-[#8E733E]'
                    }`}
                  >
                    {isVerifiedActiveServerStatus(serverSession.status)
                      ? 'HTTP 200 VERIFIED (ACTIVE)'
                      : `HTTP 200 · STATUS ${serverSession.status}`}
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Server-Resolved Role & Status</dt>
                  <dd className="font-mono font-semibold text-[#172B4D]">
                    {serverSession.role} ({serverSession.status})
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Status Verification Source</dt>
                  <dd className="font-mono text-[#526174]">{serverSession.roleSource}</dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Granted API Permissions</dt>
                  <dd className="font-mono text-[#172B4D] tabular-nums">
                    {serverSession.permissions.length} scoped
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Regulated Research Gate</dt>
                  <dd className="font-mono font-semibold text-[#C64747]">
                    {gateStatus?.locked
                      ? `LOCKED (${gateStatus.errorCode})`
                      : status.regulatoryStatus}
                  </dd>
                </div>
              </dl>
              {!isVerifiedActiveServerStatus(serverSession.status) && (
                <p className="p-3 bg-[#FAFAF7] border border-[#B39457]/50 text-xs text-[#526174] leading-relaxed">
                  Server Firestore status verification is inactive in credential-free mode (
                  <span className="font-mono">{serverSession.roleSource}</span>). Authoritative
                  account status continues to be enforced by Cloud Firestore security rules.
                </p>
              )}
            </div>
          ) : null}

          <p className="text-xs text-[#526174] leading-relaxed">
            <Lock className="w-3.5 h-3.5 inline mr-1.5 text-[#8E733E]" aria-hidden="true" />
            Paid stock recommendations and live billing endpoints remain strictly disabled by
            server-side authorization until regulatory approval is complete.
          </p>
        </div>

        {/* Owner-Scoped Notifications */}
        <div className="lg:col-span-6 border border-[#E5E9EF] bg-[#FFFFFF] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
              <Bell className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
              <span>Account Notices</span>
              {unreadCount > 0 && (
                <span className="font-mono text-xs text-[#8E733E] tabular-nums">
                  · {unreadCount} unread
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadNotifications()}
              disabled={notifLoading}
              className="text-xs font-medium text-[#526174] hover:text-[#172B4D]"
            >
              Refresh
            </button>
          </div>

          {notifLoading ? (
            <div className="space-y-2 py-2" aria-busy="true">
              <div className="h-10 bg-[#F3F5F8] animate-pulse" />
              <div className="h-10 bg-[#F3F5F8] animate-pulse" />
            </div>
          ) : notifError ? (
            <div
              role="alert"
              className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747] space-y-2"
            >
              <p>{notifError}</p>
              <button
                type="button"
                onClick={() => void loadNotifications()}
                className="font-semibold underline"
              >
                Retry loading notices
              </button>
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-5 bg-[#FAFAF7] border border-[#E5E9EF] text-xs text-[#526174] space-y-1">
              <p className="font-semibold text-[#172B4D]">No account notices yet</p>
              <p>
                Compliance updates and account notices issued to your member UID will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E9EF]">
              {notifications.map((notice) => (
                <div key={notice.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-[#172B4D]">{notice.title}</p>
                      <p className="text-xs text-[#526174] leading-relaxed">{notice.body}</p>
                    </div>
                    {!notice.read && (
                      <button
                        type="button"
                        disabled={markingId === notice.id}
                        onClick={() => void handleMarkRead(notice.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#172B4D] bg-[#FAFAF7] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm shrink-0"
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Mark read
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono text-[#526174] tabular-nums">
                    <span>{notice.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(notice.createdAt).toISOString().slice(0, 10)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{notice.read ? 'Read' : 'Unread'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Persistent Regulatory Disclosure */}
      <RegulatoryNotice />
    </div>
  );
}
