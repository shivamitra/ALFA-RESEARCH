import React from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Bookmark,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCompliance } from '../../context/ComplianceContext';
import { logoutMember } from '../../services/authService';

export type DashboardTabId = 'overview' | 'watchlist' | 'library' | 'profile';

interface DashboardLayoutProps {
  activeTab: DashboardTabId;
  onSelectTab: (tab: DashboardTabId) => void;
  breadcrumbLabel: string;
  watchlistCount?: number;
  children: React.ReactNode;
}

const NAV_TABS: Array<{
  id: DashboardTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'watchlist', label: 'Personal Watchlist', icon: Bookmark },
  { id: 'library', label: 'Educational Library', icon: BookOpen },
  { id: 'profile', label: 'Profile & Status', icon: UserIcon },
];

export function DashboardLayout({
  activeTab,
  onSelectTab,
  breadcrumbLabel,
  watchlistCount,
  children,
}: DashboardLayoutProps) {
  const { user, profile, effectiveRole } = useAuth();
  const { status } = useCompliance();

  return (
    <div className="bg-[#FFFFFF]">
      {/* Contextual Top Bar */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-6 py-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
              <Link to="/" className="hover:text-[#172B4D]">
                ALFA RESEARCH
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-[#172B4D] font-medium">Member Workspace</span>
              <span aria-hidden="true">/</span>
              <span className="text-[#8E733E] font-medium">{breadcrumbLabel}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[#526174]">
              <span>
                Mode:{' '}
                <strong className="text-[#172B4D]">
                  {status.regulatoryStatus === 'AUTHORIZED_RESEARCH'
                    ? 'Authorized Research'
                    : 'Development / Educational'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Role: <strong className="text-[#172B4D]">{effectiveRole}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className={user?.emailVerified ? 'text-[#16845B]' : 'text-[#8E733E]'}>
                {user?.emailVerified ? 'Email Verified' : 'Verification Pending'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/portal"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#8E733E]" aria-hidden="true" />
              Security & Compliance Portal
            </Link>
            <button
              type="button"
              onClick={() => void logoutMember()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#C64747] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#C64747] rounded-sm transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </section>

      {/* Mobile / Tablet Navigation Bar (non-sticky to preserve mobile viewport space) */}
      <nav
        aria-label="Member dashboard sections"
        className="lg:hidden border-b border-[#E5E9EF] bg-[#FFFFFF] overflow-x-auto"
      >
        <div className="max-w-[1320px] mx-auto px-5 py-2.5 flex items-center gap-2">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-sm border transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#172B4D] text-white border-[#172B4D]'
                    : 'bg-[#FAFAF7] text-[#526174] border-[#E5E9EF] hover:text-[#172B4D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop Sidebar + Main Content Viewport */}
      <div className="max-w-[1320px] mx-auto px-5 sm:px-6 py-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* 240-260px Sidebar */}
          <aside className="hidden lg:block lg:col-span-3 space-y-6">
            <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-5 space-y-1">
              <p className="text-xs font-medium text-[#8E733E]">Signed-In Member</p>
              <p className="font-serif text-lg font-semibold text-[#172B4D] truncate">
                {profile?.displayName || user?.displayName || 'ALFA Member'}
              </p>
              <p className="font-mono text-xs text-[#526174] truncate">{user?.email}</p>
            </div>

            <nav aria-label="Workspace navigation" className="border border-[#E5E9EF] bg-[#FFFFFF]">
              <div className="divide-y divide-[#E5E9EF]">
                {NAV_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onSelectTab(tab.id)}
                      className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-[#172B4D] text-white'
                          : 'bg-[#FFFFFF] text-[#526174] hover:bg-[#FAFAF7] hover:text-[#172B4D]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{tab.label}</span>
                      </span>
                      {tab.id === 'watchlist' && typeof watchlistCount === 'number' && (
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            isActive ? 'text-[#B39457]' : 'text-[#526174]'
                          }`}
                        >
                          {watchlistCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-5 space-y-2 text-xs text-[#526174]">
              <p className="font-semibold text-[#172B4D]">Educational-Only Guardrail</p>
              <p className="leading-relaxed">
                Paid research calls and subscription billing remain locked server-side until
                regulatory approvals are verified.
              </p>
              <Link
                to="/legal/risk-disclosure"
                className="inline-block font-medium text-[#172B4D] underline decoration-[#B39457] underline-offset-4"
              >
                Read Risk Disclosure
              </Link>
            </div>
          </aside>

          <div className="lg:col-span-9 min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
