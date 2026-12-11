import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Compass,
  Layers,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { MARKET_INSIGHTS_ARTICLES } from '../data/articles';
import { ANALYTICAL_DIMENSIONS, COVERAGE_DIVISIONS } from '../data/researchCategories';
import { HeroAnalyticalPanel } from '../components/charts/HeroAnalyticalPanel';
import { MarketIntelligenceChart } from '../components/charts/MarketIntelligenceChart';
import { RegulatoryNotice } from '../components/ui/RegulatoryNotice';

const DIMENSION_ICONS = [
  BarChart3,
  Layers,
  Activity,
  Compass,
  TrendingUp,
  BookOpen,
] as const;

const PHILOSOPHY_PRINCIPLES = [
  {
    number: '01',
    title: 'Structured Market Analysis',
    detail:
      'Every study begins with benchmark context, liquidity conditions, and higher-timeframe structure before any individual equity or derivative is assessed.',
  },
  {
    number: '02',
    title: 'Defined Research Methodology',
    detail:
      'Consistent multi-stage evaluation separates disciplined analytical frameworks from ad-hoc commentary or reactive market chasing.',
  },
  {
    number: '03',
    title: 'Risk-Aware Thinking',
    detail:
      'Downside invalidation criteria, volatility scaling, and exposure limits are written down before any directional thesis is documented.',
  },
  {
    number: '04',
    title: 'Disciplined Decision-Making',
    detail:
      'Clear pre-defined review triggers help reduce emotional bias when markets experience sudden volatility spikes or news-driven gaps.',
  },
  {
    number: '05',
    title: 'Transparent Historical Documentation',
    detail:
      'Published research records are designed to remain immutable in their original state, with timestamped revisions and verifiable closure records.',
  },
];

const WHY_ALFA_PILLARS = [
  {
    code: '01',
    title: 'Structured Research Methodology',
    detail:
      'A repeatable seven-stage framework covering market context, technical evaluation, selection screens, and documented review cycles.',
  },
  {
    code: '02',
    title: 'Clear Analytical Frameworks',
    detail:
      'Plain-language institutional research written to clarify thesis assumptions, key chart zones, and volatility context without sensationalism.',
  },
  {
    code: '03',
    title: 'Defined Research Documentation',
    detail:
      'Standardised record schemas capturing horizon, risk classification, entry range structure, and invalidation levels.',
  },
  {
    code: '04',
    title: 'Historical Research Transparency',
    detail:
      'Immutable original records paired with append-only revision histories and unambiguous distinction between sample and actual data.',
  },
  {
    code: '05',
    title: 'Risk-Conscious Communication',
    detail:
      'Direct acknowledgement of capital market uncertainty, drawdown math, and leverage risks—never promises of guaranteed returns.',
  },
  {
    code: '06',
    title: 'Consistent Research Processes',
    detail:
      'Role-governed authoring, review, approval, and compliance controls built for long-term institutional accountability.',
  },
];

export function HomePage() {
  const leadArticle = MARKET_INSIGHTS_ARTICLES[0];
  const secondaryArticles = MARKET_INSIGHTS_ARTICLES.slice(1, 5);

  return (
    <div className="bg-[#FFFFFF]">
      {/* 1. HERO SECTION */}
      <section className="border-b border-[#E5E9EF] bg-[#FAFAF7]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-22">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium tracking-[0.06em] text-[#8E733E]">
                Indian Financial Markets · Independent Research Platform
              </p>

              <h1 className="font-serif text-[clamp(2.4rem,4.2vw,3.75rem)] leading-[1.09] font-semibold text-[#172B4D]">
                Clarity in Markets.
                <br />
                Confidence in Decisions.
              </h1>

              <p className="text-base sm:text-lg leading-relaxed text-[#526174] max-w-xl">
                Independent market research, structured analysis and a disciplined approach to
                understanding India&apos;s financial markets.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <Link
                  to="/research-approach"
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] transition-colors rounded-sm whitespace-nowrap shrink-0"
                >
                  Explore Our Approach
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/insights"
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] transition-colors rounded-sm whitespace-nowrap shrink-0"
                >
                  Discover Market Insights
                </Link>
              </div>
            </div>

            {/* Realistic Financial Data Visualisation Composition */}
            <div className="lg:col-span-6">
              <HeroAnalyticalPanel />
            </div>
          </div>

          {/* Full-width structural positioning bar below the hero split */}
          <div className="mt-12 pt-8 border-t border-[#E5E9EF] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="text-xs text-[#526174]">Coverage Scope</p>
              <p className="mt-1 font-serif text-lg font-medium text-[#182230]">
                Equity Cash & F&amp;O Frameworks
              </p>
            </div>
            <div>
              <p className="text-xs text-[#526174]">Process Architecture</p>
              <p className="mt-1 font-serif text-lg font-medium text-[#182230]">
                7-Stage Documented Workflow
              </p>
            </div>
            <div>
              <p className="text-xs text-[#526174]">Current Platform Mode</p>
              <p className="mt-1 font-serif text-lg font-medium text-[#182230]">
                Development / Educational
              </p>
            </div>
            <div>
              <p className="text-xs text-[#526174]">Paid Regulated Services</p>
              <p className="mt-1 font-serif text-lg font-medium text-[#182230]">
                Disabled Pending Approval
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Regulatory Gate Disclosure */}
      <section className="max-w-[1240px] mx-auto px-6 pt-10">
        <RegulatoryNotice />
      </section>

      {/* 2. MARKET INTELLIGENCE — 6 ANALYTICAL DIMENSIONS */}
      <section className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24 border-b border-[#E5E9EF]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-[#8E733E]">Market Intelligence</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#172B4D]">
              Six analytical dimensions of the ALFA RESEARCH platform.
            </h2>
          </div>
          <p className="text-sm text-[#526174] max-w-md">
            Designed as an integrated intelligence ecosystem uniting cash equity analysis,
            derivatives structure, technical clarity, and investor education.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l border-[#E5E9EF]">
          {ANALYTICAL_DIMENSIONS.map((dim, idx) => {
            const Icon = DIMENSION_ICONS[idx % DIMENSION_ICONS.length];
            return (
              <Link
                key={dim.id}
                to={dim.link}
                className="group p-7 sm:p-8 bg-[#FFFFFF] hover:bg-[#FAFAF7] border-r border-b border-[#E5E9EF] transition-colors flex flex-col justify-between space-y-6"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-medium text-[#B39457] tabular-nums">
                      {dim.code}.
                    </span>
                    <Icon
                      className="w-4 h-4 text-[#526174] group-hover:text-[#172B4D] transition-colors"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-[#172B4D]">
                    {dim.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#526174]">{dim.description}</p>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B4D] group-hover:text-[#8E733E] transition-colors">
                  Examine framework
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. RESEARCH PHILOSOPHY — "Research Before Reaction." */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-xs font-medium text-[#8E733E]">Research Philosophy</p>
              <h2 className="font-serif text-3xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
                Research Before Reaction.
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
                Markets reward preparation and punish improvisation. Our operating philosophy
                replaces headline-driven reactions with documented structure, risk boundaries, and
                transparent record-keeping.
              </p>
              <div className="pt-2">
                <Link
                  to="/research-approach"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#172B4D] hover:text-[#8E733E] transition-colors"
                >
                  Inspect our 7-stage research approach
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E5E9EF] divide-y divide-[#E5E9EF]">
              {PHILOSOPHY_PRINCIPLES.map((item) => (
                <div key={item.number} className="p-6 sm:p-7 flex items-start gap-5">
                  <span className="font-mono text-xs font-semibold text-[#B39457] tabular-nums pt-1 shrink-0">
                    {item.number}.
                  </span>
                  <div className="space-y-1.5">
                    <h3 className="font-serif text-lg sm:text-xl font-semibold text-[#172B4D]">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#526174]">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. MARKET COVERAGE — EQUITY CASH, FUTURES & OPTIONS, MARKET INTELLIGENCE */}
      <section className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24 border-b border-[#E5E9EF]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-[#8E733E]">Market Coverage Architecture</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#172B4D]">
              Structured coverage across Indian cash and derivative segments.
            </h2>
          </div>
          <Link
            to="/research-categories"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#172B4D] hover:text-[#8E733E] transition-colors whitespace-nowrap shrink-0"
          >
            View all research categories
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {COVERAGE_DIVISIONS.map((division) => (
            <div
              key={division.id}
              className="bg-[#FFFFFF] border border-[#E5E9EF] p-7 flex flex-col justify-between space-y-6"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E9EF] pb-4">
                  <h3 className="font-serif text-2xl font-semibold text-[#172B4D]">
                    {division.title}
                  </h3>
                  <span className="font-mono text-xs text-[#B39457] tabular-nums">
                    {division.code}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-[#526174]">{division.description}</p>

                <ul className="divide-y divide-[#E5E9EF] border-t border-b border-[#E5E9EF]">
                  {division.hompageTags.map((tag) => (
                    <li
                      key={tag}
                      className="py-2.5 flex items-center justify-between text-sm text-[#182230]"
                    >
                      <span>{tag}</span>
                      <span className="text-[11px] font-mono text-[#526174]">
                        {division.id === 'market_intelligence' ? 'Educational' : 'Configurable'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={`/research-categories#${division.id}`}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#172B4D] hover:text-[#8E733E] transition-colors"
              >
                Explore {division.title} scope
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>

        <p className="mt-6 text-xs text-[#526174]">
          Note: All research categories are configurable for future administration. Actionable
          stock-specific recommendations and live trading calls are not distributed in the public
          development version.
        </p>
      </section>

      {/* 5. INTERACTIVE DEMONSTRATION ANALYTICS */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24">
          <div className="max-w-2xl space-y-3 mb-10">
            <p className="text-xs font-medium text-[#8E733E]">
              Quantitative Visualisation Preview
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#172B4D]">
              Comparing cyclical behaviour and drawdown profiles.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
              Inspect how different market factor baskets exhibit contrasting volatility and peak
              drawdowns over multi-year cycles using clearly labelled synthetic demonstration data.
            </p>
          </div>
          <MarketIntelligenceChart />
        </div>
      </section>

      {/* 6. WHY ALFA RESEARCH */}
      <section className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24 border-b border-[#E5E9EF]">
        <div className="max-w-2xl space-y-3 mb-12">
          <p className="text-xs font-medium text-[#8E733E]">Why ALFA RESEARCH</p>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#172B4D]">
            Institutional discipline built into every stage of communication.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10">
          {WHY_ALFA_PILLARS.map((pillar) => (
            <div key={pillar.code} className="space-y-2.5 pt-5 border-t border-[#E5E9EF]">
              <span className="font-mono text-xs font-semibold text-[#B39457] tabular-nums">
                {pillar.code}.
              </span>
              <h3 className="font-serif text-xl font-semibold text-[#172B4D]">{pillar.title}</h3>
              <p className="text-sm leading-relaxed text-[#526174]">{pillar.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 7. INSIGHTS PREVIEW */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#8E733E]">
                Market Insights · Sample Educational Content
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#172B4D]">
                Foundational educational publications.
              </h2>
            </div>
            <Link
              to="/insights"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#172B4D] hover:text-[#8E733E] transition-colors whitespace-nowrap shrink-0"
            >
              Read all monographs
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Featured Monograph */}
            <article className="lg:col-span-6 bg-[#FFFFFF] border border-[#E5E9EF] p-7 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
                  <span className="font-medium text-[#8E733E]">{leadArticle.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{leadArticle.publishedDate}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{leadArticle.readTimeMinutes} min read</span>
                </div>
                <h3 className="font-serif text-2xl sm:text-3xl font-semibold leading-snug text-[#172B4D]">
                  <Link
                    to={`/insights/${leadArticle.slug}`}
                    className="hover:underline decoration-[#B39457] underline-offset-4"
                  >
                    {leadArticle.title}
                  </Link>
                </h3>
                <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
                  {leadArticle.excerpt}
                </p>
                <ul className="space-y-2 pt-2 border-t border-[#E5E9EF] text-xs text-[#526174]">
                  {leadArticle.keyTakeaways.map((point, idx) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <span className="font-mono text-[#B39457] tabular-nums">0{idx + 1}.</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={`/insights/${leadArticle.slug}`}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#172B4D] hover:text-[#8E733E] transition-colors"
              >
                Read sample monograph
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </article>

            {/* Remaining 4 Sample Educational Monographs */}
            <div className="lg:col-span-6 bg-[#FFFFFF] border border-[#E5E9EF] divide-y divide-[#E5E9EF]">
              {secondaryArticles.map((article) => (
                <article key={article.id} className="p-6 space-y-2 hover:bg-[#FAFAF7] transition-colors">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
                    <span className="font-medium text-[#8E733E]">{article.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.publishedDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{article.readTimeMinutes} min read</span>
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-[#172B4D]">
                    <Link
                      to={`/insights/${article.slug}`}
                      className="hover:underline decoration-[#B39457] underline-offset-4"
                    >
                      {article.title}
                    </Link>
                  </h3>
                  <p className="text-sm leading-relaxed text-[#526174]">{article.excerpt}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. MEMBERSHIP PREVIEW */}
      <section className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24 border-b border-[#E5E9EF]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Future Member Platform</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#172B4D]">
              Structured research access, member dashboards, and personalised account management.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
              ALFA RESEARCH is architected to expand into a dedicated member portal offering
              segmented research coverage across Equity Cash, Futures &amp; Options, and Combined
              Research—alongside personal watchlists, immutable historical archives, and
              notifications. Paid subscriptions remain disabled until the compliance activation
              gate is satisfied.
            </p>
            <div className="pt-2">
              <Link
                to="/membership"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] transition-colors rounded-sm whitespace-nowrap shrink-0"
              >
                Explore Membership
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#FAFAF7] border border-[#E5E9EF] p-7 space-y-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#8E733E]">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Configurable Entitlements · Compliance Gated</span>
            </div>
            <dl className="divide-y divide-[#E5E9EF] text-sm">
              <div className="py-3 flex items-center justify-between">
                <dt className="font-medium text-[#182230]">Educational Access</dt>
                <dd className="text-xs font-mono text-[#16845B]">Open (INR 0)</dd>
              </div>
              <div className="py-3 flex items-center justify-between">
                <dt className="font-medium text-[#182230]">Equity Cash</dt>
                <dd className="text-xs font-mono text-[#526174]">Gated Pending Approval</dd>
              </div>
              <div className="py-3 flex items-center justify-between">
                <dt className="font-medium text-[#182230]">Futures &amp; Options</dt>
                <dd className="text-xs font-mono text-[#526174]">Gated Pending Approval</dd>
              </div>
              <div className="py-3 flex items-center justify-between">
                <dt className="font-medium text-[#182230]">Combined Research</dt>
                <dd className="text-xs font-mono text-[#526174]">Gated Pending Approval</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* 9. FINAL CTA */}
      <section className="bg-[#172B4D] text-white">
        <div className="max-w-[1240px] mx-auto px-6 py-20 lg:py-24 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium tracking-[0.06em] text-[#B39457]">
              ALFA RESEARCH · General Enquiries
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-white">
              Approach the Markets with a Clearer Perspective.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#E5E9EF]/85">
              Connect with our general enquiry desk regarding platform development, educational
              resources, or compliance disclosures.
            </p>
          </div>

          <div className="shrink-0">
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 px-7 py-3.5 text-sm font-semibold text-[#172B4D] bg-[#FFFFFF] hover:bg-[#FAFAF7] transition-colors rounded-sm whitespace-nowrap shrink-0"
            >
              Get in Touch
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
