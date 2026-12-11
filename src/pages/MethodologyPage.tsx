import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { RegulatoryNotice } from '../components/ui/RegulatoryNotice';

interface ProcessStage {
  number: string;
  title: string;
  shortLabel: string;
  summary: string;
  inputs: string[];
  controls: string;
  outputArtifact: string;
}

const SEVEN_STAGE_PROCESS: ProcessStage[] = [
  {
    number: '01',
    title: 'Market Context',
    shortLabel: 'Context',
    summary:
      'Every research cycle begins by diagnosing the macro liquidity backdrop, benchmark index trend structure (Nifty / Bank Nifty), advance-decline breadth, and prevailing India VIX volatility regime.',
    inputs: [
      'Weekly and daily benchmark market structure',
      'Sectoral relative strength and institutional flow context',
      'Domestic liquidity conditions and volatility regime',
    ],
    controls: 'Prevents counter-regime positioning during transitional or choppy market phases.',
    outputArtifact: 'Documented Market Regime Assessment',
  },
  {
    number: '02',
    title: 'Technical Evaluation',
    shortLabel: 'Technical',
    summary:
      'Multi-timeframe chart structure is examined for clean trend alignment, institutional support and resistance zones, volume confirmation, and volatility compression or expansion.',
    inputs: [
      'Higher-timeframe structural pivots and polarity zones',
      'Volume participation relative to rolling averages',
      'Average True Range (ATR) and volatility-adjusted ranges',
    ],
    controls: 'Filters out noisy, illiquid, or overextended price setups before selection.',
    outputArtifact: 'Annotated Structural Level & Zone Map',
  },
  {
    number: '03',
    title: 'Instrument Selection',
    shortLabel: 'Selection',
    summary:
      'Instruments across Equity Cash or Futures & Options are filtered for exchange liquidity, tight bid-ask spreads, fundamental hygiene (for delivery horizons), and absence of unpriced event distortions.',
    inputs: [
      'Cash delivery volume or F&O strike open-interest liquidity',
      'Corporate action calendar and quarterly earnings dates',
      'Sector alignment with prevailing market leadership',
    ],
    controls: 'Eliminates illiquid strikes and thin-volume counters prone to slippage.',
    outputArtifact: 'Qualified Instrument Shortlist',
  },
  {
    number: '04',
    title: 'Risk Assessment',
    shortLabel: 'Risk',
    summary:
      'Before any research note is drafted, structural invalidation levels, stop-loss boundaries, risk classification, and correlation overlap with existing coverage are explicitly established.',
    inputs: [
      'Logical structural invalidation level (not arbitrary percentages)',
      'Horizon-specific risk classification (Moderate to High)',
      'Overnight gap, leverage, or expiry-gamma sensitivity review',
    ],
    controls: 'Ensures downside boundaries are defined prior to considering upside scenarios.',
    outputArtifact: 'Signed-Off Risk & Invalidation Parameter Sheet',
  },
  {
    number: '05',
    title: 'Research Documentation',
    shortLabel: 'Documentation',
    summary:
      'The complete rationale, category classification, horizon, reference levels, risk notes, and mandatory disclosures are compiled in a standardised draft record for internal review.',
    inputs: [
      'Instrument details, exchange, and research category',
      'Written thesis rationale and key risk factors',
      'Standardised risk disclosure and conflict-of-interest checks',
    ],
    controls: 'Requires internal review and formal approval before any future publication.',
    outputArtifact: 'Immutable Original Research Publication Record',
  },
  {
    number: '06',
    title: 'Review and Updates',
    shortLabel: 'Updates',
    summary:
      'Active research records are monitored continuously against price structure, quarterly filings, corporate actions, and macro shifts. Original published versions are never silently overwritten.',
    inputs: [
      'Ongoing market structure and corporate filing updates',
      'Corporate action adjustments (splits, bonuses, dividends)',
      'Explicit rationale for any status change or level revision',
    ],
    controls: 'Appends timestamped revision snapshots while preserving original text verbatim.',
    outputArtifact: 'Append-Only Revision History Log',
  },
  {
    number: '07',
    title: 'Historical Record-Keeping',
    shortLabel: 'Records',
    summary:
      'Closed records are archived permanently with entry reference, exit reference, holding period, corporate action adjustments, and price-data source—strictly distinguishing sample data from actual records.',
    inputs: [
      'Exchange-verified entry and exit timestamps',
      'Documented transaction cost and corporate action methodology',
      'Clear separation of Illustrative, Backtested, and Actual labels',
    ],
    controls: 'Prevents selective reporting, hindsight editing, or fabricated performance claims.',
    outputArtifact: 'Auditable Historical Archive Entry',
  },
];

export function MethodologyPage() {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const activeStage = SEVEN_STAGE_PROCESS[selectedIndex];

  return (
    <div className="bg-[#FFFFFF]">
      {/* Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Research Approach</p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              Seven structured stages from market context to historical record-keeping.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              Our research approach documents how market context, technical structure, instrument
              selection, and risk assessment are combined into a repeatable analytical workflow.
            </p>
          </div>
        </div>
      </section>

      <section className="max-w-[1240px] mx-auto px-6 pt-10">
        <RegulatoryNotice compact />
      </section>

      {/* Interactive 7-Stage Visual Process Diagram */}
      <section className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20 border-b border-[#E5E9EF]">
        <div className="max-w-2xl space-y-2 mb-10">
          <p className="text-xs font-medium text-[#8E733E]">Interactive Process Diagram</p>
          <h2 className="font-serif text-3xl font-semibold text-[#172B4D]">
            End-to-end research lifecycle.
          </h2>
          <p className="text-sm text-[#526174]">
            Select any stage in the pipeline below to inspect its analytical inputs, risk controls,
            and documented output.
          </p>
        </div>

        {/* Horizontal Visual Process Rail */}
        <div
          role="tablist"
          aria-label="Seven stages of ALFA RESEARCH process"
          className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 border border-[#E5E9EF] bg-[#FAFAF7]"
        >
          {SEVEN_STAGE_PROCESS.map((stage, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={stage.number}
                role="tab"
                aria-selected={isSelected}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                className={`relative p-4 text-left border-b lg:border-b-0 border-r border-[#E5E9EF] last:border-r-0 transition-colors ${
                  isSelected
                    ? 'bg-[#172B4D] text-white'
                    : 'bg-[#FAFAF7] text-[#182230] hover:bg-[#FFFFFF]'
                }`}
              >
                <span
                  className={`block font-mono text-[11px] tabular-nums ${
                    isSelected ? 'text-[#B39457]' : 'text-[#8E733E]'
                  }`}
                >
                  Stage {stage.number}
                </span>
                <span className="mt-1 block font-serif text-sm font-semibold leading-snug">
                  {stage.title}
                </span>
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="block mt-2.5 h-0.5 w-8 bg-[#B39457]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Active Stage Inspector Panel */}
        <div className="mt-6 bg-[#FFFFFF] border border-[#E5E9EF] p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-3 text-xs font-mono text-[#8E733E]">
              <span>STAGE {activeStage.number} OF 07</span>
              <span aria-hidden="true">·</span>
              <span>{activeStage.outputArtifact}</span>
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
              {activeStage.title}
            </h3>
            <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
              {activeStage.summary}
            </p>
            <div className="pt-2">
              <p className="text-xs font-semibold text-[#172B4D] mb-2">Primary Inputs Reviewed</p>
              <ul className="space-y-2 text-sm text-[#526174]">
                {activeStage.inputs.map((input, i) => (
                  <li key={input} className="flex items-start gap-2.5">
                    <span className="font-mono text-xs text-[#B39457] tabular-nums pt-0.5">
                      0{i + 1}.
                    </span>
                    <span>{input}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#FAFAF7] border border-[#E5E9EF] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#172B4D]">Governance & Risk Control</p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#526174]">
                  {activeStage.controls}
                </p>
              </div>
              <div className="pt-4 border-t border-[#E5E9EF]">
                <p className="text-xs font-semibold text-[#172B4D]">Documented Output</p>
                <p className="mt-1 font-mono text-xs text-[#8E733E]">
                  {activeStage.outputArtifact}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E5E9EF] flex items-center justify-between text-xs font-semibold">
              <button
                type="button"
                onClick={() =>
                  setSelectedIndex((prev) =>
                    prev === 0 ? SEVEN_STAGE_PROCESS.length - 1 : prev - 1
                  )
                }
                className="text-[#526174] hover:text-[#172B4D]"
              >
                Previous Stage
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIndex((prev) => (prev + 1) % SEVEN_STAGE_PROCESS.length)
                }
                className="inline-flex items-center gap-1 text-[#172B4D] hover:text-[#8E733E]"
              >
                Next Stage
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Complete 7-Stage Reference Breakdown */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-2xl space-y-2 mb-10">
            <p className="text-xs font-medium text-[#8E733E]">Detailed Stage Specification</p>
            <h2 className="font-serif text-3xl font-semibold text-[#172B4D]">
              Complete seven-stage documentation summary.
            </h2>
          </div>

          <div className="bg-[#FFFFFF] border border-[#E5E9EF] overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="border-b border-[#E5E9EF] bg-[#F3F5F8] text-xs font-semibold text-[#172B4D]">
                  <th className="py-3.5 px-5 w-20">Stage</th>
                  <th className="py-3.5 px-5 w-52">Phase</th>
                  <th className="py-3.5 px-5">Analytical Scope</th>
                  <th className="py-3.5 px-5 w-60">Documented Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E9EF] text-sm">
                {SEVEN_STAGE_PROCESS.map((stage) => (
                  <tr key={stage.number} className="align-top hover:bg-[#FAFAF7]">
                    <td className="py-4 px-5 font-mono text-xs text-[#B39457] tabular-nums">
                      {stage.number}
                    </td>
                    <td className="py-4 px-5 font-semibold text-[#172B4D]">{stage.title}</td>
                    <td className="py-4 px-5 text-[#526174] leading-relaxed">{stage.summary}</td>
                    <td className="py-4 px-5 text-xs font-medium text-[#182230]">
                      {stage.outputArtifact}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Explicit Risk & Outcome Limitation Statement */}
      <section className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
        <div className="bg-[#FAFAF7] border border-[#E5E9EF] p-8 sm:p-10 space-y-4">
          <p className="text-xs font-medium text-[#8E733E]">Methodological Boundary</p>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
            Discipline supports decision quality; it does not guarantee market outcomes.
          </h2>
          <p className="text-sm sm:text-base leading-relaxed text-[#526174] max-w-3xl">
            Structured research methodology, technical evaluation, and pre-defined risk controls
            are designed strictly to promote consistency, clarity, and risk awareness in financial
            analysis. Securities markets remain inherently uncertain and subject to sudden macro,
            liquidity, and corporate events. No methodology can guarantee profits, eliminate loss
            risk, or predict future performance.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-6 text-sm font-semibold">
            <Link
              to="/research-categories"
              className="inline-flex items-center gap-2 text-[#172B4D] hover:text-[#8E733E] transition-colors"
            >
              Explore Research Categories
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/legal/risk-disclosure"
              className="inline-flex items-center gap-2 text-[#172B4D] hover:text-[#8E733E] transition-colors"
            >
              Read Full Risk Disclosure
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
