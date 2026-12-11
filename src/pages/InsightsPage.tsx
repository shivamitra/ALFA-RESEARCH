import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { MARKET_INSIGHTS_ARTICLES } from '../data/articles';
import type { ArticleCategory } from '../types/domain';
import { EditorialImage } from '../components/ui/EditorialImage';

const CATEGORIES: Array<'All' | ArticleCategory> = [
  'All',
  'Market Structure',
  'Risk Management',
  'Technical Analysis',
  'Derivatives Education',
  'Volatility & Regimes',
];

export function InsightsPage() {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ArticleCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const featuredArticle = MARKET_INSIGHTS_ARTICLES[0];

  const filteredArticles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return MARKET_INSIGHTS_ARTICLES.filter((article) => {
      const matchesCategory =
        selectedCategory === 'All' || article.category === selectedCategory;
      const matchesQuery =
        query === '' ||
        article.title.toLowerCase().includes(query) ||
        article.subtitle.toLowerCase().includes(query) ||
        article.excerpt.toLowerCase().includes(query) ||
        article.category.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [selectedCategory, searchQuery]);

  const showFeaturedBanner = selectedCategory === 'All' && searchQuery.trim() === '';

  return (
    <div className="bg-[#FFFFFF]">
      {/* Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">
              Market Insights · Sample Educational Publication
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              Educational monographs on market structure, derivatives, and risk.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              Original demonstration articles illustrating the editorial standard of ALFA RESEARCH.
              All publications below are strictly educational and contain no live stock calls or
              hypothetical performance claims.
            </p>
          </div>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section className="border-b border-[#E5E9EF] bg-[#FFFFFF]">
        <div className="max-w-[1240px] mx-auto px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div
            role="tablist"
            aria-label="Filter insights by category"
            className="flex flex-wrap items-center gap-1.5"
          >
            {CATEGORIES.map((category) => {
              const isActive = selectedCategory === category;
              return (
                <button
                  key={category}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-[#172B4D] text-white border-[#172B4D]'
                      : 'bg-[#FFFFFF] text-[#526174] border-[#E5E9EF] hover:text-[#172B4D] hover:border-[#172B4D]/40'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="w-4 h-4 text-[#526174] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search educational insights..."
              aria-label="Search market insight articles"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#172B4D] placeholder:text-[#526174] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
            />
          </div>
        </div>
      </section>

      {/* Featured Article Block */}
      {showFeaturedBanner && featuredArticle && (
        <section className="max-w-[1240px] mx-auto px-6 pt-12">
          <article className="bg-[#FAFAF7] border border-[#E5E9EF] grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
                  <span className="font-semibold text-[#8E733E]">Featured Monograph</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredArticle.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{featuredArticle.readTimeMinutes} min read</span>
                </div>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#172B4D]">
                  <Link
                    to={`/insights/${featuredArticle.slug}`}
                    className="hover:underline decoration-[#B39457] underline-offset-4"
                  >
                    {featuredArticle.title}
                  </Link>
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
                  {featuredArticle.excerpt}
                </p>
              </div>
              <div>
                <Link
                  to={`/insights/${featuredArticle.slug}`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
                >
                  Read Featured Monograph
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {featuredArticle.imageUrl && (
              <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-[#E5E9EF] min-h-[240px]">
                <img
                  src={featuredArticle.imageUrl}
                  alt={featuredArticle.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </article>
        </section>
      )}

      {/* Latest Insights Archive */}
      <section className="max-w-[1240px] mx-auto px-6 py-14">
        <div className="mb-8 flex items-center justify-between border-b border-[#E5E9EF] pb-4">
          <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
            {selectedCategory === 'All' ? 'Latest Educational Insights' : selectedCategory}
          </h2>
          <span className="font-mono text-xs text-[#526174] tabular-nums">
            {filteredArticles.length}{' '}
            {filteredArticles.length === 1 ? 'publication' : 'publications'}
          </span>
        </div>

        {filteredArticles.length === 0 ? (
          <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-12 text-center space-y-3">
            <p className="font-serif text-xl text-[#172B4D]">No matching publications found</p>
            <p className="text-sm text-[#526174]">
              Try adjusting your search keywords or clearing the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="mt-2 inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] rounded-sm hover:bg-[#0F1E38]"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E5E9EF]">
            {filteredArticles.map((article) => (
              <article
                key={article.id}
                className="py-9 first:pt-0 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
              >
                <div className="lg:col-span-8 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
                    <span className="font-medium text-[#8E733E]">{article.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.publishedDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{article.readTimeMinutes} min read</span>
                  </div>

                  <h3 className="font-serif text-2xl sm:text-3xl font-semibold leading-snug text-[#172B4D]">
                    <Link
                      to={`/insights/${article.slug}`}
                      className="hover:underline decoration-[#B39457] underline-offset-4"
                    >
                      {article.title}
                    </Link>
                  </h3>

                  <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
                    {article.excerpt}
                  </p>

                  <div className="pt-2">
                    <Link
                      to={`/insights/${article.slug}`}
                      className="inline-flex items-center gap-2 text-sm font-semibold text-[#172B4D] hover:text-[#8E733E] transition-colors"
                    >
                      Read full monograph
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {article.imageUrl && (
                  <div className="lg:col-span-4">
                    <Link to={`/insights/${article.slug}`} className="block">
                      <EditorialImage
                        src={article.imageUrl}
                        alt={article.title}
                        aspectClassName="aspect-[4/3]"
                      />
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
