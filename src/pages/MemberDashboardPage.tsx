import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { DashboardAccessGate } from '../components/dashboard/DashboardAccessGate';
import {
  DashboardLayout,
  type DashboardTabId,
} from '../components/dashboard/DashboardLayout';
import { DashboardOverviewSection } from '../components/dashboard/DashboardOverviewSection';
import { WatchlistSection } from '../components/dashboard/WatchlistSection';
import { ResearchLibrarySection } from '../components/dashboard/ResearchLibrarySection';
import { MemberProfileSection } from '../components/dashboard/MemberProfileSection';
import { listOwnWatchlist } from '../services/watchlistService';
import {
  listIllustrativeDemoStudies,
  listPublishedFirestoreArticles,
} from '../services/memberService';
import { getOwnLatestSubscription } from '../services/userService';
import {
  CORE_EDUCATIONAL_STUDIES,
  mergeEducationalStudies,
} from '../data/educationalStudies';
import type {
  EducationalStudy,
  SubscriptionRecord,
  WatchlistItem,
} from '../types/domain';

function parseTabParam(raw: string | null): DashboardTabId {
  if (raw === 'watchlist' || raw === 'library' || raw === 'profile') {
    return raw;
  }
  return 'overview';
}

const TAB_LABELS: Record<DashboardTabId, string> = {
  overview: 'Overview',
  watchlist: 'Personal Watchlist',
  library: 'Educational Library',
  profile: 'Profile & Account Status',
};

function MemberDashboardContent() {
  const { user, profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTabParam(searchParams.get('tab'));

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  const [watchlistError, setWatchlistError] = useState<string | null>(null);

  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);

  const [remoteStudies, setRemoteStudies] = useState<EducationalStudy[]>(
    CORE_EDUCATIONAL_STUDIES
  );
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  const handleSelectTab = (tab: DashboardTabId) => {
    if (tab === 'overview') {
      setSearchParams({});
    } else {
      setSearchParams({ tab });
    }
  };

  const loadWatchlist = useCallback(async () => {
    if (!user) return;
    setWatchlistLoading(true);
    setWatchlistError(null);
    try {
      const items = await listOwnWatchlist(user.uid);
      setWatchlist(items);
    } catch {
      setWatchlistError(
        'Unable to retrieve your personal watchlist from Cloud Firestore. Confirm your account status is ACTIVE and try again.'
      );
    } finally {
      setWatchlistLoading(false);
    }
  }, [user]);

  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true);
    setLibraryError(null);
    try {
      const isVerifiedActive = Boolean(
        user?.emailVerified && profile?.status === 'ACTIVE'
      );
      const [firestoreArticles, illustrativeDemos] = await Promise.all([
        listPublishedFirestoreArticles(),
        listIllustrativeDemoStudies(isVerifiedActive),
      ]);
      setRemoteStudies(mergeEducationalStudies(firestoreArticles, illustrativeDemos));
    } catch {
      setRemoteStudies(CORE_EDUCATIONAL_STUDIES);
      setLibraryError(
        'Unable to load remote educational research entries from Cloud Firestore. Retry to refresh remote studies.'
      );
    } finally {
      setLibraryLoading(false);
    }
  }, [user?.emailVerified, profile]);

  useEffect(() => {
    if (!user) return;
    void loadWatchlist();
    void loadLibrary();
    void getOwnLatestSubscription(user.uid)
      .then(setSubscription)
      .catch(() => setSubscription(null));
  }, [user, loadWatchlist, loadLibrary]);

  const studyCount = useMemo(() => remoteStudies.length, [remoteStudies]);

  return (
    <DashboardLayout
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      breadcrumbLabel={TAB_LABELS[activeTab]}
      watchlistCount={watchlist.length}
    >
      {activeTab === 'overview' && (
        <DashboardOverviewSection
          watchlistCount={watchlist.length}
          studyCount={studyCount}
          subscription={subscription}
          onNavigateTab={handleSelectTab}
        />
      )}

      {activeTab === 'watchlist' && (
        <WatchlistSection
          items={watchlist}
          loading={watchlistLoading}
          error={watchlistError}
          onRefresh={loadWatchlist}
        />
      )}

      {activeTab === 'library' && (
        <ResearchLibrarySection
          studies={remoteStudies}
          loading={libraryLoading}
          error={libraryError}
          onRefresh={loadLibrary}
        />
      )}

      {activeTab === 'profile' && <MemberProfileSection subscription={subscription} />}
    </DashboardLayout>
  );
}

export function MemberDashboardPage() {
  return (
    <DashboardAccessGate>
      <MemberDashboardContent />
    </DashboardAccessGate>
  );
}
