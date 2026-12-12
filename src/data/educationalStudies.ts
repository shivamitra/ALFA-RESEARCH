import { MARKET_INSIGHTS_ARTICLES } from './articles';
import { COVERAGE_DIVISIONS } from './researchCategories';
import { ILLUSTRATIVE_MARKET_SERIES } from './demoMarketData';
import type { EducationalStudy } from '../types/domain';

const MARKET_INTELLIGENCE_DIVISION = COVERAGE_DIVISIONS.find(
  (div) => div.id === 'market_intelligence'
);

const FRAMEWORK_MODULES: EducationalStudy[] = [
  {
    id: 'fw-equity-structure',
    slug: 'framework-equity-evaluation-checklist',
    kind: 'framework',
    title: 'Cash Equity Evaluation Framework (Educational)',
    subtitle:
      'How multi-quarter financial durability, governance footnotes, and structural invalidation zones are documented before evaluating any NSE or BSE business.',
    category: 'Framework Modules',
    readTimeMinutes: 6,
    horizon: 'Educational Template (Multi-Timeframe)',
    riskClassification: 'Educational / Informational',
    publishedLabel: 'Educational Methodology Module',
    seriesId: ILLUSTRATIVE_MARKET_SERIES[0]?.id,
    excerpt:
      'A structured walkthrough of the 7-stage ALFA RESEARCH analytical checklist covering balance-sheet cash conversion, valuation margin-of-safety concepts, and written thesis invalidation criteria.',
    keyTakeaways: [
      'Separate business quality analysis from short-term market price fluctuations.',
      'Audit cash-flow conversion, debt covenants, and related-party footnotes before forming any qualitative view.',
      'Document objective thesis invalidation conditions in writing prior to monitoring an instrument.',
    ],
    sections: [
      {
        heading: 'Stage 1–3: Business Durability & Governance Screen',
        paragraphs: [
          'Sound equity research begins with audited statutory filings rather than price charts alone. Analysts review multi-year return on incremental invested capital, working-capital discipline, promoter pledge disclosures, and auditor remarks.',
          'Identifying balance-sheet fragility early prevents mistaking cyclical earnings expansion for durable structural compounding.',
        ],
        marginNote: {
          label: 'Governance Check',
          text: 'Compare operating cash flow cumulatively against reported net profit across at least five financial years.',
        },
      },
      {
        heading: 'Stage 4–7: Structural Zones & Written Invalidation',
        paragraphs: [
          'Rather than forecasting target prices with false precision, structured documentation states the scenario assumptions under which a thesis holds—and the exact operational or technical breakdown that invalidates the view.',
          'During Development / Educational Mode, this module presents methodology only and issues no stock-specific recommendations.',
        ],
      },
    ],
    disclaimerNote:
      'Educational methodology module only. Illustrative series shown alongside this framework are synthetic demonstrations and do not represent real market performance or investment advice.',
  },
  {
    id: 'fw-volatility-drawdown',
    slug: 'framework-volatility-and-drawdown-mechanics',
    kind: 'framework',
    title: 'Cyclicality, Drawdowns & Volatility Regimes (Illustrative)',
    subtitle:
      'Comparing synthetic large-cap, cyclical capex, and defensive cash-flow baskets to illustrate why drawdown math shapes risk budgeting.',
    category: 'Framework Modules',
    readTimeMinutes: 5,
    horizon: 'Educational Case Study (36-Month Synthetic)',
    riskClassification: 'Educational / Informational',
    publishedLabel: 'Illustrative Analytical Study',
    seriesId: ILLUSTRATIVE_MARKET_SERIES[1]?.id,
    excerpt:
      'Demonstrates how higher cyclical amplitude alters peak-to-trough drawdowns and why ATR-scaled risk budgeting keeps capital variance bounded across regimes.',
    keyTakeaways: [
      'Cyclical sectors exhibit steeper interim drawdowns even when multi-year directional drift is positive.',
      'Position-sizing discipline scales exposure down when realised volatility expands.',
      'Synthetic series isolate mathematical behaviour without making claims about live securities.',
    ],
    sections: [
      {
        heading: 'Comparing Regime Amplitude Across Baskets',
        paragraphs: [
          'In calm liquidity regimes, broad indices experience shallower retracements. In capex-heavy or rate-sensitive segments, interim drawdowns widen materially—demanding smaller position sizing and wider structural buffers.',
          'Reviewing synthetic drawdown profiles helps learners calibrate expectations before studying live market histories.',
        ],
        marginNote: {
          label: 'Risk Reminder',
          text: 'Illustrative baskets are generated deterministically (Base = 100) strictly for classroom-style educational inspection.',
        },
      },
    ],
    disclaimerNote:
      'Synthetic demonstration study. Contains zero actual historical fund returns, backtested recommendations, or live security calls.',
  },
  ...(MARKET_INTELLIGENCE_DIVISION?.items.map((item, idx) => ({
    id: `fw-${item.id}`,
    slug: `framework-${item.id}`,
    kind: 'framework' as const,
    title: `${item.name} — Study Framework`,
    subtitle: item.summary,
    category: 'Framework Modules',
    readTimeMinutes: 4,
    horizon: item.horizon,
    riskClassification: item.riskProfile,
    publishedLabel: `Educational Module · ${item.code}`,
    seriesId: ILLUSTRATIVE_MARKET_SERIES[idx % ILLUSTRATIVE_MARKET_SERIES.length]?.id,
    excerpt: `${item.summary} Analytical focus: ${item.analyticalFocus}`,
    keyTakeaways: item.useCases,
    sections: [
      {
        heading: 'Analytical Focus & Coverage Discipline',
        paragraphs: [
          item.summary,
          `Primary analytical lens: ${item.analyticalFocus}. All concepts are documented transparently for member literacy while regulated stock-specific calls remain locked.`,
        ],
        marginNote: {
          label: `${item.code} Horizon`,
          text: `Typical educational review horizon: ${item.horizon}. Risk profile: ${item.riskProfile}.`,
        },
      },
    ],
    disclaimerNote:
      'Educational coverage documentation only. Does not constitute investment advice or active research distribution.',
  })) ?? []),
];

const MONOGRAPH_STUDIES: EducationalStudy[] = MARKET_INSIGHTS_ARTICLES.map((article) => ({
  id: article.id,
  slug: article.slug,
  kind: 'monograph',
  title: article.title,
  subtitle: article.subtitle,
  category: article.category,
  readTimeMinutes: article.readTimeMinutes,
  riskClassification: 'Educational / Informational',
  publishedLabel: article.publishedDate,
  excerpt: article.excerpt,
  keyTakeaways: article.keyTakeaways,
  sections: article.sections,
  disclaimerNote: article.disclaimerNote,
  imageUrl: article.imageUrl,
  imageCaption: article.imageCaption,
}));

export const CORE_EDUCATIONAL_STUDIES: EducationalStudy[] = [
  ...MONOGRAPH_STUDIES,
  ...FRAMEWORK_MODULES,
];

export const EDUCATIONAL_LIBRARY_CATEGORIES = [
  'All',
  'Market Structure',
  'Risk Management',
  'Technical Analysis',
  'Derivatives Education',
  'Volatility & Regimes',
  'Framework Modules',
] as const;

export function mergeEducationalStudies(
  firestoreArticles: EducationalStudy[],
  illustrativeDemos: EducationalStudy[]
): EducationalStudy[] {
  const seenSlugs = new Set<string>();
  const combined: EducationalStudy[] = [];

  for (const study of [
    ...illustrativeDemos,
    ...firestoreArticles,
    ...CORE_EDUCATIONAL_STUDIES,
  ]) {
    if (!seenSlugs.has(study.slug)) {
      seenSlugs.add(study.slug);
      combined.push(study);
    }
  }
  return combined;
}

export function findEducationalStudyBySlug(
  slug: string | undefined,
  extraStudies: EducationalStudy[] = []
): EducationalStudy | undefined {
  if (!slug) return undefined;
  return (
    extraStudies.find((s) => s.slug === slug) ??
    CORE_EDUCATIONAL_STUDIES.find((s) => s.slug === slug)
  );
}
