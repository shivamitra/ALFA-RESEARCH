/**
 * Clearly labelled ILLUSTRATIVE DEMONSTRATION DATA for Educational Mode.
 * None of the series or taxonomy examples below represent real-time market feeds,
 * live stock recommendations, or actual historical performance of ALFA RESEARCH.
 */

export interface DemoChartPoint {
  time: string; // YYYY-MM-DD
  value: number;
}

export interface DemoMarketSeries {
  id: string;
  label: string;
  shortLabel: string;
  unit: string;
  description: string;
  baselineNote: string;
  metrics: {
    indexedLevel: string;
    periodChange: string;
    annualisedVol: string;
    maxDrawdown: string;
  };
  data: DemoChartPoint[];
}

function generateDeterministicSeries(
  startYear: number,
  months: number,
  startVal: number,
  drift: number,
  waveAmp: number,
  phase: number
): DemoChartPoint[] {
  const points: DemoChartPoint[] = [];
  let current = startVal;

  for (let i = 0; i < months; i++) {
    const year = startYear + Math.floor(i / 12);
    const month = (i % 12) + 1;
    const yyyy = String(year);
    const mm = String(month).padStart(2, '0');
    const wave = Math.sin((i + phase) * 0.55) * waveAmp + Math.cos((i + phase) * 0.27) * (waveAmp * 0.45);
    if (i > 0) {
      current = Math.max(60, Number((current * (1 + drift) + wave).toFixed(2)));
    }
    points.push({
      time: `${yyyy}-${mm}-01`,
      value: Number(current.toFixed(2)),
    });
  }
  return points;
}

export const ILLUSTRATIVE_MARKET_SERIES: DemoMarketSeries[] = [
  {
    id: 'broad-equity-composite',
    label: 'Illustrative Large-Cap Quality Composite (Base = 100)',
    shortLabel: 'Large-Cap Quality (Sample)',
    unit: 'Index Points',
    description:
      'Synthetic educational series illustrating multi-year index compounding behaviour alongside periodic valuation mean-reversion drawdowns.',
    baselineNote: 'Illustrative demonstration series (base 100). Not actual fund or research performance.',
    metrics: {
      indexedLevel: '148.62',
      periodChange: '+48.6% (Sample)',
      annualisedVol: '13.4%',
      maxDrawdown: '-11.8%',
    },
    data: generateDeterministicSeries(2023, 36, 100, 0.0115, 1.9, 1),
  },
  {
    id: 'industrial-capex-cycle',
    label: 'Illustrative Domestic Capex Basket (Base = 100)',
    shortLabel: 'Domestic Capex (Sample)',
    unit: 'Index Points',
    description:
      'Synthetic educational series demonstrating higher cyclical amplitude and sharper interim corrections typical of industrial capex sectors.',
    baselineNote: 'Illustrative demonstration series (base 100). Not actual fund or research performance.',
    metrics: {
      indexedLevel: '162.14',
      periodChange: '+62.1% (Sample)',
      annualisedVol: '19.2%',
      maxDrawdown: '-18.4%',
    },
    data: generateDeterministicSeries(2023, 36, 100, 0.014, 3.6, 2.4),
  },
  {
    id: 'defensive-cashflow-index',
    label: 'Illustrative Defensive Cash-Flow Basket (Base = 100)',
    shortLabel: 'Defensive Cash-Flow (Sample)',
    unit: 'Index Points',
    description:
      'Synthetic educational series contrasting lower drawdown volatility and steadier earnings visibility during tighter liquidity phases.',
    baselineNote: 'Illustrative demonstration series (base 100). Not actual fund or research performance.',
    metrics: {
      indexedLevel: '131.40',
      periodChange: '+31.4% (Sample)',
      annualisedVol: '9.8%',
      maxDrawdown: '-7.2%',
    },
    data: generateDeterministicSeries(2023, 36, 100, 0.0078, 1.1, 4.1),
  },
];

export interface ResearchTaxonomyItem {
  code: string;
  category: string;
  horizon: string;
  primaryLens: string;
  riskProfile: string;
  documentationStandard: string;
  educationalAvailability: string;
}

export const RESEARCH_CATEGORIES: ResearchTaxonomyItem[] = [
  {
    code: '01',
    category: 'Core Equity Analysis',
    horizon: '18 – 36 Months',
    primaryLens: 'Balance-sheet durability, ROIIC, cash-flow conversion, and governance quality',
    riskProfile: 'Moderate to Moderately High',
    documentationStandard: 'Full initiation thesis, valuation range, risk triggers, immutable revision log',
    educationalAvailability: 'Framework guides open; stock-specific calls locked pending approval',
  },
  {
    code: '02',
    category: 'Sectoral & Thematic Studies',
    horizon: '12 – 24 Months',
    primaryLens: 'Industry supply-demand structure, capex cycle positioning, unit economics',
    riskProfile: 'Moderately High',
    documentationStandard: 'Peer comparison matrix, regulatory sensitivity review, quarterly updates',
    educationalAvailability: 'General sector essays open in Market Insights',
  },
  {
    code: '03',
    category: 'Mid-Cap Value Frameworks',
    horizon: '24 – 48 Months',
    primaryLens: 'Operating leverage inflection, capital allocation, liquidity & governance screens',
    riskProfile: 'High',
    documentationStandard: 'Forensic footnote checklist, downside stress-test, explicit invalidation levels',
    educationalAvailability: 'Methodology templates open; live calls locked pending approval',
  },
  {
    code: '04',
    category: 'Special Situations & Corporate Actions',
    horizon: '6 – 18 Months',
    primaryLens: 'Demergers, restructuring disclosures, statutory filings, event timelines',
    riskProfile: 'High',
    documentationStandard: 'Filing-anchored timeline, corporate action adjustment accounting',
    educationalAvailability: 'Educational case structure only; live distribution disabled',
  },
  {
    code: '05',
    category: 'Macro & Liquidity Intelligence',
    horizon: 'Ongoing Quarterly',
    primaryLens: 'RBI policy transmission, credit-deposit dynamics, sovereign & corporate spreads',
    riskProfile: 'Informational',
    documentationStandard: 'Public central-bank and exchange data synthesis with source citations',
    educationalAvailability: 'Open informational commentary',
  },
];

export interface FaqItem {
  question: string;
  answer: string;
}

export const INSTITUTIONAL_FAQS: FaqItem[] = [
  {
    question: 'Does ALFA RESEARCH currently provide stock tips or paid equity recommendations?',
    answer:
      'No. ALFA RESEARCH is currently operating in Development / Educational Mode while in its regulatory planning stage. Stock-specific recommendations, regulated research distribution, and paid subscription fee collection are disabled by a server-enforced compliance gate until all applicable legal and regulatory requirements are verified.',
  },
  {
    question: 'Is ALFA RESEARCH registered with SEBI?',
    answer:
      'ALFA RESEARCH does not claim SEBI registration or any regulatory affiliation on this platform during its current planning and educational stage. Regulated research services will remain unavailable unless and until applicable registrations, entity disclosures, and legal approvals are formally obtained, verified, and published.',
  },
  {
    question: 'Are the charts and research structures on this website real historical performance?',
    answer:
      'No. Every chart and framework example displayed in Educational Mode uses clearly labelled illustrative demonstration data solely to show how financial series and research documentation are organised. We never present synthetic or backtested examples as actual investment results.',
  },
  {
    question: 'How will published research records be governed once Authorised Research Mode is enabled?',
    answer:
      'Every research record is engineered to pass through a formal Draft → Review → Approval → Publication workflow. Once published, the original version becomes immutable; any subsequent update appends a timestamped revision record while preserving the original note and documented outcome methodology.',
  },
  {
    question: 'How can I submit a general enquiry about the platform?',
    answer:
      'You may use the General Enquiry form on the Contact page or write to the general enquiry desk at emai-alfaresearchanalyst@gmail.com or +91 8689931998 (subject to owner confirmation). Please note that we cannot answer stock-specific investment queries via email or phone.',
  },
];
