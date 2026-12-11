/**
 * Configurable research coverage taxonomy for ALFA RESEARCH.
 * Structured so future Firestore / Admin Console documents can manage
 * category visibility, descriptions, and entitlements dynamically.
 *
 * NOTE: Product categories listed here describe the planned research architecture
 * and do NOT indicate active distribution of stock-specific recommendations.
 */

export type CoverageDivisionId = 'equity_cash' | 'futures_options' | 'market_intelligence';

export interface ResearchSubCategory {
  id: string;
  code: string;
  name: string;
  division: CoverageDivisionId;
  horizon: string;
  summary: string;
  analyticalFocus: string;
  useCases: string[];
  riskProfile: string;
  enabledInEducationalMode: boolean;
}

export interface CoverageDivision {
  id: CoverageDivisionId;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  hompageTags: string[];
  items: ResearchSubCategory[];
}

export const ANALYTICAL_DIMENSIONS = [
  {
    id: 'equity-research',
    code: '01',
    title: 'Equity Research',
    description:
      'Structured evaluation of NSE and BSE listed businesses across intraday, BTST, swing, and multi-quarter delivery horizons.',
    link: '/research-categories#equity_cash',
  },
  {
    id: 'derivatives-research',
    code: '02',
    title: 'Derivatives Research',
    description:
      'Disciplined frameworks for Nifty, Bank Nifty, Fin Nifty, stock futures, and options structures accounting for volatility and expiry decay.',
    link: '/research-categories#futures_options',
  },
  {
    id: 'technical-analysis',
    code: '03',
    title: 'Technical Analysis',
    description:
      'Multi-timeframe market structure, volume profile, institutional support-resistance zones, and invalidation level mapping.',
    link: '/research-categories#market_intelligence',
  },
  {
    id: 'market-outlook',
    code: '04',
    title: 'Market Outlook',
    description:
      'Periodic macroeconomic liquidity commentary, domestic institutional flow tracking, and broad Indian index regime assessments.',
    link: '/insights',
  },
  {
    id: 'sector-intelligence',
    code: '05',
    title: 'Sector Intelligence',
    description:
      'Relative strength rotation studies across banking, industrials, IT, manufacturing, and domestic consumption cycles.',
    link: '/research-categories#market_intelligence',
  },
  {
    id: 'trading-education',
    code: '06',
    title: 'Trading Education',
    description:
      'Plain-language educational monographs covering market structure, drawdown mathematics, volatility regimes, and risk discipline.',
    link: '/insights',
  },
] as const;

export const COVERAGE_DIVISIONS: CoverageDivision[] = [
  {
    id: 'equity_cash',
    code: '01',
    title: 'Equity Cash',
    subtitle: 'Cash-market equity frameworks across short, medium, and positional horizons',
    description:
      'Designed for participants studying NSE and BSE cash equities with structured entry zones, defined thesis invalidation levels, and transparent horizon framing.',
    hompageTags: ['Intraday Research', 'BTST Research', 'Swing Research', 'Delivery Research'],
    items: [
      {
        id: 'eq-intraday',
        code: 'EC-01',
        name: 'Intraday Research',
        division: 'equity_cash',
        horizon: 'Single Trading Session',
        summary:
          'Session-level price-structure and liquidity-zone analysis focused on high-volume NSE cash equities with strict risk invalidation.',
        analyticalFocus: 'Opening range structure, VWAP deviation, intraday breadth, and relative volume.',
        useCases: [
          'Understanding same-day momentum and mean-reversion structure',
          'Studying tight stop-loss placement and intraday liquidity risk',
          'Evaluating sector-led relative strength during Indian market hours',
        ],
        riskProfile: 'High (Intraday volatility & execution sensitivity)',
        enabledInEducationalMode: false,
      },
      {
        id: 'eq-btst',
        code: 'EC-02',
        name: 'BTST Research',
        division: 'equity_cash',
        horizon: '1 – 2 Trading Sessions',
        summary:
          'Buy-Today-Sell-Tomorrow analytical framework assessing closing-hour institutional accumulation and overnight gap risk.',
        analyticalFocus: 'Closing auction strength, breakout confirmation, and overnight global cue sensitivity.',
        useCases: [
          'Analysing late-session breakouts backed by delivery volume',
          'Accounting for overnight gap risk and position sizing limits',
          'Documenting next-session follow-through criteria',
        ],
        riskProfile: 'High (Overnight gap exposure)',
        enabledInEducationalMode: false,
      },
      {
        id: 'eq-swing',
        code: 'EC-03',
        name: 'Swing Research',
        division: 'equity_cash',
        horizon: '5 – 25 Trading Sessions',
        summary:
          'Multi-day technical and catalyst-aware studies targeting structured trend continuations and range-to-trend transitions.',
        analyticalFocus: 'Daily/weekly trend alignment, base breakouts, sector tailwinds, and ATR-calibrated risk.',
        useCases: [
          'Participating in multi-week directional price structures without constant screen monitoring',
          'Combining fundamental earnings catalysts with technical structure',
          'Tracking documented trailing risk levels across swing legs',
        ],
        riskProfile: 'Moderately High',
        enabledInEducationalMode: false,
      },
      {
        id: 'eq-delivery',
        code: 'EC-04',
        name: 'Delivery Research',
        division: 'equity_cash',
        horizon: '3 – 24+ Months',
        summary:
          'Fundamental and structural equity studies built on audited financial filings, capital allocation quality, and valuation discipline.',
        analyticalFocus: 'Cash-flow conversion, ROIIC, governance footnotes, and mid-cycle valuation margins.',
        useCases: [
          'Evaluating multi-quarter business compounding and balance-sheet durability',
          'Reviewing documented valuation ranges and corporate governance checks',
          'Monitoring quarterly results against written thesis milestones',
        ],
        riskProfile: 'Moderate to Moderately High',
        enabledInEducationalMode: false,
      },
    ],
  },
  {
    id: 'futures_options',
    code: '02',
    title: 'Futures & Options',
    subtitle: 'Index and stock derivatives structured around volatility, Greeks, and expiry mechanics',
    description:
      'Structured analytical coverage for Indian F&O markets covering Nifty, Bank Nifty, Fin Nifty, and liquid stock derivatives—grounded in implied volatility, open-interest context, and strict downside boundaries.',
    hompageTags: [
      'Nifty',
      'Bank Nifty',
      'Fin Nifty',
      'Stock Options',
      'Stock Futures',
      'Expiry Research',
    ],
    items: [
      {
        id: 'fo-index-options',
        code: 'FO-01',
        name: 'Index Options (Nifty, Bank Nifty, Fin Nifty)',
        division: 'futures_options',
        horizon: 'Intraday to Weekly / Monthly Cycle',
        summary:
          'Structured option-chain, implied volatility, and directional/defined-risk framework across India’s three primary benchmark indices.',
        analyticalFocus: 'India VIX regime, PCR shifts, strike open-interest concentration, and theta decay.',
        useCases: [
          'Studying Nifty, Bank Nifty, and Fin Nifty structural support and resistance zones',
          'Understanding option pricing sensitivity to volatility expansion and contraction',
          'Structuring defined-risk views rather than unhedged speculation',
        ],
        riskProfile: 'High (Leverage & time-decay risk)',
        enabledInEducationalMode: false,
      },
      {
        id: 'fo-stock-options',
        code: 'FO-02',
        name: 'Stock Options',
        division: 'futures_options',
        horizon: '1 – 15 Trading Sessions',
        summary:
          'Liquidity-screened single-stock option analysis focusing on high-participation F&O constituents around clean technical inflections.',
        analyticalFocus: 'Bid-ask liquidity depth, IV percentile, event-calendar awareness, and underlying trend.',
        useCases: [
          'Evaluating event-driven volatility around quarterly results without overpaying for premium',
          'Filtering liquid strikes to reduce execution slippage',
          'Aligning option maturity selection with realistic underlying move horizons',
        ],
        riskProfile: 'High (Elevated premium decay & gap sensitivity)',
        enabledInEducationalMode: false,
      },
      {
        id: 'fo-stock-futures',
        code: 'FO-03',
        name: 'Stock Futures',
        division: 'futures_options',
        horizon: '2 – 20 Trading Sessions',
        summary:
          'Positional futures analysis integrating cash-market trend structure, futures basis, rollover data, and open-interest buildup.',
        analyticalFocus: 'Long/short buildup classification, cost-of-carry basis, margin discipline, and stop levels.',
        useCases: [
          'Analysing institutional futures positioning alongside spot volume',
          'Managing leveraged mark-to-market risk with explicit exit triggers',
          'Monitoring monthly rollover cost and concentration trends',
        ],
        riskProfile: 'High (Mark-to-market leverage risk)',
        enabledInEducationalMode: false,
      },
      {
        id: 'fo-expiry',
        code: 'FO-04',
        name: 'Expiry Research',
        division: 'futures_options',
        horizon: 'Weekly & Monthly Expiry Sessions',
        summary:
          'Dedicated expiry-session analytical commentary examining gamma acceleration, max-pain shifts, and late-session short-covering mechanics.',
        analyticalFocus: 'Intraday gamma exposure, strike pin behaviour, and rapid liquidity shifts.',
        useCases: [
          'Understanding why option prices behave non-linearly during final expiry hours',
          'Identifying elevated gamma-risk zones to avoid unmanaged tail exposure',
          'Reviewing post-expiry settlement structure and rollover transitions',
        ],
        riskProfile: 'Very High (Gamma & rapid repricing risk)',
        enabledInEducationalMode: false,
      },
    ],
  },
  {
    id: 'market_intelligence',
    code: '03',
    title: 'Market Intelligence',
    subtitle: 'Cross-market analytical briefings, sector rotation, and technical context',
    description:
      'Foundational market commentary and educational research publications designed to frame broader Indian market conditions before evaluating any individual instrument.',
    hompageTags: [
      'Technical Analysis',
      'Sector Analysis',
      'Market Outlook',
      'Weekly Research Reports',
    ],
    items: [
      {
        id: 'mi-technical',
        code: 'MI-01',
        name: 'Technical Analysis',
        division: 'market_intelligence',
        horizon: 'Multi-Timeframe',
        summary:
          'Objective structural chart frameworks studying market regimes, support-resistance polarity, breadth indicators, and volatility compression.',
        analyticalFocus: 'Higher-timeframe market structure, advance-decline breadth, and volatility bands.',
        useCases: [
          'Distinguishing trending regimes from range-bound consolidation phases',
          'Mapping objective chart invalidation levels without indicator clutter',
          'Building repeatable pre-market analytical checklists',
        ],
        riskProfile: 'Educational / Informational',
        enabledInEducationalMode: true,
      },
      {
        id: 'mi-sector',
        code: 'MI-02',
        name: 'Sector Analysis',
        division: 'market_intelligence',
        horizon: 'Monthly / Quarterly',
        summary:
          'Comparative studies across NSE sectoral indices examining relative performance, earnings breadth, and institutional capital rotation.',
        analyticalFocus: 'Relative strength vs Nifty 50, valuation dispersion, and macroeconomic drivers.',
        useCases: [
          'Identifying leading versus lagging domestic sectors over rolling quarters',
          'Understanding interest-rate and commodity sensitivities by industry group',
          'Avoiding concentrated exposure to deteriorating cyclical industries',
        ],
        riskProfile: 'Educational / Informational',
        enabledInEducationalMode: true,
      },
      {
        id: 'mi-outlook',
        code: 'MI-03',
        name: 'Market Outlook',
        division: 'market_intelligence',
        horizon: 'Weekly & Monthly',
        summary:
          'Macroeconomic and market-regime briefings synthesising RBI liquidity conditions, FII/DII flow trends, and sovereign yield signals.',
        analyticalFocus: 'System liquidity, credit spreads, global dollar/yield context, and volatility regime.',
        useCases: [
          'Calibrating overall risk posture when market volatility regimes shift',
          'Interpreting central-bank policy transmission for Indian financial sectors',
          'Maintaining calm macro perspective during headline-driven swings',
        ],
        riskProfile: 'Educational / Informational',
        enabledInEducationalMode: true,
      },
      {
        id: 'mi-weekly',
        code: 'MI-04',
        name: 'Weekly Research Reports',
        division: 'market_intelligence',
        horizon: 'Published Weekly (Structured Dossier)',
        summary:
          'Consolidated weekend briefings reviewing benchmark index structure, sectoral leadership, upcoming macro calendars, and key educational notes.',
        analyticalFocus: 'Weekly closing breadth, multi-asset intermarket cues, and structured event checklists.',
        useCases: [
          'Preparing for the upcoming trading week with a single structured briefing',
          'Reviewing documented market regime changes across consecutive weeks',
          'Building an archived institutional perspective over time',
        ],
        riskProfile: 'Educational / Informational',
        enabledInEducationalMode: true,
      },
    ],
  },
];
