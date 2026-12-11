import type { Article } from '../types/domain';
import { BRAND } from '../config/brand';

export const MARKET_INSIGHTS_ARTICLES: Article[] = [
  {
    id: 'art-01',
    slug: 'understanding-market-structure',
    title: 'Understanding Market Structure',
    subtitle:
      'How institutional order flow, higher-timeframe swing sequences, and liquidity phases distinguish trending environments from distribution ranges.',
    category: 'Market Structure',
    publishedDate: 'Sample Educational Monograph',
    readTimeMinutes: 7,
    featured: true,
    imageUrl: BRAND.assets.indiaInfrastructure,
    imageCaption:
      'Fig. 1 — Sample educational illustration: structural market cycles unfold through accumulation, expansion, and consolidation phases.',
    excerpt:
      'Before applying any indicator or fundamental screen, disciplined market analysts identify the prevailing market structure. This educational guide explains how swing highs, swing lows, and breadth participation define the trading context.',
    keyTakeaways: [
      'Separate higher-timeframe trend direction from lower-timeframe noise before evaluating any chart.',
      'Confirm structural breakouts with participation breadth and volume expansion rather than single-candle moves.',
      'Recognise range-bound balance areas where breakout strategies historically experience frequent whipsaws.',
    ],
    sections: [
      {
        heading: 'Why Context Precedes Instrument Selection',
        paragraphs: [
          'Financial markets spend a substantial portion of time shifting between directional trends and horizontal consolidation. Applying a trend-following mindset inside a balanced trading range—or fading a genuine institutional trend—leads to avoidable analytical errors.',
          'Market structure analysis starts by mapping clear sequences of swing highs and swing lows on weekly and daily timeframes. A series of higher highs and higher lows indicates constructive demand absorption, whereas a breakdown below a prior structural pivot warns that supply has overtaken demand.',
        ],
        marginNote: {
          label: 'Analytical Note 01',
          text: 'Always map weekly structure first. Daily setups aligned with weekly structure carry cleaner context than counter-trend signals.',
        },
      },
      {
        heading: 'Distinguishing Structural Shifts from Routine Pullbacks',
        paragraphs: [
          'Not every red session reverses an uptrend, and not every rebound ends a decline. Objective market structure defines the exact price pivot whose breach invalidates the prevailing sequence. Until that structural reference level breaks on a closing basis, counter-moves are treated as secondary retracements.',
          'Pairing price structure with NSE advance-decline breadth and sectoral participation helps clarify whether benchmark index strength reflects broad institutional buying or narrow leadership.',
        ],
        marginNote: {
          label: 'Breadth Check',
          text: 'Compare benchmark index structure against equal-weighted sector breadth to detect hidden divergence early.',
        },
      },
      {
        heading: 'Documenting Structural Bias Objectively',
        paragraphs: [
          'In structured financial research, market context is written down before any specific instrument is reviewed. Recording whether the current environment is trending, transitional, or range-bound creates an objective benchmark against which future decisions can be audited.',
        ],
      },
    ],
    disclaimerNote:
      'Sample educational demonstration content. Provided strictly to explain general market structure concepts—not investment advice or a security recommendation.',
  },
  {
    id: 'art-02',
    slug: 'the-role-of-risk-management-in-trading',
    title: 'The Role of Risk Management in Trading',
    subtitle:
      'Drawdown asymmetry, position sizing discipline, and why defining thesis invalidation upfront protects long-term capital.',
    category: 'Risk Management',
    publishedDate: 'Sample Educational Monograph',
    readTimeMinutes: 6,
    imageUrl: BRAND.assets.methodologyDesk,
    imageCaption:
      'Fig. 2 — Sample educational illustration: written invalidation criteria and position-sizing limits precede execution.',
    excerpt:
      'Losses compound asymmetrically: a 50% drawdown requires a 100% recovery merely to return to capital parity. This monograph outlines the structural mechanics of risk budgeting, stop-loss placement, and exposure limits.',
    keyTakeaways: [
      'Define maximum acceptable loss per idea as a fixed fraction of total capital before entering a position.',
      'Place invalidation levels at logical structural points rather than arbitrary round rupee numbers.',
      'Control correlated exposure across stocks in the same Indian sector so a single macro shock cannot compound losses.',
    ],
    sections: [
      {
        heading: 'The Mathematics of Asymmetric Recovery',
        paragraphs: [
          'Most market participants devote disproportionate energy to estimating upside potential while leaving downside risk undefined. Yet capital preservation governs survival across inevitable losing streaks. A 10% decline requires an 11.1% gain to recover; a 33% decline demands 50%; a 50% decline demands 100%.',
          'Risk management is therefore not an afterthought attached to a market view—it is the core engineering layer that keeps analytical variance from turning into permanent capital impairment.',
        ],
        marginNote: {
          label: 'Drawdown Reference',
          text: '10% loss → +11.1% needed · 25% loss → +33.3% needed · 50% loss → +100.0% needed to break even.',
        },
      },
      {
        heading: 'Risk-First Position Sizing and Correlation Awareness',
        paragraphs: [
          'Consistent risk per idea means position size shrinks automatically when an instrument exhibits wider volatility or requires a farther structural stop-loss. Holding five separate banking equities simultaneously does not represent five independent bets—it represents concentrated exposure to a single interest-rate and credit cycle factor.',
          'Institutional research records state risk classification, invalidation triggers, and horizon assumptions transparently at publication so every review can be evaluated without hindsight distortion.',
        ],
      },
    ],
    disclaimerNote:
      'Sample educational demonstration content. Risk management frameworks support disciplined analysis and do not guarantee outcomes or eliminate market risk.',
  },
  {
    id: 'art-03',
    slug: 'reading-support-and-resistance',
    title: 'Reading Support and Resistance',
    subtitle:
      'Interpreting institutional supply-demand zones, role-reversal polarity, and volume confirmation without chart clutter.',
    category: 'Technical Analysis',
    publishedDate: 'Sample Educational Monograph',
    readTimeMinutes: 6,
    imageUrl: BRAND.assets.researchLibrary,
    imageCaption:
      'Fig. 3 — Sample educational illustration: support and resistance function as liquidity zones rather than razor-thin lines.',
    excerpt:
      'Support and resistance levels reflect collective market memory where buyers or sellers previously transacted significant volume. Learn how analysts evaluate zone quality, retests, and failed breakouts.',
    keyTakeaways: [
      'Treat support and resistance as price zones defined by prior volume clusters rather than exact single ticks.',
      'Observe polarity flips—when prior resistance absorbs selling pressure and acts as new support.',
      'Recognise that repeated tests of the same level often weaken rather than strengthen resting liquidity.',
    ],
    sections: [
      {
        heading: 'Zones of Institutional Memory',
        paragraphs: [
          'Support forms where institutional demand repeatedly absorbs available supply, halting declines. Resistance forms where overhead supply caps rallies. Because large orders are executed across price bands rather than at a single price point, treating levels as compact zones avoids false precision.',
          'High-conviction zones typically share three traits: visible multi-week inflection history, elevated historical volume near the pivot, and decisive price departure away from the area.',
        ],
        marginNote: {
          label: 'Chart Discipline',
          text: 'Two or three major weekly zones provide sharper clarity than twenty overlapping minor intraday lines.',
        },
      },
      {
        heading: 'Breakouts, Polarity Shifts, and Failed Moves',
        paragraphs: [
          'When price breaks decisively above established resistance on strong participation and subsequently holds that band on a retest, market participants observe a polarity shift. Conversely, a rapid snap-back inside the prior range signals a failed breakout—often trapping late momentum buyers and creating sharp counter-moves.',
        ],
      },
    ],
    disclaimerNote:
      'Sample educational demonstration content. Technical frameworks illustrate historical price behaviour and do not predict future returns.',
  },
  {
    id: 'art-04',
    slug: 'understanding-futures-and-options',
    title: 'Understanding Futures and Options',
    subtitle:
      'A foundational guide to Indian F&O contract mechanics, leverage symmetry, option time decay, and implied volatility.',
    category: 'Derivatives Education',
    publishedDate: 'Sample Educational Monograph',
    readTimeMinutes: 8,
    excerpt:
      'Derivatives on Nifty, Bank Nifty, Fin Nifty, and liquid NSE stocks offer precision hedging and structured payoff profiles—yet carry distinct leverage, margin, and expiry risks that require rigorous comprehension.',
    keyTakeaways: [
      'Futures carry linear mark-to-market exposure where leverage magnifies both gains and losses equally.',
      'Option buyers face non-linear payoff asymmetry alongside continuous time decay (theta) and volatility repricing (vega).',
      'Weekly and monthly Indian index expiries introduce heightened gamma sensitivity near at-the-money strikes.',
    ],
    sections: [
      {
        heading: 'Linear Futures vs Non-Linear Options',
        paragraphs: [
          'A futures contract obligates both parties to settle price differences daily through mark-to-market margins. Because initial margin represents a fraction of notional contract value, small percentage shifts in the underlying stock or index produce amplified swings in account equity.',
          'Options introduce asymmetry. The option buyer pays a finite upfront premium for a right without obligation, while the option writer receives premium in exchange for assuming defined or undefined obligation risk. Understanding intrinsic value versus extrinsic time value is mandatory before studying any options structure.',
        ],
        marginNote: {
          label: 'Derivatives Risk Note',
          text: 'Being directionally right on an index move can still result in an option loss if implied volatility collapses or time decay outpaces price movement.',
        },
      },
      {
        heading: 'Expiry Mechanics and Liquidity Discipline',
        paragraphs: [
          'In India’s active index and stock options markets, bid-ask spreads, contract lot sizes, and physical delivery margin rules (for stock F&O entering expiry week) materially affect real-world execution. Analytical frameworks therefore filter strictly for liquid strikes and account for expiry-week gamma acceleration.',
        ],
      },
    ],
    disclaimerNote:
      'Sample educational demonstration content. Derivatives involve substantial risk of loss and are not suitable for every market participant.',
  },
  {
    id: 'art-05',
    slug: 'how-market-volatility-changes-trading-conditions',
    title: 'How Market Volatility Changes Trading Conditions',
    subtitle:
      'Why static stop-loss distances and fixed expectations break down when volatility regimes expand or compress.',
    category: 'Volatility & Regimes',
    publishedDate: 'Sample Educational Monograph',
    readTimeMinutes: 6,
    excerpt:
      'Market behaviour in a low-volatility grind differs fundamentally from a high-volatility macro repricing phase. This educational study examines ATR scaling, India VIX regimes, and adaptive risk framing.',
    keyTakeaways: [
      'Volatility clusters in regimes: quiet compression phases frequently precede sharp directional expansion.',
      'Static stop-loss distances get stopped out prematurely during high-ATR sessions unless position size is scaled down.',
      'Implied volatility shifts around policy events or earnings releases reprice option premiums independently of spot direction.',
    ],
    sections: [
      {
        heading: 'Quiet Regimes vs Turbulent Regimes',
        paragraphs: [
          'When average daily index ranges sit near 0.6%, disciplined breakouts tend to follow through smoothly and intraday noise remains contained. When global yield shocks or policy surprises push daily ranges above 1.8%, stop-runs intensify, overnight gaps widen, and correlations across equities converge toward one.',
          'Monitoring Average True Range (ATR) alongside India VIX provides an objective quantitative thermometer for adapting analytical expectations and reducing exposure during unstable regimes.',
        ],
        marginNote: {
          label: 'Regime Adaptation',
          text: 'When daily ATR doubles, halving position size keeps rupee risk per unit of volatility roughly constant.',
        },
      },
      {
        heading: 'Separating Realised Volatility from Implied Volatility',
        paragraphs: [
          'Realised volatility measures how much an asset has actually moved over a past lookback window; implied volatility reflects the market’s forward pricing of expected movement embedded inside option contracts. Comparing the two clarifies whether derivative protection is historically expensive or inexpensive.',
        ],
      },
    ],
    disclaimerNote:
      'Sample educational demonstration content. Volatility analysis is educational and does not guarantee risk avoidance or trading outcomes.',
  },
];
