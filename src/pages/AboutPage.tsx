import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { BRAND } from '../config/brand';
import { EditorialImage } from '../components/ui/EditorialImage';
import { RegulatoryNotice } from '../components/ui/RegulatoryNotice';

const RESEARCH_PRINCIPLES = [
  {
    index: '01',
    title: 'Clarity Over Hype',
    description:
      'Financial communication should clarify risk, context, and evidence rather than amplify short-term market excitement.',
  },
  {
    index: '02',
    title: 'Research Over Speculation',
    description:
      'Every analytical view is grounded in repeatable structural, technical, and fundamental evaluation checklists.',
  },
  {
    index: '03',
    title: 'Risk-First Framing',
    description:
      'Thesis invalidation levels, liquidity constraints, and volatility regimes are documented before upside scenarios are discussed.',
  },
  {
    index: '04',
    title: 'Accountable Record-Keeping',
    description:
      'Published work is architected to remain immutable in its original form, preserving timestamped revisions and honest historical records.',
  },
];

export function AboutPage() {
  return (
    <div className="bg-[#FFFFFF]">
      {/* Page Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">About ALFA RESEARCH</p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              An institutional commitment to structured Indian market research.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              ALFA RESEARCH is built on a straightforward premise: market participants deserve
              methodical, transparent, and risk-conscious financial intelligence free from
              speculative hype.
            </p>
          </div>
        </div>
      </section>

      <section className="max-w-[1240px] mx-auto px-6 pt-10">
        <RegulatoryNotice compact />
      </section>

      {/* Brand Philosophy & Analytical Approach */}
      <section className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20 border-b border-[#E5E9EF]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-6 space-y-6 text-base leading-relaxed text-[#526174]">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#8E733E]">Brand Philosophy</p>
              <h2 className="font-serif text-3xl font-semibold text-[#172B4D]">
                Precision, patience, and verifiable process.
              </h2>
            </div>
            <p>
              Across India&apos;s rapidly growing equity and derivatives ecosystem, information
              velocity has outpaced analytical discipline. Much of what circulates as market
              commentary focuses on short-lived triggers without explaining broader market
              context, volatility regimes, or invalidation risk.
            </p>
            <p>
              ALFA RESEARCH is being architected as a calm, research-first platform. Our analytical
              approach integrates top-down market context, structural technical evaluation,
              fundamental and derivatives awareness, and strict documentation standards.
            </p>
            <p>
              We treat financial research as a craft of probability management and structured
              observation—never as a claim of certainty, guaranteed returns, or risk-free trading.
            </p>
          </div>

          <div className="lg:col-span-6">
            <EditorialImage
              src={BRAND.assets.researchLibrary}
              alt="Quiet architectural interior of a contemporary institutional research library"
              caption="Structured study, primary filings, and transparent revision histories anchor our philosophy."
            />
          </div>
        </div>
      </section>

      {/* Research Principles */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-2xl space-y-2 mb-12">
            <p className="text-xs font-medium text-[#8E733E]">Research Principles</p>
            <h2 className="font-serif text-3xl font-semibold text-[#172B4D]">
              Standards that govern how our platform operates.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {RESEARCH_PRINCIPLES.map((item) => (
              <div
                key={item.index}
                className="bg-[#FFFFFF] border border-[#E5E9EF] p-7 space-y-3"
              >
                <span className="font-mono text-xs font-semibold text-[#B39457] tabular-nums">
                  {item.index}.
                </span>
                <h3 className="font-serif text-xl font-semibold text-[#172B4D]">{item.title}</h3>
                <p className="text-sm leading-relaxed text-[#526174]">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Long-Term Vision & Transparent Communication */}
      <section className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-6 border border-[#E5E9EF] p-8 space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Long-Term Vision</p>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
              From educational clarity to full institutional infrastructure.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
              Our platform roadmap progresses in disciplined phases: beginning with a transparent
              public research publication and educational foundation, followed by secure member
              workspaces, immutable research publishing workflows, compliance controls, and audited
              historical reporting—activated strictly in line with applicable Indian regulatory
              requirements.
            </p>
          </div>

          <div className="lg:col-span-6 bg-[#FAFAF7] border border-[#E5E9EF] p-8 space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Commitment to Transparency</p>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
              No fabricated credentials or unverified claims.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
              During our current development and regulatory planning stage, ALFA RESEARCH does not
              publish unverified SEBI registration details, invented founder biographies, analyst
              qualifications, client counts, or hypothetical performance records. Mandatory entity
              and regulatory disclosures remain unpublished until formally verified.
            </p>
            <div className="pt-2 flex flex-wrap gap-6 text-sm font-semibold">
              <Link
                to="/research-approach"
                className="inline-flex items-center gap-2 text-[#172B4D] hover:text-[#8E733E] transition-colors"
              >
                Inspect Research Approach
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/legal/regulatory-disclosures"
                className="inline-flex items-center gap-2 text-[#172B4D] hover:text-[#8E733E] transition-colors"
              >
                Regulatory Disclosures (Draft)
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
