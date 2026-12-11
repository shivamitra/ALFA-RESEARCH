import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Lock, Minus, ShieldCheck } from 'lucide-react';
import { CONFIGURABLE_MEMBERSHIP_PLANS } from '../data/plans';
import { useCompliance } from '../context/ComplianceContext';
import { RegulatoryNotice } from '../components/ui/RegulatoryNotice';
import type { BillingPeriod } from '../types/domain';

const COMPARISON_MATRIX = [
  {
    feature: 'Educational Market Insights & Monographs',
    educational: 'Included',
    equity: 'Included',
    fno: 'Included',
    combined: 'Included',
  },
  {
    feature: 'Interactive Demonstration Charts & Methodology',
    educational: 'Included',
    equity: 'Included',
    fno: 'Included',
    combined: 'Included',
  },
  {
    feature: 'Equity Cash Coverage (Intraday, BTST, Swing, Delivery)',
    educational: 'Not Included',
    equity: 'Gated (Post-Approval)',
    fno: 'Not Included',
    combined: 'Gated (Post-Approval)',
  },
  {
    feature: 'Futures & Options (Nifty, Bank Nifty, Fin Nifty, Stocks)',
    educational: 'Not Included',
    equity: 'Not Included',
    fno: 'Gated (Post-Approval)',
    combined: 'Gated (Post-Approval)',
  },
  {
    feature: 'Weekly Research Reports & Sector Intelligence',
    educational: 'Sample Only',
    equity: 'Gated (Post-Approval)',
    fno: 'Gated (Post-Approval)',
    combined: 'Gated (Post-Approval)',
  },
  {
    feature: 'Immutable Revision History & Documented Outcomes',
    educational: 'Not Included',
    equity: 'Gated (Post-Approval)',
    fno: 'Gated (Post-Approval)',
    combined: 'Gated (Post-Approval)',
  },
  {
    feature: 'Online Payment & Subscription Checkout',
    educational: 'Free (INR 0)',
    equity: 'Disabled',
    fno: 'Disabled',
    combined: 'Disabled',
  },
];

export function MembershipPage() {
  const { status } = useCompliance();
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('quarterly');
  const [gateNotice, setGateNotice] = useState<string | null>(null);

  const handleLockedPlanAction = async (planName: string) => {
    try {
      const res = await fetch('/api/regulated/subscriptions/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planName, billingPeriod }),
      });
      const data = (await res.json()) as { message?: string };
      setGateNotice(
        data.message ||
          `${planName} cannot be activated while ALFA RESEARCH operates in Development / Educational Mode.`
      );
    } catch {
      setGateNotice(
        `${planName} remains disabled until Authorized Research Mode is verified and enabled on the server.`
      );
    }
  };

  const complianceFlags = [
    { key: 'regulatoryStatus', value: status.regulatoryStatus },
    { key: 'registrationVerified', value: String(status.registrationVerified) },
    { key: 'requiredDisclosuresApproved', value: String(status.requiredDisclosuresApproved) },
    { key: 'legalReviewCompleted', value: String(status.legalReviewCompleted) },
    {
      key: 'paidResearchDistributionEnabled',
      value: String(status.paidResearchDistributionEnabled),
    },
    {
      key: 'paidSubscriptionCollectionEnabled',
      value: String(status.paidSubscriptionCollectionEnabled),
    },
  ];

  return (
    <div className="bg-[#FFFFFF]">
      {/* Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Membership Architecture</p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              Configurable membership tiers governed by server-side compliance controls.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              Plan visibility, pricing, eligibility, and entitlements are architected for future
              Firebase backend management. Payment collection and regulated research access remain
              disabled until all compliance requirements are verified.
            </p>
          </div>
        </div>
      </section>

      <section className="max-w-[1240px] mx-auto px-6 pt-10 space-y-4">
        <RegulatoryNotice />

        {gateNotice && (
          <div
            role="status"
            className="p-4 bg-[#F3F5F8] border border-[#172B4D]/25 text-sm text-[#172B4D] flex items-start justify-between gap-4"
          >
            <div>
              <p className="font-semibold">Server-Enforced Compliance Gate Active</p>
              <p className="text-[#526174] mt-0.5">{gateNotice}</p>
            </div>
            <button
              type="button"
              onClick={() => setGateNotice(null)}
              className="text-xs font-semibold text-[#172B4D] hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Four Configurable Plan Categories */}
      <section className="max-w-[1240px] mx-auto px-6 py-16 border-b border-[#E5E9EF]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
              Membership Plan Categories
            </h2>
            <p className="text-sm text-[#526174] mt-1">
              Preview configurable billing cycles (paid pricing remains unpublished placeholder).
            </p>
          </div>

          <div
            role="group"
            aria-label="Billing cycle preview"
            className="inline-flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-sm self-start sm:self-auto"
          >
            {(['monthly', 'quarterly', 'annual'] as BillingPeriod[]).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setBillingPeriod(period)}
                className={`px-3.5 py-2 text-xs font-medium rounded-sm transition-colors capitalize whitespace-nowrap shrink-0 ${
                  billingPeriod === period
                    ? 'bg-[#FFFFFF] text-[#172B4D] shadow-xs'
                    : 'text-[#526174] hover:text-[#172B4D]'
                }`}
              >
                {period}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
          {CONFIGURABLE_MEMBERSHIP_PLANS.map((plan) => {
            const isLocked =
              plan.regulatoryGateRequired && !status.paidSubscriptionCollectionEnabled;

            return (
              <div
                key={plan.id}
                className="bg-[#FFFFFF] border border-[#E5E9EF] p-6 flex flex-col justify-between space-y-6"
              >
                <div className="space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#526174]">{plan.audience}</p>
                    <h3 className="font-serif text-2xl font-semibold text-[#172B4D]">
                      {plan.name}
                    </h3>
                  </div>

                  <div className="py-4 border-y border-[#E5E9EF]">
                    {isLocked ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#8E733E]">
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Configurable Placeholder</span>
                        </div>
                        <p className="text-xs text-[#526174] capitalize">
                          {billingPeriod} fee unpublished · Payments disabled
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <p className="font-mono text-2xl font-semibold text-[#16845B] tabular-nums">
                          INR 0
                        </p>
                        <p className="text-xs text-[#526174]">
                          Open educational access · No payment required
                        </p>
                      </div>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm leading-relaxed text-[#526174]">
                    {plan.summary}
                  </p>

                  <ul className="space-y-2.5 pt-1">
                    {plan.features.map((feat) => (
                      <li key={feat.label} className="flex items-start gap-2 text-xs">
                        {feat.availableInEducationalMode ? (
                          <Check
                            className="w-3.5 h-3.5 text-[#16845B] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <Minus
                            className="w-3.5 h-3.5 text-[#B39457] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        )}
                        <span className="leading-relaxed text-[#526174]">
                          <strong className="text-[#182230] font-semibold">{feat.label}:</strong>{' '}
                          {feat.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-[#E5E9EF] space-y-3">
                  <p className="text-[11px] text-[#526174]">{plan.statusNote}</p>
                  {isLocked ? (
                    <button
                      type="button"
                      onClick={() => void handleLockedPlanAction(plan.name)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#F3F5F8] border border-[#E5E9EF] hover:border-[#172B4D] transition-colors rounded-sm"
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      Verify Compliance Gate
                    </button>
                  ) : (
                    <Link
                      to="/insights"
                      className="w-full inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] transition-colors rounded-sm"
                    >
                      Access Educational Library
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Feature Comparison Matrix */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16">
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D] mb-8">
            Segment Entitlement Matrix
          </h2>

          <div className="bg-[#FFFFFF] border border-[#E5E9EF] overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E5E9EF] bg-[#F3F5F8] text-xs font-semibold text-[#172B4D]">
                  <th className="py-3.5 px-5">Capability</th>
                  <th className="py-3.5 px-5">Educational Access</th>
                  <th className="py-3.5 px-5">Equity Cash</th>
                  <th className="py-3.5 px-5">Futures &amp; Options</th>
                  <th className="py-3.5 px-5">Combined Research</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E9EF] text-sm">
                {COMPARISON_MATRIX.map((row) => (
                  <tr key={row.feature} className="hover:bg-[#FAFAF7]">
                    <td className="py-3.5 px-5 font-medium text-[#182230]">{row.feature}</td>
                    <td className="py-3.5 px-5 text-xs text-[#526174]">{row.educational}</td>
                    <td className="py-3.5 px-5 text-xs text-[#526174]">{row.equity}</td>
                    <td className="py-3.5 px-5 text-xs text-[#526174]">{row.fno}</td>
                    <td className="py-3.5 px-5 text-xs text-[#526174]">{row.combined}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Live 6-Flag Server Compliance Configuration */}
      <section className="max-w-[1240px] mx-auto px-6 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#8E733E]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Server-Enforced Compliance Configuration</span>
            </div>
            <h2 className="font-serif text-3xl font-semibold text-[#172B4D]">
              Default-locked activation safeguards.
            </h2>
            <p className="text-sm leading-relaxed text-[#526174]">
              Both paid research distribution and paid subscription collection default strictly to{' '}
              <span className="font-mono text-xs text-[#182230]">false</span> on the backend.
              Activation requires formal verification of all compliance flags by an authorised
              administrator.
            </p>
          </div>

          <div className="lg:col-span-7 bg-[#FAFAF7] border border-[#E5E9EF] divide-y divide-[#E5E9EF]">
            {complianceFlags.map((flag) => (
              <div
                key={flag.key}
                className="px-6 py-4 flex items-center justify-between gap-4 text-xs sm:text-sm"
              >
                <span className="font-mono text-[#182230]">{flag.key}</span>
                <span
                  className={`font-mono font-semibold ${
                    flag.value === 'false' || flag.value === 'DEVELOPMENT_EDUCATIONAL'
                      ? 'text-[#8E733E]'
                      : 'text-[#16845B]'
                  }`}
                >
                  {flag.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
