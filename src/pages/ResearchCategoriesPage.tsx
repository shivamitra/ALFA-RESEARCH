import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Briefcase,
  CalendarClock,
  Compass,
  FileText,
  Layers,
  LineChart,
  Lock,
  PieChart,
  SlidersHorizontal,
  Timer,
  TrendingUp,
} from 'lucide-react';
import {
  COVERAGE_DIVISIONS,
  type CoverageDivisionId,
} from '../data/researchCategories';
import { RegulatoryNotice } from '../components/ui/RegulatoryNotice';

const ITEM_ICONS: Record<string, typeof Activity> = {
  'eq-intraday': Timer,
  'eq-btst': CalendarClock,
  'eq-swing': TrendingUp,
  'eq-delivery': Briefcase,
  'fo-index-options': Layers,
  'fo-stock-options': SlidersHorizontal,
  'fo-stock-futures': LineChart,
  'fo-expiry': Activity,
  'mi-technical': BarChart3,
  'mi-sector': PieChart,
  'mi-outlook': Compass,
  'mi-weekly': FileText,
};

const FILTER_TABS: Array<{ id: 'all' | CoverageDivisionId; label: string }> = [
  { id: 'all', label: 'All Coverage' },
  { id: 'equity_cash', label: 'Equity Cash' },
  { id: 'futures_options', label: 'Futures & Options' },
  { id: 'market_intelligence', label: 'Market Intelligence' },
];

export function ResearchCategoriesPage() {
  const { hash } = useLocation();
  const [selectedDivision, setSelectedDivision] = useState<'all' | CoverageDivisionId>('all');

  useEffect(() => {
    const cleanHash = hash.replace('#', '');
    if (
      cleanHash === 'equity_cash' ||
      cleanHash === 'futures_options' ||
      cleanHash === 'market_intelligence'
    ) {
      setSelectedDivision(cleanHash);
    }
  }, [hash]);

  const visibleDivisions =
    selectedDivision === 'all'
      ? COVERAGE_DIVISIONS
      : COVERAGE_DIVISIONS.filter((d) => d.id === selectedDivision);

  return (
    <div className="bg-[#FFFFFF]">
      {/* Page Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Research Categories</p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              Complete market coverage across Equity Cash, Derivatives, and Intelligence.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              Explore the structured product architecture of ALFA RESEARCH. Every division below is
              designed to be configurable from the future administration dashboard and governed by
              strict compliance activation controls.
            </p>
          </div>
        </div>
      </section>

      <section className="max-w-[1240px] mx-auto px-6 pt-10">
        <RegulatoryNotice compact />
      </section>

      {/* Division Filter Bar */}
      <section className="max-w-[1240px] mx-auto px-6 pt-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5E9EF]">
          <div
            role="tablist"
            aria-label="Filter research categories by segment"
            className="flex flex-wrap gap-2"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = selectedDivision === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => setSelectedDivision(tab.id)}
                  className={`px-4 py-2 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-[#172B4D] text-white border-[#172B4D]'
                      : 'bg-[#FFFFFF] text-[#526174] border-[#E5E9EF] hover:text-[#172B4D] hover:border-[#172B4D]/40'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-[#526174]">
            Product taxonomy only — stock-specific recommendations are not currently distributed.
          </p>
        </div>
      </section>

      {/* Divisions & Detailed Cards */}
      <section className="max-w-[1240px] mx-auto px-6 py-12 space-y-20">
        {visibleDivisions.map((division) => (
          <div key={division.id} id={division.id} className="space-y-8 scroll-mt-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pb-6 border-b border-[#E5E9EF]">
              <div className="lg:col-span-7 space-y-2">
                <p className="font-mono text-xs font-medium text-[#8E733E]">
                  Division {division.code}
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#172B4D]">
                  {division.title}
                </h2>
                <p className="text-sm font-medium text-[#182230]">{division.subtitle}</p>
              </div>
              <p className="lg:col-span-5 text-sm leading-relaxed text-[#526174]">
                {division.description}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {division.items.map((item) => {
                const Icon = ITEM_ICONS[item.id] ?? Activity;
                return (
                  <article
                    key={item.id}
                    className="bg-[#FFFFFF] border border-[#E5E9EF] p-7 flex flex-col justify-between space-y-6 hover:border-[#172B4D]/40 transition-colors"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs text-[#526174]">
                            <span className="font-mono text-[#B39457]">{item.code}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.horizon}</span>
                          </div>
                          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#172B4D]">
                            {item.name}
                          </h3>
                        </div>
                        <div className="w-9 h-9 border border-[#E5E9EF] bg-[#FAFAF7] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-[#172B4D]" aria-hidden="true" />
                        </div>
                      </div>

                      <p className="text-sm leading-relaxed text-[#526174]">{item.summary}</p>

                      <div className="p-4 bg-[#FAFAF7] border border-[#E5E9EF] space-y-1.5 text-xs">
                        <p className="font-semibold text-[#172B4D]">Primary Analytical Focus</p>
                        <p className="text-[#526174] leading-relaxed">{item.analyticalFocus}</p>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-[#172B4D]">Relevant Use Cases</p>
                        <ul className="space-y-1.5 text-xs text-[#526174] leading-relaxed">
                          {item.useCases.map((useCase, idx) => (
                            <li key={useCase} className="flex items-start gap-2">
                              <span className="font-mono text-[#B39457] tabular-nums">
                                0{idx + 1}.
                              </span>
                              <span>{useCase}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#E5E9EF] flex flex-wrap items-center justify-between gap-3 text-xs">
                      <span className="text-[#526174]">
                        Risk Profile:{' '}
                        <strong className="font-medium text-[#182230]">{item.riskProfile}</strong>
                      </span>
                      {item.enabledInEducationalMode ? (
                        <Link
                          to="/insights"
                          className="inline-flex items-center gap-1 font-semibold text-[#16845B] hover:underline"
                        >
                          Educational Access Open
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-[#8E733E]">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          Distribution Gated
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {/* Bottom Transition CTA */}
      <section className="bg-[#FAFAF7] border-t border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
              Understand how every category maps to future membership plans.
            </h2>
            <p className="text-sm text-[#526174]">
              Inspect our configurable plan structure and server-enforced compliance activation
              criteria.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/research-approach"
              className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors whitespace-nowrap shrink-0"
            >
              Research Approach
            </Link>
            <Link
              to="/membership"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors whitespace-nowrap shrink-0"
            >
              Explore Membership
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
