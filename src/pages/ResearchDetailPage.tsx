import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DashboardAccessGate } from '../components/dashboard/DashboardAccessGate';
import { EditorialImage } from '../components/ui/EditorialImage';
import { MarketIntelligenceChart } from '../components/charts/MarketIntelligenceChart';
import {
  CORE_EDUCATIONAL_STUDIES,
  findEducationalStudyBySlug,
  mergeEducationalStudies,
} from '../data/educationalStudies';
import {
  listIllustrativeDemoStudies,
  listPublishedFirestoreArticles,
} from '../services/memberService';
import { isVerifiedActiveProfile } from '../services/userService';
import {
  addWatchlistItem,
  buildAvailableWatchlistCategories,
  listOwnWatchlist,
  normalizeWatchlistCategory,
  normalizeWatchlistSymbol,
  validateCreateWatchlistInput,
  WATCHLIST_EXCHANGES,
  WATCHLIST_LIMITS,
  type WatchlistExchange,
} from '../services/watchlistService';
import type { EducationalStudy, WatchlistItem } from '../types/domain';

export type ResearchDetailViewState = 'loading' | 'error' | 'not_found' | 'ready';

export function resolveResearchDetailState(input: {
  loading: boolean;
  loadError: string | null;
  hasStudy: boolean;
}): ResearchDetailViewState {
  if (input.loading && !input.hasStudy) {
    return 'loading';
  }
  if (!input.hasStudy && input.loadError) {
    return 'error';
  }
  if (!input.hasStudy) {
    return 'not_found';
  }
  return 'ready';
}

function ResearchDetailContent() {
  const { slug } = useParams<{ slug: string }>();
  const { user, profile } = useAuth();
  const isAccountActive = isVerifiedActiveProfile(profile);

  const [studies, setStudies] = useState<EducationalStudy[]>(CORE_EDUCATIONAL_STUDIES);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [watchlistItems, setWatchlistItems] = useState<WatchlistItem[]>([]);

  // User-initiated watchlist bookmark state (member explicitly enters any symbol they wish to track)
  const [showWatchlistForm, setShowWatchlistForm] = useState(false);
  const [wlSymbol, setWlSymbol] = useState('');
  const [wlExchange, setWlExchange] = useState<WatchlistExchange>('NSE');
  const [wlName, setWlName] = useState('');
  const [wlCategory, setWlCategory] = useState<string>('Core Equity');
  const [wlNotes, setWlNotes] = useState('');
  const [wlSaving, setWlSaving] = useState(false);
  const [wlError, setWlError] = useState<string | null>(null);
  const [wlSuccess, setWlSuccess] = useState<string | null>(null);

  const loadStudyCatalog = useCallback(async () => {
    const isVerifiedActive = Boolean(user?.emailVerified && isVerifiedActiveProfile(profile));
    setLoading(true);
    setLoadError(null);
    try {
      const [articles, demos] = await Promise.all([
        listPublishedFirestoreArticles(),
        listIllustrativeDemoStudies(isVerifiedActive),
      ]);
      setStudies(mergeEducationalStudies(articles, demos));
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load remote educational studies from Cloud Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [user?.emailVerified, profile]);

  useEffect(() => {
    void loadStudyCatalog();
  }, [loadStudyCatalog]);

  useEffect(() => {
    let active = true;
    if (!user?.uid || !isAccountActive) {
      setWatchlistItems([]);
      return () => {
        active = false;
      };
    }

    listOwnWatchlist(user.uid)
      .then((items) => {
        if (active) setWatchlistItems(items);
      })
      .catch(() => {
        // Watchlist duplicate checks also execute authoritatively inside addWatchlistItem.
      });

    return () => {
      active = false;
    };
  }, [user?.uid, isAccountActive]);

  const study = findEducationalStudyBySlug(slug, studies);

  useEffect(() => {
    if (study) {
      setWlCategory(normalizeWatchlistCategory(study.category));
      setWlNotes(`Study reference: ${study.title}`.slice(0, WATCHLIST_LIMITS.notesMax));
    }
  }, [study]);

  const viewState = resolveResearchDetailState({
    loading,
    loadError,
    hasStudy: Boolean(study),
  });

  if (viewState === 'loading') {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-14 space-y-6" aria-busy="true">
        <div className="h-4 w-48 bg-[#F3F5F8] animate-pulse" />
        <div className="h-10 w-3/4 bg-[#F3F5F8] animate-pulse" />
        <div className="h-48 w-full bg-[#FAFAF7] border border-[#E5E9EF] animate-pulse" />
      </div>
    );
  }

  if (viewState === 'error') {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-20 text-center space-y-4" role="alert">
        <p className="font-mono text-xs text-[#C64747]">REMOTE STUDY UNAVAILABLE</p>
        <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
          Unable to load this remote educational study
        </h1>
        <p className="text-sm text-[#C64747] max-w-lg mx-auto">{loadError}</p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStudyCatalog()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry Study Load
          </button>
          <Link
            to="/dashboard?tab=library"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#172B4D] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Educational Library
          </Link>
        </div>
      </div>
    );
  }

  if (viewState === 'not_found' || !study) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-20 text-center space-y-4">
        <p className="font-mono text-xs text-[#8E733E]">STUDY NOT FOUND</p>
        <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
          Educational study could not be located
        </h1>
        <p className="text-sm text-[#526174] max-w-md mx-auto">
          This study either does not exist or requires verified regulated clearance that remains
          locked during Development / Educational Mode.
        </p>
        <Link
          to="/dashboard?tab=library"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Educational Library
        </Link>
      </div>
    );
  }

  const handleSaveToWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAccountActive) return;
    setWlError(null);
    setWlSuccess(null);

    const normalizedSymbol = normalizeWatchlistSymbol(wlSymbol);
    const normalizedCategory = normalizeWatchlistCategory(wlCategory);
    const errors = validateCreateWatchlistInput(
      {
        symbol: normalizedSymbol,
        exchange: wlExchange,
        instrumentName: wlName,
        category: normalizedCategory,
        notes: wlNotes,
      },
      watchlistItems
    );

    if (Object.keys(errors).length > 0) {
      setWlError(Object.values(errors)[0]);
      return;
    }

    setWlSaving(true);
    try {
      const createdId = await addWatchlistItem(user.uid, {
        symbol: normalizedSymbol,
        exchange: wlExchange,
        instrumentName: wlName,
        category: normalizedCategory,
        notes: wlNotes,
      });
      const nowIso = new Date().toISOString();
      setWatchlistItems((prev) => [
        {
          id: createdId,
          uid: user.uid,
          symbol: normalizedSymbol,
          exchange: wlExchange,
          instrumentName: wlName.trim(),
          category: normalizedCategory,
          notes: wlNotes.trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        ...prev,
      ]);
      setWlSymbol('');
      setWlName('');
      setShowWatchlistForm(false);
      setWlSuccess(
        `Saved ${wlExchange}: ${normalizedSymbol} to your personal watchlist under ${normalizedCategory}.`
      );
    } catch (err) {
      setWlError(
        err instanceof Error ? err.message : 'Unable to save to your personal watchlist.'
      );
    } finally {
      setWlSaving(false);
    }
  };

  return (
    <article className="bg-[#FFFFFF]">
      {/* Breadcrumb & Header */}
      <header className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1200px] mx-auto px-6 py-10 lg:py-14 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/dashboard?tab=library"
              className="inline-flex items-center gap-2 text-xs font-medium text-[#526174] hover:text-[#172B4D] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Member Educational Library
            </Link>
            <div className="flex items-center gap-2 text-xs text-[#526174]">
              <Link to="/dashboard" className="hover:text-[#172B4D]">
                Member Workspace
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-[#8E733E] font-medium">Study Detail</span>
            </div>
          </div>

          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
              <span className="font-medium text-[#8E733E]">{study.category}</span>
              <span aria-hidden="true">·</span>
              <span>{study.publishedLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{study.riskClassification}</span>
              {study.readTimeMinutes && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{study.readTimeMinutes} min read</span>
                </>
              )}
            </div>

            <h1 className="font-serif text-3xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              {study.title}
            </h1>

            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">{study.subtitle}</p>
          </div>
        </div>
      </header>

      <div className="max-w-[1200px] mx-auto px-6 py-10 lg:py-14 space-y-12">
        {loadError && (
          <div
            role="alert"
            className="border border-[#C64747]/40 bg-[#FAFAF7] p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#C64747]"
          >
            <span>
              Remote study catalog sync failed while displaying cached core content: {loadError}
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStudyCatalog()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Retry Sync
            </button>
          </div>
        )}

        {/* Explicit Educational-Only & Non-Advisory Guardrail */}
        <aside className="border border-[#E5E9EF] bg-[#FAFAF7] p-5 flex items-start gap-3 text-xs text-[#526174]">
          <ShieldAlert className="w-4 h-4 text-[#8E733E] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-[#172B4D]">
              Educational Study Only — Not a Stock Recommendation
            </p>
            <p className="leading-relaxed">{study.disclaimerNote}</p>
          </div>
        </aside>

        {/* Optional Illustrative Demo Parameter Format (if Firestore illustrative demo) */}
        {study.firestoreCallMeta && (
          <div className="border border-[#E5E9EF] bg-[#FFFFFF]">
            <div className="px-6 py-4 bg-[#FAFAF7] border-b border-[#E5E9EF] flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#172B4D]">
                Illustrative Demonstration Template (Structural Example Only)
              </p>
              <span className="font-mono text-xs text-[#8E733E]">
                Revision #{study.firestoreCallMeta.revisionNumber} ·{' '}
                {study.firestoreCallMeta.status}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-[#E5E9EF]">
              <div className="p-4">
                <p className="text-xs text-[#526174]">Exchange / Symbol</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#172B4D]">
                  {study.firestoreCallMeta.exchange}: {study.firestoreCallMeta.symbol}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-[#526174]">Illustrative Entry Band</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#172B4D] tabular-nums">
                  INR {study.firestoreCallMeta.entryMin} – {study.firestoreCallMeta.entryMax}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-[#526174]">Illustrative Stop Level</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#172B4D] tabular-nums">
                  INR {study.firestoreCallMeta.stopLoss}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-[#526174]">Horizon Frame</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#172B4D]">
                  {study.horizon || 'Educational'}
                </p>
              </div>
            </div>
          </div>
        )}

        {study.imageUrl && (
          <div className="max-w-4xl">
            <EditorialImage
              src={study.imageUrl}
              alt={study.title}
              caption={study.imageCaption}
              aspectClassName="aspect-[16/9]"
            />
          </div>
        )}

        {/* Key Analytical Takeaways */}
        <div className="max-w-3xl p-6 sm:p-8 bg-[#FAFAF7] border border-[#E5E9EF] space-y-3">
          <h2 className="font-sans text-xs font-semibold tracking-[0.06em] text-[#8E733E]">
            Key Educational Takeaways
          </h2>
          <ul className="space-y-2.5 text-sm leading-relaxed text-[#172B4D]">
            {study.keyTakeaways.map((point, index) => (
              <li key={point} className="flex items-start gap-3">
                <span className="font-mono text-xs text-[#B39457] tabular-nums pt-0.5">
                  0{index + 1}.
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Reading Sections + Margin Notes */}
        <div className="space-y-10">
          {study.sections.map((section) => (
            <div
              key={section.heading}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
            >
              <div className="lg:col-span-8 max-w-prose space-y-4">
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
                  {section.heading}
                </h2>
                {section.paragraphs.map((para) => (
                  <p key={para} className="text-base leading-[1.8] text-[#526174]">
                    {para}
                  </p>
                ))}
              </div>
              <div className="lg:col-span-4">
                {section.marginNote && (
                  <aside className="p-5 bg-[#FAFAF7] border border-[#E5E9EF] space-y-1.5">
                    <p className="font-mono text-xs font-medium text-[#8E733E]">
                      {section.marginNote.label}
                    </p>
                    <p className="text-xs leading-relaxed text-[#526174]">
                      {section.marginNote.text}
                    </p>
                  </aside>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Interactive Synthetic Market Chart for Framework Modules */}
        {study.seriesId && (
          <section className="space-y-4 pt-4">
            <div className="space-y-1">
              <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
                Interactive Educational Series Comparison
              </h2>
              <p className="text-xs text-[#526174]">
                Synthetic demonstration series (Base = 100) illustrating drawdown and volatility
                behaviour.
              </p>
            </div>
            <MarketIntelligenceChart />
          </section>
        )}

        {/* Member-Initiated Study Watchlist Bookmark Action */}
        <section className="border border-[#E5E9EF] bg-[#FAFAF7] p-6 sm:p-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-serif text-xl font-semibold text-[#172B4D]">
                Apply This Framework in Your Personal Watchlist
              </h2>
              <p className="text-xs text-[#526174] leading-relaxed">
                Want to practice applying this study concept to an NSE or BSE symbol of your own
                choice? Log it to your private watchlist.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={!isAccountActive}
                onClick={() => {
                  setShowWatchlistForm((prev) => !prev);
                  setWlError(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                {showWatchlistForm ? 'Hide Form' : 'Save Symbol to Watchlist'}
              </button>
              <Link
                to="/dashboard?tab=watchlist"
                className="text-xs font-semibold text-[#172B4D] underline underline-offset-4 whitespace-nowrap"
              >
                View Watchlist
              </Link>
            </div>
          </div>

          {wlSuccess && (
            <div className="p-3 bg-[#FFFFFF] border border-[#16845B]/40 text-xs text-[#16845B] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{wlSuccess}</span>
            </div>
          )}

          {wlError && (
            <div
              role="alert"
              className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747] flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{wlError}</span>
            </div>
          )}

          {showWatchlistForm && (
            <form
              onSubmit={handleSaveToWatchlist}
              className="pt-4 border-t border-[#E5E9EF] grid grid-cols-1 sm:grid-cols-12 gap-4"
            >
              <div className="sm:col-span-3">
                <label htmlFor="detail-wl-symbol" className="block text-xs font-semibold mb-1">
                  Your Symbol *
                </label>
                <input
                  id="detail-wl-symbol"
                  type="text"
                  required
                  maxLength={WATCHLIST_LIMITS.symbolMax}
                  value={wlSymbol}
                  onChange={(e) => setWlSymbol(e.target.value.toUpperCase())}
                  placeholder="Enter NSE/BSE symbol"
                  className="w-full px-3 py-2 text-xs font-mono uppercase bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="detail-wl-ex" className="block text-xs font-semibold mb-1">
                  Exchange *
                </label>
                <select
                  id="detail-wl-ex"
                  value={wlExchange}
                  onChange={(e) => setWlExchange(e.target.value as WatchlistExchange)}
                  className="w-full px-3 py-2 text-xs bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm"
                >
                  {WATCHLIST_EXCHANGES.map((ex) => (
                    <option key={ex} value={ex}>
                      {ex}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="detail-wl-name" className="block text-xs font-semibold mb-1">
                  Instrument Name *
                </label>
                <input
                  id="detail-wl-name"
                  type="text"
                  required
                  maxLength={WATCHLIST_LIMITS.instrumentNameMax}
                  value={wlName}
                  onChange={(e) => setWlName(e.target.value)}
                  placeholder="Company or index name"
                  className="w-full px-3 py-2 text-xs bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="detail-wl-category" className="block text-xs font-semibold mb-1">
                  Category *
                </label>
                <select
                  id="detail-wl-category"
                  value={wlCategory}
                  onChange={(e) => setWlCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm"
                >
                  {buildAvailableWatchlistCategories(watchlistItems, wlCategory).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={wlSaving}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm"
                >
                  {wlSaving ? 'Saving...' : 'Confirm Save'}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </article>
  );
}

export function ResearchDetailPage() {
  return (
    <DashboardAccessGate>
      <ResearchDetailContent />
    </DashboardAccessGate>
  );
}
