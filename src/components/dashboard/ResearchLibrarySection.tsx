import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Lock, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { useCompliance } from '../../context/ComplianceContext';
import { EDUCATIONAL_LIBRARY_CATEGORIES } from '../../data/educationalStudies';
import type { EducationalStudy } from '../../types/domain';

interface ResearchLibrarySectionProps {
  studies: EducationalStudy[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
}

export function ResearchLibrarySection({
  studies,
  loading,
  error,
  onRefresh,
}: ResearchLibrarySectionProps) {
  const { status } = useCompliance();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredStudies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studies.filter((study) => {
      const matchesCategory =
        selectedCategory === 'All' || study.category === selectedCategory;
      const matchesQuery =
        q === '' ||
        study.title.toLowerCase().includes(q) ||
        study.subtitle.toLowerCase().includes(q) ||
        study.excerpt.toLowerCase().includes(q) ||
        study.category.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [studies, selectedCategory, searchQuery]);

  const regulatedActive =
    status.mode === 'AUTHORIZED_RESEARCH' && status.regulatedResearchEnabled;

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="border-b border-[#E5E9EF] pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8E733E]">
            Educational-Only Library · Sample Monographs & Frameworks
          </p>
          <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
            Educational Research Library
          </h1>
          <p className="text-sm text-[#526174] max-w-2xl leading-relaxed">
            Browse foundational market structure monographs and illustrative analytical frameworks.
            All materials are strictly educational and contain no stock recommendations or
            fabricated performance records.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors self-start sm:self-auto shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh Library
        </button>
      </div>

      {/* Regulated Research Gate Notice */}
      {!regulatedActive && (
        <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-[#8E733E] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#172B4D]">
                Regulated Stock Research Calls Remain Locked ({status.regulatoryStatus})
              </p>
              <p className="text-[#526174] leading-relaxed">
                Paid research distribution and live security recommendations remain disabled
                server-side ({status.verificationSummary.completed} of{' '}
                {status.verificationSummary.total} compliance prerequisites verified). Only
                educational monographs and clearly marked illustrative modules appear below.
              </p>
            </div>
          </div>
          <Link
            to="/legal/regulatory-disclosures"
            className="text-xs font-semibold text-[#172B4D] underline decoration-[#B39457] underline-offset-4 whitespace-nowrap shrink-0"
          >
            View Disclosures
          </Link>
        </div>
      )}

      {/* Interactive Filter Tabs + Search */}
      <div className="border border-[#E5E9EF] bg-[#FFFFFF] p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter studies by category">
          {EDUCATIONAL_LIBRARY_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                role="tab"
                aria-selected={isActive}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#172B4D] text-white border-[#172B4D]'
                    : 'bg-[#FAFAF7] text-[#526174] border-[#E5E9EF] hover:text-[#172B4D]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[#E5E9EF]">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[#526174] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search monographs, frameworks, or topics..."
              aria-label="Search educational research library"
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#172B4D] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
            />
          </div>
          <span className="font-mono text-xs text-[#526174] tabular-nums">
            {filteredStudies.length} {filteredStudies.length === 1 ? 'study' : 'studies'}
          </span>
        </div>
      </div>

      {/* Content States */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="border border-[#E5E9EF] bg-[#FAFAF7] p-6 space-y-3">
              <div className="h-3 w-32 bg-[#E5E9EF] animate-pulse" />
              <div className="h-6 w-3/4 bg-[#E5E9EF] animate-pulse" />
              <div className="h-14 w-full bg-[#E5E9EF] animate-pulse" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="border border-[#C64747]/40 bg-[#FAFAF7] p-8 text-center space-y-3"
        >
          <p className="font-serif text-xl font-semibold text-[#172B4D]">
            Error Loading Remote Library Entries
          </p>
          <p className="text-xs text-[#C64747] max-w-lg mx-auto">{error}</p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : filteredStudies.length === 0 ? (
        <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-10 text-center space-y-3">
          <BookOpen className="w-6 h-6 text-[#8E733E] mx-auto" aria-hidden="true" />
          <p className="font-serif text-xl font-semibold text-[#172B4D]">
            No matching educational studies found
          </p>
          <p className="text-xs text-[#526174]">
            Clear your search keywords or switch back to All categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All');
              setSearchQuery('');
            }}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] rounded-sm hover:bg-[#0F1E38]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredStudies.map((study) => (
            <article
              key={study.id}
              className="border border-[#E5E9EF] bg-[#FFFFFF] p-6 flex flex-col justify-between gap-5 hover:border-[#172B4D] transition-colors"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
                  <span className="font-medium text-[#8E733E]">{study.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{study.publishedLabel}</span>
                  {study.readTimeMinutes && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{study.readTimeMinutes} min read</span>
                    </>
                  )}
                </div>

                <h2 className="font-serif text-xl sm:text-2xl font-semibold leading-snug text-[#172B4D]">
                  <Link
                    to={`/dashboard/research/${study.slug}`}
                    className="hover:underline decoration-[#B39457] underline-offset-4"
                  >
                    {study.title}
                  </Link>
                </h2>

                <p className="text-xs sm:text-sm text-[#526174] leading-relaxed">
                  {study.excerpt}
                </p>
              </div>

              <div className="pt-4 border-t border-[#E5E9EF] flex items-center justify-between gap-4">
                <span className="text-xs font-mono text-[#526174]">
                  {study.riskClassification}
                </span>
                <Link
                  to={`/dashboard/research/${study.slug}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B4D] hover:text-[#8E733E] whitespace-nowrap shrink-0"
                >
                  Open Study Detail
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Educational Disclosure */}
      <aside className="border border-[#E5E9EF] bg-[#FAFAF7] p-5 flex items-start gap-3 text-xs text-[#526174]">
        <ShieldAlert className="w-4 h-4 text-[#8E733E] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="text-[#172B4D]">Risk Disclosure:</strong> Educational monographs and
          illustrative framework modules explain analytical concepts only. Market investments carry
          capital risk; past or synthetic examples never indicate future performance.
        </p>
      </aside>
    </div>
  );
}
