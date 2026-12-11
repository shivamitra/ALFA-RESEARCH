import type { SubscriptionPlan } from '../types/domain';

/**
 * Configurable membership plan architecture prepared for future Firestore
 * admin management (plan visibility, pricing, eligibility, and entitlements).
 *
 * Paid regulated plans remain strictly locked by server-enforced compliance
 * flags (paidResearchDistributionEnabled = false, paidSubscriptionCollectionEnabled = false).
 */
export const CONFIGURABLE_MEMBERSHIP_PLANS: SubscriptionPlan[] = [
  {
    id: 'educational-access',
    categoryKey: 'educational_access',
    name: 'Educational Access',
    audience: 'For learners and public market readers',
    summary:
      'Open access to educational monographs, market structure frameworks, interactive demonstration charts, and analytical guides.',
    billingCadence: {
      monthlyInr: 0,
      quarterlyInr: 0,
      annualInr: 0,
    },
    regulatoryGateRequired: false,
    educationalModeAccess: true,
    features: [
      {
        label: 'Market Insights Library',
        detail: 'Full access to sample educational monographs and commentary',
        availableInEducationalMode: true,
      },
      {
        label: 'Research Approach & Taxonomy',
        detail: 'Complete 7-stage process documentation and risk frameworks',
        availableInEducationalMode: true,
      },
      {
        label: 'Interactive Demonstration Charts',
        detail: 'Illustrative series for volatility and drawdown education',
        availableInEducationalMode: true,
      },
      {
        label: 'Regulated Research Calls',
        detail: 'Not included — educational commentary only',
        availableInEducationalMode: false,
      },
    ],
    statusNote: 'Active in Development / Educational Mode at INR 0.',
  },
  {
    id: 'equity-cash',
    categoryKey: 'equity_cash',
    name: 'Equity Cash',
    audience: 'For cash-market equity participants (Post-Approval)',
    summary:
      'Planned structured coverage across Intraday, BTST, Swing, and Delivery equity frameworks with immutable revision logs.',
    billingCadence: {
      monthlyInr: null,
      quarterlyInr: null,
      annualInr: null,
    },
    regulatoryGateRequired: true,
    educationalModeAccess: false,
    features: [
      {
        label: 'Intraday, BTST & Swing Frameworks',
        detail: 'Structured entry zones, horizon notes, and defined stop levels',
        availableInEducationalMode: false,
      },
      {
        label: 'Delivery Research Dossiers',
        detail: 'Fundamental valuation and governance-checked equity studies',
        availableInEducationalMode: false,
      },
      {
        label: 'Historical Outcome Ledger',
        detail: 'Searchable archive with immutable timestamped revision records',
        availableInEducationalMode: false,
      },
      {
        label: 'Pricing & Entitlements',
        detail: 'Configurable via Admin Console only after regulatory activation',
        availableInEducationalMode: false,
      },
    ],
    statusNote: 'Demonstration placeholder · Payment & distribution disabled pending approval.',
  },
  {
    id: 'futures-options',
    categoryKey: 'futures_options',
    name: 'Futures & Options',
    audience: 'For index & stock derivatives participants (Post-Approval)',
    summary:
      'Planned derivatives coverage across Nifty, Bank Nifty, Fin Nifty, Stock Options, Stock Futures, and Expiry Research.',
    billingCadence: {
      monthlyInr: null,
      quarterlyInr: null,
      annualInr: null,
    },
    regulatoryGateRequired: true,
    educationalModeAccess: false,
    features: [
      {
        label: 'Index & Stock Options Analysis',
        detail: 'Volatility-aware structures across Nifty, Bank Nifty, and Fin Nifty',
        availableInEducationalMode: false,
      },
      {
        label: 'Stock Futures & Rollover Context',
        detail: 'Basis, open-interest buildup, and explicit downside invalidation',
        availableInEducationalMode: false,
      },
      {
        label: 'Expiry Research Briefings',
        detail: 'Structured gamma and liquidity risk framing on expiry sessions',
        availableInEducationalMode: false,
      },
      {
        label: 'Pricing & Entitlements',
        detail: 'Configurable via Admin Console only after regulatory activation',
        availableInEducationalMode: false,
      },
    ],
    statusNote: 'Demonstration placeholder · Payment & distribution disabled pending approval.',
  },
  {
    id: 'combined-research',
    categoryKey: 'combined_research',
    name: 'Combined Research',
    audience: 'For comprehensive multi-segment access (Post-Approval)',
    summary:
      'Planned full-platform membership combining Equity Cash, Futures & Options, and full Market Intelligence briefings.',
    billingCadence: {
      monthlyInr: null,
      quarterlyInr: null,
      annualInr: null,
    },
    regulatoryGateRequired: true,
    educationalModeAccess: false,
    features: [
      {
        label: 'Complete Equity Cash & F&O Suite',
        detail: 'Unified member dashboard across cash equities and derivatives',
        availableInEducationalMode: false,
      },
      {
        label: 'Weekly Research Reports & Sector Studies',
        detail: 'Macro outlook, technical regime briefings, and relative strength tables',
        availableInEducationalMode: false,
      },
      {
        label: 'Personalised Watchlist & Notifications',
        detail: 'Member account alerts, archive search, and invoice history',
        availableInEducationalMode: false,
      },
      {
        label: 'Pricing & Entitlements',
        detail: 'Configurable via Admin Console only after regulatory activation',
        availableInEducationalMode: false,
      },
    ],
    statusNote: 'Demonstration placeholder · Payment & distribution disabled pending approval.',
  },
];
