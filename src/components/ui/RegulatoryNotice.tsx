import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { BRAND } from '../../config/brand';
import { useCompliance } from '../../context/ComplianceContext';

interface RegulatoryNoticeProps {
  compact?: boolean;
}

export function RegulatoryNotice({ compact = false }: RegulatoryNoticeProps) {
  const { status } = useCompliance();

  if (status.mode === 'AUTHORIZED_RESEARCH' && status.regulatedResearchEnabled) {
    return null;
  }

  return (
    <aside
      aria-label="Regulatory mode disclosure"
      className={`bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm ${
        compact ? 'px-5 py-4' : 'px-6 py-5 sm:px-8 sm:py-6'
      }`}
    >
      <div className="flex items-start gap-4">
        <ShieldAlert className="w-5 h-5 text-[#8E733E] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1.5 text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#8E733E]">
            <span>{BRAND.regulatory.provisionalStatusLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Compliance Checklist: {status.verificationSummary.completed} of{' '}
              {status.verificationSummary.total} verified
            </span>
          </div>
          <p className="font-semibold text-[#172B4D]">{BRAND.regulatory.noticeHeadline}</p>
          <p className="text-[#526174] leading-relaxed">{BRAND.regulatory.noticeBody}</p>
          {!compact && (
            <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium">
              <Link
                to="/legal/regulatory-disclosures"
                className="text-[#172B4D] underline underline-offset-4 decoration-[#B39457] hover:text-[#0F1E38]"
              >
                Read Regulatory Disclosures (Draft)
              </Link>
              <Link
                to="/legal/risk-disclosure"
                className="text-[#172B4D] underline underline-offset-4 decoration-[#E5E9EF] hover:decoration-[#172B4D]"
              >
                Read Risk Disclosure
              </Link>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
